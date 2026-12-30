const STYLE_TAGS = {
  aggressive: ["aggressive", "attacking", "sharp", "tricky", "counterattack"],
  positional: ["positional", "strategic", "solid", "classical", "system"],
  tactical: ["attacking", "sharp", "tricky", "dynamic", "counterattack"],
  solid: ["solid", "classical", "strategic", "system", "flexible"],
  dynamic: ["dynamic", "flexible", "counterattack", "hypermodern", "active"],
};
const COMPLEXITY_TAGS = {
  simple: ["solid", "classical", "system", "flexible"],
  balanced: [],
  sharp: ["sharp", "aggressive", "attacking", "tricky", "complex", "dynamic"],
};

export function normalizePersonalRepertoirePreferences(value = {}) {
  const style = ["aggressive", "positional", "tactical", "solid", "dynamic"].includes(value.style) ? value.style : "balanced";
  const side = ["White", "Black", "Both"].includes(value.side) ? value.side : "Both";
  const complexity = ["simple", "balanced", "sharp"].includes(value.complexity) ? value.complexity : "balanced";
  return { style, side, complexity };
}

export function buildPersonalOpeningRecommendations(openings = [], preferences = {}, savedIds = []) {
  const prefs = normalizePersonalRepertoirePreferences(preferences);
  const saved = new Set((savedIds || []).map(String));
  return openings
    .filter(opening => opening && opening.id && !saved.has(String(opening.id)) &&
      (prefs.side === "Both" || opening.side === prefs.side))
    .map(opening => {
      const tags = [opening.tag, opening.category, opening.description].join(" ").toLowerCase();
      const styleTags = STYLE_TAGS[prefs.style] || [];
      const complexityTags = COMPLEXITY_TAGS[prefs.complexity] || [];
      const styleScore = prefs.style === "balanced" ? 0 : styleTags.reduce((score, tag) => score + (tags.includes(tag) ? 2 : 0), 0);
      const complexityScore = prefs.complexity === "balanced" ? 0 : complexityTags.reduce((score, tag) => score + (tags.includes(tag) ? 1 : 0), 0);
      return { ...opening, recommendationScore: styleScore + complexityScore + (opening.side === prefs.side ? 4 : 0) };
    })
    .sort((a, b) => b.recommendationScore - a.recommendationScore || a.name.localeCompare(b.name))
    .slice(0, 6);
}

import { Chess } from "chess.js";

const VALID_SIDES = new Set(["White", "Black"]);
const VALID_OUTCOMES = new Set(["win", "loss", "draw"]);
function normalizeSide(value) { const side=String(value||"").trim().toLowerCase(); return side==="white"?"White":side==="black"?"Black":""; }
function gameOutcome(game,headers,side) {
 if(VALID_OUTCOMES.has(game?.outcome))return game.outcome;
 const result=String(headers?.Result||game?.result||"").trim();
 if(result==="1/2-1/2"||result==="½-½")return "draw";
 if(result==="1-0")return side==="White"?"win":"loss";
 if(result==="0-1")return side==="Black"?"win":"loss";
 return "unknown";
}
function slug(value){return String(value||"").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,48)||"opening";}
function stableHash(value){let hash=2166136261;for(let i=0;i<value.length;i++){hash^=value.charCodeAt(i);hash=Math.imul(hash,16777619);}return(hash>>>0).toString(36);}
function scoreOf(stats){const total=stats.wins+stats.draws+stats.losses;return total?Math.round((stats.wins+stats.draws/2)/total*100):null;}

/** Normalize saved Chess.com repertoire IDs for fast added-state lookups. */
export function getSavedChessComPersonalRepertoireIds(repertoire = []) {
 const ids = new Set();
 for (const item of Array.isArray(repertoire) ? repertoire : []) {
  const id = String(item?.id || "").replace(/^library-/, "");
  if (id.startsWith("chesscom-personal-")) ids.add(id);
 }
 return ids;
}

/** Return the saved Chess.com personal lines included in the combined Variation Trainer. */
export function getSavedChessComPersonalRepertoireLines(repertoire = [], side = "All") {
 return (Array.isArray(repertoire) ? repertoire : []).filter(item => {
  const id = String(item?.id || "").replace(/^library-/, "");
  return id.startsWith("chesscom-personal-") &&
   typeof item?.moves === "string" && item.moves.trim() &&
   (side === "All" || item.colour === side);
 });
}

/** Build repertoire lines from games already imported by the existing Chess.com connection. */
export function buildChessComPersonalRepertoire(games=[],username="",savedIds=[]) {
 const account=String(username||"").trim().toLowerCase(),saved=new Set((savedIds||[]).map(String)),groups=new Map();
 let analysedGames=0;
 for(const game of Array.isArray(games)?games:[]) {
  if(String(game?.source||"").toLowerCase()!=="chess.com"||!game?.pgn)continue;
  try {
   const parsed=new Chess();parsed.loadPgn(String(game.pgn));const headers=parsed.getHeaders();
   const side=normalizeSide(game.userColor)||(account&&String(headers.White||game.white||"").toLowerCase()===account?"White":account&&String(headers.Black||game.black||"").toLowerCase()===account?"Black":"");
   if(!VALID_SIDES.has(side))continue;
   const eco=String(headers.ECO||game.eco||"").trim().toUpperCase();
   const opening=String(headers.Opening||"").trim()||(eco?"Opening "+eco:"");
   if(!opening)continue;
   const variation=String(headers.Variation||headers.SubVariation||"").trim(),history=parsed.history({verbose:true});
   if(!history.length)continue;
   const prefix=history.slice(0,Math.min(12,history.length)),lineGame=new Chess();
   for(const move of prefix)lineGame.move({from:move.from,to:move.to,promotion:move.promotion||undefined});
   const pgn=lineGame.pgn({maxWidth:1000}),moveKey=prefix.map(move=>move.from+move.to+(move.promotion||"")).join("-");
   if(!moveKey||!pgn)continue;
   const groupKey=[side,eco,opening.toLowerCase(),variation.toLowerCase()].join("|");
   if(!groups.has(groupKey))groups.set(groupKey,{side,eco,opening,variation,games:0,wins:0,draws:0,losses:0,branches:new Map()});
   const group=groups.get(groupKey);group.games++;
   const outcome=gameOutcome(game,headers,side);
   if(outcome==="win")group.wins++;if(outcome==="draw")group.draws++;if(outcome==="loss")group.losses++;
   if(!group.branches.has(moveKey))group.branches.set(moveKey,{pgn,moveKey,count:0,wins:0,draws:0,losses:0,lastPlayed:Number(game.timestamp)||0});
   const branch=group.branches.get(moveKey);branch.count++;branch.lastPlayed=Math.max(branch.lastPlayed,Number(game.timestamp)||0);
   if(outcome==="win")branch.wins++;if(outcome==="draw")branch.draws++;if(outcome==="loss")branch.losses++;
   analysedGames++;
  } catch { /* Skip malformed archive PGNs without losing other games. */ }
 }
 const recommendations=[];
 for(const group of groups.values()) {
  const branches=[...group.branches.values()].sort((a,b)=>b.count-a.count||b.lastPlayed-a.lastPlayed);
  branches.forEach((branch,index)=>{
   const name=group.opening+(group.variation?" — "+group.variation:"")+(branches.length>1?" · Your line "+(index+1):"");
   const id="chesscom-personal-"+slug(group.side+"-"+group.eco+"-"+group.opening+"-"+group.variation)+"-"+stableHash(branch.moveKey);
   if(saved.has(id)||saved.has("library-"+id))return;
   const record=group.wins+"W "+group.draws+"D "+group.losses+"L";
   recommendations.push({id,name,side:group.side,eco:group.eco||"—",moves:branch.pgn,gameCount:branch.count,openingGameCount:group.games,wins:group.wins,draws:group.draws,losses:group.losses,score:scoreOf(group),lineScore:scoreOf(branch),source:"Chess.com",description:"Built from "+branch.count+" of your Chess.com games. Opening record: "+record+(scoreOf(group)===null?"":" · "+scoreOf(group)+"% score")+".",tag:"Your game data"});
  });
 }
 recommendations.sort((a,b)=>b.gameCount-a.gameCount||(b.lineScore??-1)-(a.lineScore??-1)||b.openingGameCount-a.openingGameCount||a.name.localeCompare(b.name));
 return {recommendations:recommendations.slice(0,12),analysedGames,openingCount:groups.size};
}
