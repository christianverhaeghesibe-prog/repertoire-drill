import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Chess } from "chess.js";
import { validateOpeningPracticeLines } from "../src/opening-catalogue.js";

const root=process.cwd();
const source=await readFile(join(root,"src/main.jsx"),"utf8");
const marker="const OPENING_LIBRARY=";
const begin=source.indexOf(marker);
if(begin<0)throw new Error("OPENING_LIBRARY was not found in src/main.jsx.");
const arrayStart=source.indexOf("[",begin+marker.length);
let depth=0,quote=null,escaped=false,arrayEnd=-1;
for(let i=arrayStart;i<source.length;i++){
 const ch=source[i];
 if(quote){if(escaped)escaped=false;else if(ch.charCodeAt(0)===92)escaped=true;else if(ch===quote)quote=null;continue;}
 if(ch==="\""||ch==="'"||ch==="\x60"){quote=ch;continue;}
 if(ch==="[")depth++;
 else if(ch==="]"&&--depth===0){arrayEnd=i+1;break;}
}
if(arrayEnd<0)throw new Error("Could not safely parse the Opening Library data.");
const openings=Function("return ("+source.slice(arrayStart,arrayEnd)+")")();
if(!Array.isArray(openings)||!openings.length)throw new Error("Opening Library is empty.");
for(const file of [".env",".env.local",".env.development",".env.development.local"]){
 try{
  const contents=await readFile(join(root,file),"utf8");
  for(const rawLine of contents.split("\n")){
   const raw=rawLine.replace(/\r$/,"").trim();
   const normalized=raw.startsWith("export ")?raw.slice(7):raw;
   const equals=normalized.indexOf("=");if(equals<1)continue;
   const name=normalized.slice(0,equals).trim();
   if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)||process.env[name]!==undefined)continue;
   let value=normalized.slice(equals+1).trim();
   if((value.startsWith('"')&&value.endsWith('"'))||(value.startsWith("'")&&value.endsWith("'")))value=value.slice(1,-1);
   process.env[name]=value;
  }
 }catch{}
}
const token=process.env.LICHESS_API_TOKEN;
if(!token)throw new Error("Add LICHESS_API_TOKEN to the build environment before generating all Opening Library catalogues.");
const outDir=join(root,"public/data/opening-practice");
await mkdir(outDir,{recursive:true});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const total=move=>(Number(move?.white)||0)+(Number(move?.draws)||0)+(Number(move?.black)||0);
let lastRequest=0;
async function explorer(fen){
 const wait=Math.max(0,1000-(Date.now()-lastRequest));if(wait)await sleep(wait);
 const url=new URL("https://explorer.lichess.org/lichess");
 for(const [key,value] of Object.entries({fen,variant:"standard",ratings:"1800",speeds:"blitz,rapid,classical",moves:"8",topGames:"0"}))url.searchParams.set(key,value);
 let error;
 for(let attempt=0;attempt<5;attempt++){
  try{
   lastRequest=Date.now();
   const response=await fetch(url,{headers:{Accept:"application/json",Authorization:"Bearer "+token,"User-Agent":"ZeroHeroChess opening catalogue builder"},signal:AbortSignal.timeout(20000)});
   if(response.ok)return await response.json();
   if(response.status!==429&&response.status<500)throw new Error("Lichess Explorer returned HTTP "+response.status+" for FEN "+fen+".");
   error=new Error("Lichess Explorer is rate-limiting catalogue generation.");
   await sleep(Math.min(30000,Math.max(5000,(Number(response.headers.get("Retry-After"))||5)*1000)*(attempt+1)));
  }catch(e){error=e;if(attempt<4)await sleep(1000*(attempt+1));}
 }
 throw error||new Error("Lichess Explorer did not return data.");
}
function play(position,uci){
 const from=uci.slice(0,2),to=uci.slice(2,4),piece=position.get(from);
 // Lichess may encode castling as king-to-rook (e1h1/e1a1).
 // Exclude castling continuations from this aggregate catalogue rather than
 // guessing SAN: a branch is only retained when every move is legal in the
 // exact position. This avoids publishing invalid lines or crashing the build.
 if(piece?.type==="k"&&from[0]==="e"&&from[1]===to[1]&&Math.abs(from.charCodeAt(0)-to.charCodeAt(0))>=2)return null;
 try{return position.move({from,to,promotion:uci[4]||"q"});}catch{return null;}
}
async function buildLines(opening,variation,key){
 const base=new Chess();base.loadPgn(variation.moves);
 const prefix=base.history({verbose:true}).map(move=>move.from+move.to+(move.promotion||""));
 if(!prefix.length)throw new Error(opening.name+" variation "+key+" has no valid starting position.");
 const leaves=[];
 async function walk(fen,path,depth,firstStats){
  // The app validator expects exactly four plies after the variation prefix.
  // Stop at depth 4 and never add partial/overlong branches as leaves.
  if(depth===4){if(path.length===4)leaves.push({path,firstStats});return;}
  if(leaves.length>=50)return;
  const data=await explorer(fen);
  const candidates=(data.moves||[]).filter(move=>move?.uci&&total(move)>0).sort((a,b)=>total(b)-total(a)).slice(0,8);
  for(const candidate of candidates){
   if(leaves.length>=50)break;
   const position=new Chess(fen),played=play(position,candidate.uci);if(!played)continue;
   const step={uci:played.from+played.to+(played.promotion||""),san:played.san,stats:{total:total(candidate),performance:Number(candidate.performance)||Number(candidate.averageOpponentRating)||1800}};
   await walk(position.fen(),[...path,step],depth+1,firstStats||step.stats);
  }
 }
 await walk(base.fen(),[],0,null);
 const unique=new Map();
 for(const leaf of leaves){
  // The variation PGN already contains the complete opening prefix, including
  // any castling. Load it as PGN, then apply only the Explorer continuation.
  const game=new Chess();game.loadPgn(variation.moves);let legal=true;
  for(const move of leaf.path)if(!play(game,move.uci)){legal=false;break;}
  if(!legal)continue;
  const history=game.history({verbose:true}),uci=history.map(move=>move.from+move.to+(move.promotion||""));
  const lineKey=opening.id+":"+key+":"+leaf.path.map(move=>move.uci).join("-");
  if(unique.has(lineKey))continue;
  const preview=new Chess();preview.loadPgn(game.pgn());while(preview.history().length>10)preview.undo();
  const games=leaf.firstStats?.total||0,averageRating=Math.round(leaf.path.reduce((sum,move)=>sum+move.stats.performance,0)/Math.max(1,leaf.path.length));
  unique.set(lineKey,{id:"lichess-"+leaf.path.map(move=>move.uci).join("-"),key:"practice-"+unique.size,lineKey,name:"Practical human continuation",moves:game.pgn(),previewFen:preview.fen(),moveText:history.map((move,i)=>(i%2===0?Math.floor(i/2)+1+". ":"")+(i%2===1?" ":"")+move.san).join(" "),tactical:leaf.path.some(move=>/[x+#]/.test(move.san)),games,averageRating,humanWinRate:null,practicalScore:leaf.path.reduce((sum,move)=>sum+Math.log1p(move.stats.total),0)/Math.max(1,leaf.path.length),personalGames:0,source:"lichess-aggregate-1800",review:{},engineScore:null,engineDepth:0,engineBestMove:null,description:"A legal continuation selected from aggregate human games in the Lichess 1800 rating band.",validatedUci:uci});
 }
 const lines=[...unique.values()].sort((a,b)=>b.practicalScore-a.practicalScore||b.games-a.games).slice(0,50);
 if(lines.length!==50)throw new Error(opening.name+" / "+variation.name+": only "+lines.length+" unique legal lines were found; refusing to publish fewer than 50.");
 for(const line of lines){const game=new Chess();game.loadPgn(line.moves);const actual=game.history({verbose:true}).map(move=>move.from+move.to+(move.promotion||""));if(actual.join(" ")!==line.validatedUci.join(" "))throw new Error("Final move-by-move validation failed for "+opening.name+".");delete line.validatedUci;}
 return lines;
}
let built=0,skipped=0;
for(const opening of openings){
 const output=join(outDir,opening.id+"-1800.json");
 if(process.env.FORCE_REBUILD_OPENING_CATALOGUES!=="true"){
  try{
   const old=JSON.parse(await readFile(output,"utf8"));
   const valid=old.openingId===opening.id&&old.ratingBand==="1800"&&old.variations?.length===2&&old.variations.every(v=>validateOpeningPracticeLines(v.lines,v.moves,50).valid);
   if(valid){skipped++;console.log("Verified existing catalogue:",opening.name);continue;}
   console.log("Rebuilding stale or invalid catalogue:",opening.name);
  }catch{}
 }
 const base=new Chess();base.loadPgn(opening.moves);
 if(!base.history().length)throw new Error(opening.name+" has an invalid starting PGN.");
 const rootStats=await explorer(base.fen());
 const roots=(rootStats.moves||[]).filter(move=>move?.uci&&total(move)>0).sort((a,b)=>total(b)-total(a)).slice(0,12);
 const candidates=[];
 for(const root of roots){
  const afterRoot=new Chess(base.fen());if(!play(afterRoot,root.uci))continue;
  const replies=await explorer(afterRoot.fen());
  for(const reply of (replies.moves||[]).filter(move=>move?.uci&&total(move)>0).sort((a,b)=>total(b)-total(a)).slice(0,8)){
   const position=new Chess();position.loadPgn(opening.moves);if(!play(position,root.uci)||!play(position,reply.uci))continue;
   const moves=position.pgn(),key=candidates.length,name=String(replies.opening?.name||"").trim()||opening.name+" · "+root.san+" "+reply.san;
   if(candidates.some(item=>item.moves===moves))continue;
   candidates.push({key:String(candidates.length),name,moves,games:total(root),description:"A distinct, legal variation branch selected from Lichess master-game statistics."});
  }
 }
 if(candidates.length<2)throw new Error(opening.name+": Lichess did not provide two distinct legal variations.");
 const variations=[];
 for(const candidate of candidates.slice(0,2)){
  const lines=await buildLines(opening,candidate,candidate.key);
  const validation=validateOpeningPracticeLines(lines,candidate.moves,50);
  if(!validation.valid)throw new Error(opening.name+" / "+candidate.name+": generated catalogue failed the app's legal-line validator: "+validation.reason);
  variations.push({...candidate,lines:validation.lines});
 }
 if(variations.length!==2||variations.some(v=>v.lines.length!==50))throw new Error(opening.name+": final catalogue validation failed.");
 const catalogue={schemaVersion:2,openingId:opening.id,openingName:opening.name,ratingBand:"1800",source:"Lichess aggregate Opening Explorer",generatedAt:new Date().toISOString(),validation:{variations:2,legalLines:variations.reduce((sum,v)=>sum+v.lines.length,0),uniqueLineKeys:variations.reduce((sum,v)=>sum+new Set(v.lines.map(line=>line.lineKey)).size,0)},variations};
 await writeFile(output,JSON.stringify(catalogue,null,2)+"\n","utf8");
 built++;console.log("Built "+opening.name+": 2 variations × 50 verified lines.");
}
console.log("Opening catalogue build complete. Built:",built,"verified existing:",skipped,"total:",openings.length);
