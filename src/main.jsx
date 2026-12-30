import React,{useEffect,useId,useMemo,useRef,useState} from "react";
import{createKokoroTts,createWebSpeechTts,DEFAULT_KOKORO_MODEL}from"@superactive/inbrowser-ai";
import{createRoot}from"react-dom/client";
import{Chess}from"chess.js";
import{validateLichessPuzzle,playLichessPuzzleMove,normalizeLichessBatchPuzzle,getRushPuzzleDifficulty}from"./puzzle-logic.js";
import{collectOpeningLineLeaves,getParentOpeningId,resolveOpeningLibraryId,sameOpeningMoveSequence,validateOpeningPracticeLines,openingPreferenceKey,applyOpeningMovePreferences,buildPreferredContinuation,playExplorerMove}from"./opening-catalogue.js";
import{getBoardCoordinateLabels}from"./board-coordinates.js";
import{supabase,supabaseFunctionUrl,supabaseFunctionHeaders}from"./lib/supabase.js";
import SocialHub from "./SocialHub.jsx";
import CommunityHub from "./CommunityHub.jsx";
import OnlinePlay from "./OnlinePlay.jsx";
import WatchHub from "./WatchHub.jsx";
import PersonalRepertoire from "./PersonalRepertoire.jsx";
import{getSavedChessComPersonalRepertoireLines}from"./personal-repertoire.js";
import{Activity,ArrowRight,BarChart3,BookOpen,Brain,Check,ChevronRight,CloudDownload,Crown,ExternalLink,FileUp,Flag,Headphones,Home,Library,Menu,PanelLeftClose,PanelLeftOpen,Plus,Puzzle,Radio,RefreshCw,Search,Settings as SettingsIcon,ShieldCheck,Target,Trophy,Trash2,X,Users}from"lucide-react";
import"./styles.css";
const KEY="gm-lines-data-v1";
const storageGet=(key)=>{try{return window.localStorage.getItem(key)}catch{return null}};
const storageSet=(key,value)=>{try{window.localStorage.setItem(key,value)}catch{}};
const BG_DB_NAME="zerohero-backgrounds";
const BG_DB_STORE="images";
const openBackgroundDb=()=>new Promise((resolve,reject)=>{if(!window.indexedDB){reject(new Error("Your browser does not support local image storage."));return}const request=window.indexedDB.open(BG_DB_NAME,1);request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(BG_DB_STORE))request.result.createObjectStore(BG_DB_STORE)};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error||new Error("Could not open image storage."))});
const saveBackgroundBlob=async(blob,name)=>{const db=await openBackgroundDb();await new Promise((resolve,reject)=>{const tx=db.transaction(BG_DB_STORE,"readwrite");tx.objectStore(BG_DB_STORE).put({blob,name},"page-background");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error("Could not save the image."));tx.onabort=()=>reject(tx.error||new Error("Image save was cancelled."))});db.close()};
const readBackgroundBlob=async()=>{const db=await openBackgroundDb();const value=await new Promise((resolve,reject)=>{const tx=db.transaction(BG_DB_STORE,"readonly");const req=tx.objectStore(BG_DB_STORE).get("page-background");req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error||new Error("Could not read the saved image."))});db.close();return value};
const deleteBackgroundBlob=async()=>{const db=await openBackgroundDb();await new Promise((resolve,reject)=>{const tx=db.transaction(BG_DB_STORE,"readwrite");tx.objectStore(BG_DB_STORE).delete("page-background");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error("Could not remove the image."))});db.close()};
const BACKGROUND_BUCKET="user-backgrounds";
const backgroundObjectPath=userId=>userId+"/page-background.jpg";
const uploadBackgroundToCloud=async(userId,blob)=>{const{error}=await supabase.storage.from(BACKGROUND_BUCKET).upload(backgroundObjectPath(userId),blob,{upsert:true,contentType:"image/jpeg",cacheControl:"3600"});if(error)throw error};
const prepareHomepageImage=file=>new Promise((resolve,reject)=>{const sourceUrl=URL.createObjectURL(file);const img=new Image();img.onload=()=>{try{const scale=Math.min(1,2200/Math.max(img.naturalWidth,img.naturalHeight));const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Image editor is unavailable.");ctx.drawImage(img,0,0,canvas.width,canvas.height);canvas.toBlob(blob=>{URL.revokeObjectURL(sourceUrl);if(blob)resolve(blob);else reject(new Error("Could not prepare this image."))},"image/jpeg",0.86)}catch(error){URL.revokeObjectURL(sourceUrl);reject(error)}};img.onerror=()=>{URL.revokeObjectURL(sourceUrl);reject(new Error("That image could not be opened."))};img.src=sourceUrl});
const prepareBackgroundBlob=file=>new Promise((resolve,reject)=>{const sourceUrl=URL.createObjectURL(file);const img=new Image();img.onload=()=>{try{const scale=Math.min(1,2560/Math.max(img.naturalWidth,img.naturalHeight));const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Image editor is unavailable.");ctx.drawImage(img,0,0,canvas.width,canvas.height);canvas.toBlob(blob=>{URL.revokeObjectURL(sourceUrl);if(blob)resolve(blob);else reject(new Error("Could not prepare this image."))},"image/jpeg",0.86)}catch(error){URL.revokeObjectURL(sourceUrl);reject(error)}};img.onerror=()=>{URL.revokeObjectURL(sourceUrl);reject(new Error("That image could not be opened."))};img.src=sourceUrl});
const read=()=>{try{return JSON.parse(storageGet(KEY)||"{}")}catch{return{}}};
const saved=read();
const START="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const nav=[["home","Overview",Home],["online-play","Casual",Activity],["ranked","Competitive",Trophy],["openings","Opening library",BookOpen],["repertoire","Repertoire",Library],["explorer","Opening explorer",Search],["opening-study","Variation Training",Target],["games","My games",Activity],["world-championship","World Championship",Trophy],["watch","Watch",Radio],["friends","Friends & Social",Users],["community","Community & Fair Play",ShieldCheck],["puzzles","Puzzle trainer",Puzzle],["blunder-replay","Blunder replay",Activity],["endgames","Endgame study",Target],["middlegame","Middlegame plans",Brain],["coach-hub","Coach",Brain],["training-calendar","Training calendar",BarChart3],["progress","Progress",BarChart3],["settings","Settings",SettingsIcon],["profile","Profile",Users]];
const glyph={wk:"♚",wq:"♛",wr:"♜",wb:"♝",wn:"♞",wp:"♟",bk:"♚",bq:"♛",br:"♜",bb:"♝",bn:"♞",bp:"♟"};
const OPENING_LIBRARY=[
{id:"petrov",name:"Petrov Defence",eco:"C42",side:"Black",category:"Open Game",tag:"Solid",description:"A practical Petrov repertoire built around the 12 Three Knights replies from the Lichess explorer plus the Kholmov Gambit, with 20 legal human-game exercises for every branch.",moves:"1. e4 e5 2. Nf3 Nf6"},
{id:"sicilian",name:"Sicilian Defence",eco:"B20",side:"Black",category:"Semi-Open",tag:"Dynamic",description:"An ambitious answer to 1.e4. Black fights for counterplay and accepts an unbalanced position.",moves:"1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6"},
{id:"sicilian-alapin",name:"Sicilian: Alapin Variation",eco:"B22",side:"White",category:"Semi-Open",tag:"Central control",description:"White meets the Sicilian with 2.c3, preparing d4 and a broad central pawn centre. Practise Black’s main replies and practical White continuations.",moves:"1. e4 c5 2. c3"},
{id:"ruy",name:"Ruy Lopez",eco:"C60",side:"White",category:"Open Game",tag:"Classical",description:"A classical 1.e4 opening that builds long-term pressure on the centre and the e5-pawn.",moves:"1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7"},
{id:"italian",name:"Italian Game",eco:"C50",side:"White",category:"Open Game",tag:"Attacking",description:"Rapid development and central control, with plans ranging from quiet manoeuvring to direct kingside attacks.",moves:"1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d3"},
{id:"french",name:"French Defence",eco:"C00",side:"Black",category:"Semi-Open",tag:"Strategic",description:"Black challenges the centre with ...d5 and creates a characteristic pawn structure with clear counterplay.",moves:"1. e4 e6 2. d4 d5 3. Nc3 Nf6 4. e5 Nfd7 5. f4 c5"},
{id:"caro",name:"Caro-Kann Defence",eco:"B10",side:"Black",category:"Semi-Open",tag:"Solid",description:"A dependable structure against 1.e4, combining sound development with active piece play.",moves:"1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5 5. Ng3 Bg6"},
{id:"queens-gambit",name:"Queen's Gambit",eco:"D06",side:"White",category:"Closed Game",tag:"Positional",description:"White offers the c-pawn to gain central influence and long-term pressure.",moves:"1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O"},
{id:"slav",name:"Slav Defence",eco:"D10",side:"Black",category:"Closed Game",tag:"Solid",description:"A solid Queen's Gambit response that supports the d5-pawn with ...c6 while keeping the c8-bishop free.",moves:"1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3 dxc4 5. a4 Bf5"},
{id:"kings-indian",name:"King's Indian Defence",eco:"E60",side:"Black",category:"Indian Defence",tag:"Counterattack",description:"Black allows White space, then seeks dynamic counterplay with ...e5 or ...c5 and kingside pressure.",moves:"1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Nf3 O-O"},
{id:"nimzo",name:"Nimzo-Indian Defence",eco:"E20",side:"Black",category:"Indian Defence",tag:"Strategic",description:"Black pins the c3-knight and fights for control of the centre, often accepting structural concessions in return.",moves:"1. d4 Nf6 2. c4 e6 3. Nc3 Bb4 4. e3 O-O 5. Bd3 d5"},
{id:"grunfeld",name:"Grünfeld Defence",eco:"D70",side:"Black",category:"Indian Defence",tag:"Dynamic",description:"Black invites a broad white centre and attacks it with active piece play and pressure on d4.",moves:"1. d4 Nf6 2. c4 g6 3. Nc3 d5 4. cxd5 Nxd5 5. e4 Nxc3"},
{id:"english",name:"English Opening",eco:"A10",side:"White",category:"Flank Opening",tag:"Flexible",description:"A flexible 1.c4 system that controls d5 and can transpose into many queen's pawn structures.",moves:"1. c4 e5 2. Nc3 Nf6 3. g3 d5 4. cxd5 Nxd5 5. Bg2"},
{id:"reti",name:"Réti Opening",eco:"A04",side:"White",category:"Flank Opening",tag:"Hypermodern",description:"White develops flexibly and pressures the centre from the flanks rather than occupying it immediately.",moves:"1. Nf3 d5 2. c4 e6 3. g3 Nf6 4. Bg2 Be7 5. O-O"},
{id:"scandinavian",name:"Scandinavian Defence",eco:"B01",side:"Black",category:"Semi-Open",tag:"Direct",description:"Black immediately challenges the e4-pawn with ...d5 and chooses a clear, direct structure.",moves:"1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 4. d4 Nf6 5. Nf3 c6"},
{id:"pirc",name:"Pirc Defence",eco:"Bைக்",side:"Black",category:"Semi-Open",tag:"Flexible",description:"Black develops with ...d6 and ...Nf6, inviting a centre that can later be challenged with timely breaks.",moves:"1. e4 d6 2. d4 Nf6 3. Nc3 g6 4. Nf3 Bg7 5. Be2 O-O"}
,
{id:"alekhine",name:"Alekhine Defence",eco:"B02",side:"Black",category:"Semi-Open",tag:"Provocative",description:"Tempt White to advance pawns, then attack the extended centre.",moves:"1. e4 Nf6 2. e5 Nd5 3. d4 d6 4. Nf3 g6 5. c4 Nb6"},
{id:"modern",name:"Modern Defence",eco:"B06",side:"Black",category:"Semi-Open",tag:"Hypermodern",description:"A flexible fianchetto system that lets White occupy the centre before challenging it.",moves:"1. e4 g6 2. d4 Bg7 3. Nc3 d6 4. Nf3 a6 5. Be2 b5"},
{id:"vienna",name:"Vienna Game",eco:"C25",side:"White",category:"Open Game",tag:"Attacking",description:"White develops the knight to c3 and keeps aggressive central and kingside options.",moves:"1. e4 e5 2. Nc3 Nf6 3. f4 d5 4. fxe5 Nxe4 5. Nf3"},
{id:"scotch",name:"Scotch Game",eco:"C45",side:"White",category:"Open Game",tag:"Open positions",description:"White immediately challenges the centre with d4 and opens lines for active pieces.",moves:"1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Nxd4 Nf6 5. Nc3 Bb4"},
{id:"four-knights",name:"Four Knights Game",eco:"C47",side:"White",category:"Open Game",tag:"Classical",description:"Both sides develop naturally, creating a sound and instructive open-game structure.",moves:"1. e4 e5 2. Nf3 Nc6 3. Nc3 Nf6 4. Bb5 Bb4 5. O-O O-O"},
{id:"bishops",name:"Bishop's Opening",eco:"C23",side:"White",category:"Open Game",tag:"Flexible",description:"White develops the bishop early and can transpose into several open-game systems.",moves:"1. e4 e5 2. Bc4 Nf6 3. d3 c6 4. Nf3 d5 5. exd5 cxd5"},
{id:"kings-gambit",name:"King's Gambit",eco:"C30",side:"White",category:"Open Game",tag:"Aggressive",description:"White offers a pawn for rapid development and attacking chances.",moves:"1. e4 e5 2. f4 exf4 3. Nf3 g5 4. h4 g4 5. Ne5"},
{id:"sicilian-najdorf",name:"Sicilian: Najdorf",eco:"B90",side:"Black",category:"Semi-Open",tag:"Sharp",description:"An ambitious Sicilian system with flexible central breaks.",moves:"1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 e5"},
{id:"sicilian-dragon",name:"Sicilian: Dragon",eco:"B70",side:"Black",category:"Semi-Open",tag:"Attacking",description:"Black fianchettoes the bishop and seeks active play on the long diagonal.",moves:"1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 g6 6. Be3 Bg7"},
{id:"sicilian-accelerated",name:"Sicilian: Accelerated Dragon",eco:"B34",side:"Black",category:"Semi-Open",tag:"Dynamic",description:"Black fianchettoes quickly and retains the option of ...d5 in one move.",moves:"1. e4 c5 2. Nf3 Nc6 3. d4 cxd4 4. Nxd4 g6 5. Nc3 Bg7"},
{id:"sicilian-sveshnikov",name:"Sicilian: Sveshnikov",eco:"B33",side:"Black",category:"Semi-Open",tag:"Dynamic",description:"Black accepts a structural weakness for active piece play and central control.",moves:"1. e4 c5 2. Nf3 Nc6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 e5"},
{id:"french-advance",name:"French: Advance Variation",eco:"C02",side:"Black",category:"Semi-Open",tag:"Counterattack",description:"Black challenges White's space with ...c5 and targets d4.",moves:"1. e4 e6 2. d4 d5 3. e5 c5 4. c3 Nc6 5. Nf3 Qb6"},
{id:"french-winawer",name:"French: Winawer",eco:"C15",side:"Black",category:"Semi-Open",tag:"Complex",description:"Black pins the c3-knight with ...Bb4 and creates a rich strategic battle.",moves:"1. e4 e6 2. d4 d5 3. Nc3 Bb4 4. e5 c5 5. a3 Bxc3+"},
{id:"caro-advance",name:"Caro-Kann: Advance",eco:"B12",side:"Black",category:"Semi-Open",tag:"Solid",description:"Black attacks the advanced e5-pawn and then challenges the centre.",moves:"1. e4 c6 2. d4 d5 3. e5 Bf5 4. Nf3 e6 5. Be2"},
{id:"qga",name:"Queen's Gambit Accepted",eco:"D20",side:"Black",category:"Closed Game",tag:"Active",description:"Black accepts the c4-pawn temporarily and develops actively against the centre.",moves:"1. d4 d5 2. c4 dxc4 3. Nf3 Nf6 4. e3 e6 5. Bxc4 c5"},
{id:"benoni",name:"Modern Benoni",eco:"A60",side:"Black",category:"Indian Defence",tag:"Dynamic",description:"An unbalanced structure with queenside counterplay and active pieces.",moves:"1. d4 Nf6 2. c4 c5 3. d5 e6 4. Nc3 exd5 5. cxd5 d6"},
{id:"benko",name:"Benko Gambit",eco:"A57",side:"Black",category:"Indian Defence",tag:"Positional pressure",description:"Black offers a pawn for long-term pressure on queenside files.",moves:"1. d4 Nf6 2. c4 c5 3. d5 b5 4. cxb5 a6 5. bxa6 Bxa6"},
{id:"dutch",name:"Dutch Defence",eco:"A80",side:"Black",category:"Closed Game",tag:"Aggressive",description:"Black fights for e4 and creates kingside attacking chances with ...f5.",moves:"1. d4 f5 2. g3 Nf6 3. Bg2 e6 4. Nf3 Be7 5. O-O O-O"},
{id:"london",name:"London System",eco:"D02",side:"White",category:"Closed Game",tag:"System",description:"A practical setup with Bf4 and e3, building a stable centre and clear plans.",moves:"1. d4 d5 2. Nf3 Nf6 3. Bf4 e6 4. e3 c5 5. c3 Nc6"},
{id:"colle",name:"Colle System",eco:"D04",side:"White",category:"Closed Game",tag:"System",description:"White builds a compact centre and prepares a timely e4 break.",moves:"1. d4 d5 2. Nf3 Nf6 3. e3 e6 4. Bd3 c5 5. c3 Nc6"},
{id:"catalan",name:"Catalan Opening",eco:"E00",side:"White",category:"Closed Game",tag:"Positional",description:"White fianchettoes the bishop and combines central control with long-term pressure.",moves:"1. d4 Nf6 2. c4 e6 3. g3 d5 4. Bg2 Be7 5. Nf3 O-O"},
{id:"trompowsky",name:"Trompowsky Attack",eco:"A45",side:"White",category:"Closed Game",tag:"Practical",description:"White develops the bishop to g5 early and asks Black to make an immediate decision.",moves:"1. d4 Nf6 2. Bg5 Ne4 3. Bf4 d5 4. e3 e6 5. Bd3"},
{id:"budapest",name:"Budapest Gambit",eco:"A51",side:"Black",category:"Indian Defence",tag:"Tricky",description:"Black offers a pawn for rapid development and active piece play.",moves:"1. d4 Nf6 2. c4 e5 3. dxe5 Ng4 4. Bf4 Nc6 5. Nf3 Bb4+"},
{id:"queens-indian",name:"Queen's Indian Defence",eco:"E12",side:"Black",category:"Indian Defence",tag:"Strategic",description:"Black develops the queen's bishop on the long diagonal and keeps a flexible centre.",moves:"1. d4 Nf6 2. c4 e6 3. Nf3 b6 4. g3 Bb7 5. Bg2 Be7"},
{id:"bogo-indian",name:"Bogo-Indian Defence",eco:"E11",side:"Black",category:"Indian Defence",tag:"Solid",description:"Black checks on b4 and aims for sound development and central control.",moves:"1. d4 Nf6 2. c4 e6 3. Nf3 Bb4+ 4. Bd2 Qe7 5. g3 Nc6"},
{id:"four-knights-english",name:"English: Four Knights",eco:"A28",side:"White",category:"Flank Opening",tag:"Flexible",description:"A flexible English setup with knights developed before choosing the central structure.",moves:"1. c4 e5 2. Nc3 Nf6 3. Nf3 Nc6 4. g3 d5 5. cxd5 Nxd5"},
{id:"kings-indian-attack",name:"King's Indian Attack",eco:"A07",side:"White",category:"Flank Opening",tag:"Attacking setup",description:"White uses a kingside fianchetto and a flexible centre to prepare a kingside advance.",moves:"1. Nf3 d5 2. g3 Nf6 3. Bg2 e6 4. O-O Be7 5. d3 O-O"},
{id:"bird",name:"Bird's Opening",eco:"A02",side:"White",category:"Flank Opening",tag:"Unusual",description:"White claims kingside space with f4 and steers the game into distinctive structures.",moves:"1. f4 d5 2. Nf3 Nf6 3. e3 e6 4. b3 Be7 5. Bb2 O-O"},
{id:"polish",name:"Polish Opening",eco:"A00",side:"White",category:"Flank Opening",tag:"Unusual",description:"An offbeat b4 system that grabs queenside space and can surprise an unprepared opponent.",moves:"1. b4 e5 2. Bb2 f6 3. b5 d5 4. e3 Be6 5. Nf3"}
];
function getParentLibraryOpening(item){
 const rawId=String(item?.id||"").replace(/^library-/,"");
 const byId=[...OPENING_LIBRARY].sort((a,b)=>b.id.length-a.id.length).find(opening=>rawId===opening.id||rawId.startsWith(opening.id+"-"));
 const byName=[...OPENING_LIBRARY].sort((a,b)=>b.name.length-a.name.length).find(opening=>{const name=String(item?.name||"").trim();return name===opening.name||name.startsWith(opening.name+" · ")||name.startsWith(opening.name+":")});
 const matched=byId||byName;
 if(!matched)return null;
 // Keep each named variation (especially White Alapin) as its own repertoire card.
 // Collapsing to the parent Sicilian loses the variation-specific starting position.
 const exactId=resolveOpeningLibraryId(item?.id,OPENING_LIBRARY.map(opening=>opening.id));
 return OPENING_LIBRARY.find(opening=>opening.id===(exactId||matched.id))||matched;
}
function getRepertoireGroupInfo(item){
 const library=getParentLibraryOpening(item);
 if(library){
  const side=item?.colour==="White"||item?.colour==="Black"?item.colour:(library.side||"White");
  return {key:"library:"+library.id+"|"+side,library,label:library.name,colour:side};
 }
 const rawName=String(item?.name||"Custom").trim();
 const label=rawName.split(/\\s+[·:]\\s+/)[0].trim()||"Custom";
 const colour=item?.colour||"Imported";
 return {key:"custom:"+label.toLowerCase()+"|"+colour,library:null,label,colour};
}
function openingArrows(pgn){try{const g=new Chess();g.loadPgn(pgn);return g.history({verbose:true}).slice(0,8).map(m=>({from:m.from,to:m.to,side:m.color}))}catch{return []}}
function explainMove(move){if(!move)return "You have completed this line. Review the moves and remember the key ideas.";const san=move.san,uci=move.uci,from=uci.slice(0,2),to=uci.slice(2,4),piece=san[0],name=piece==="N"?"knight":piece==="B"?"bishop":piece==="R"?"rook":piece==="Q"?"queen":piece==="K"?"king":"pawn";if(san.startsWith("O-O"))return "Castling moves your king to safety and brings a rook toward the centre.";if(san.includes("#"))return "Checkmate: this move attacks the king with no legal escape.";if(san.includes("+"))return "This move gives check. The opponent must respond to the king threat.";if(san.includes("x"))return "This "+name+" captures on "+to+". Check whether the capture wins material or improves your position.";if(["e4","d4","e5","d5","c4","c5"].includes(to))return "The "+name+" moves to "+to+" to fight for central control and create space for the other pieces.";if(piece==="N"||piece==="B")return "Develop your "+name+" to "+to+". Active pieces control important squares and help prepare king safety.";if(piece==="R"||piece==="Q")return "Improve your "+name+" by moving it to "+to+". Look for open files, pressure and coordination.";return "Play "+san+" ("+from+" to "+to+"). This supports the position and helps coordinate your pieces. Ask what this move attacks and what it leaves undefended."}
const BOARD_PRESETS={"slate":["#e0e1e6","#3e475d","#222a3a"],"green":["#eeeed2","#769656","#4d6540"],"blue":["#dee3e6","#8ca2ad","#526b78"],"walnut":["#f6d9a5","#a95f32","#512719"],"purple":["#e6dcf4","#8e78ad","#58466f"],"ice":["#e8edf2","#91a9c2","#536b85"],"mono":["#e5e5e5","#888888","#484848"],"coral":["#f5dfd6","#c87968","#75463f"],"gold":["#f1e4b8","#b99a52","#75602f"],"ocean":["#e4f2f3","#267b91","#16404f"],"midnight":["#c8d0e3","#39415f","#171d35"],"lavender":["#f0e5f7","#9c79b6","#604775"],"rose":["#f9e1e5","#bd7189","#713e55"],"sand":["#f2dfbd","#c69a62","#785532"],"forest":["#e0e9d8","#547b4d","#29442f"],"mint":["#e0f2e9","#68a88f","#326b59"],"cherry":["#f2d9d8","#a94d59","#602b39"],"copper":["#f0d4b8","#b66b3d","#60351f"],"amethyst":["#e9def7","#8065b0","#49376e"],"iceberg":["#e8f4fa","#79a9c4","#3c6078"],"desert":["#f5e8c9","#b89b64","#6d5836"],"neon":["#d4f4ec","#237d78","#163b48"],"parchment":["#f5edda","#c6b58c","#796746"],"ember":["#f3d9c6","#b85d45","#642d2b"],"royal":["#e8e1f3","#67558d","#302748"]};
function playBoardSound(kind="move"){
 try{
  const AudioContextClass=window.AudioContext||window.webkitAudioContext;
  if(!AudioContextClass)return;
  const context=new AudioContextClass();
  const now=context.currentTime;
  const presets={move:[520,0.055],capture:[300,0.11],check:[760,0.16]};
  const [frequency,duration]=presets[kind]||presets.move;
  const oscillator=context.createOscillator();
  const gain=context.createGain();
  oscillator.type=kind==="capture"?"triangle":"sine";
  oscillator.frequency.setValueAtTime(frequency,now);
  if(kind==="check")oscillator.frequency.exponentialRampToValueAtTime(980,now+duration*.7);
  gain.gain.setValueAtTime(.0001,now);
  gain.gain.exponentialRampToValueAtTime(kind==="capture"?.12:.075,now+.012);
  gain.gain.exponentialRampToValueAtTime(.0001,now+duration);
  oscillator.connect(gain);gain.connect(context.destination);
  oscillator.start(now);oscillator.stop(now+duration+.02);
  oscillator.onended=()=>context.close().catch(()=>{});
 }catch{}
}
const PIECE_THEMES=["alpha","anarcandy","caliente","california","cardinal","cburnett","celtic","chess7","chessboart","chessnut","companion","cooke","disguised","dubrovny","fantasy","firi","fresca","gioco","governor","horsey","icpieces","kiwen-suwi","kosal","leipzig","letter","maestro","merida","minimal-warmth","monarchy","mono","mpchess","papercut","pirouetti","pixel","reillycraig","rhosgfx","riohacha","shahi-ivory-brown","shapes","spatial","staunty","tatiana","totoy","xkcd"];
const PIECE_THEME_NAMES={cburnett:"Classic",merida:"Merida",alpha:"Alpha",anarcandy:"Anarcandy",caliente:"Caliente",california:"California",cardinal:"Cardinal",celtic:"Celtic",chess7:"Chess 7",chessboart:"Chessboart",chessnut:"Chessnut",companion:"Companion",cooke:"Cooke",disguised:"Disguised",dubrovny:"Dubrovny",fantasy:"Fantasy",firi:"Firi",fresca:"Fresca",gioco:"Gioco",governor:"Governor",horsey:"Horsey",icpieces:"IC Pieces","kiwen-suwi":"Kiwen-Suwi",kosal:"Kosal",leipzig:"Leipzig",letter:"Letter",maestro:"Maestro","minimal-warmth":"Minimal Warmth",monarchy:"Monarchy",mono:"Mono",mpchess:"MP Chess",papercut:"Papercut",pirouetti:"Pirouetti",pixel:"Pixel",reillycraig:"Reilly Craig",rhosgfx:"Rhosgfx",riohacha:"Riohacha","shahi-ivory-brown":"Shahi Ivory Brown",shapes:"Shapes",spatial:"Spatial",staunty:"Staunty",tatiana:"Tatiana",totoy:"Totoy",xkcd:"XKCD"};
function ChessPiece({type,className="",pieceStyle="cburnett"}){
 const white=className.includes("white-piece");
 const color=white?"w":"b";
 const letter=String(type||"p").toUpperCase();
 const theme=PIECE_THEMES.includes(pieceStyle)?pieceStyle:"cburnett";
 const names={k:"King",q:"Queen",r:"Rook",b:"Bishop",n:"Knight",p:"Pawn"};
 return <img className={"chess-piece-svg "+className} src={`https://lichess1.org/assets/piece/${theme}/${color}${letter}.svg`} alt={(white?"White ":"Black ")+(names[String(type||"p").toLowerCase()]||"chess piece")} draggable="false" loading="lazy" decoding="async"/>;
}
function Board({fen,onMove,disabled=false,orientation="Black",arrows=[],onDoubleClickSquare}){
 const game=useMemo(()=>{try{return new Chess(fen)}catch{return new Chess()}},[fen]);
 const [from,setFrom]=useState(null),[targets,setTargets]=useState([]);
 const [moveMethod,setMoveMethod]=useState(()=>storageGet("mw-move-method")||"both");
 const [pieceStyle,setPieceStyle]=useState(()=>{const saved=storageGet("gm-lines-piece-style");return PIECE_THEMES.includes(saved)?saved:"cburnett"});
 const [effects,setEffects]=useState(()=>({speed:storageGet("mw-piece-animation-speed")||"medium",style:storageGet("mw-piece-animation-style")||"natural"}));
 const [soundsEnabled,setSoundsEnabled]=useState(()=>storageGet("mw-board-sounds")!=="false");
 const [drawMode,setDrawMode]=useState(false),[drawSource,setDrawSource]=useState(null),[userArrows,setUserArrows]=useState([]),[userCircles,setUserCircles]=useState([]);
 const [movingPiece,setMovingPiece]=useState(null);
 const drawingRef=useRef(null),suppressClickRef=useRef(false),animationId=useRef(0);
 const arrowId=useId().replace(/:/g,"");
 useEffect(()=>{
  const update=e=>setMoveMethod(e.detail||storageGet("mw-move-method")||"both");
  const updateEffects=e=>setEffects({speed:e.detail?.pieceAnimationSpeed||"medium",style:e.detail?.pieceAnimationStyle||"natural"});
  const updateSounds=e=>setSoundsEnabled(e.detail!==false);
  const updatePieces=e=>setPieceStyle(PIECE_THEMES.includes(e.detail)?e.detail:"cburnett");
  window.addEventListener("mw-piece-style",updatePieces);window.addEventListener("mw-move-method",update);window.addEventListener("mw-board-effects",updateEffects);window.addEventListener("mw-board-sounds",updateSounds);
  return()=>{window.removeEventListener("mw-piece-style",updatePieces);window.removeEventListener("mw-move-method",update);window.removeEventListener("mw-board-effects",updateEffects);window.removeEventListener("mw-board-sounds",updateSounds)}
 },[]);
 useEffect(()=>{
  if(!movingPiece||movingPiece.stage!==0)return;
  const id=movingPiece.id;
  const frame=requestAnimationFrame(()=>setMovingPiece(current=>current?.id===id?{...current,stage:1}:current));
  const duration=effects.speed==="fast"?150:effects.speed==="slow"?360:240;
  const timer=setTimeout(()=>setMovingPiece(current=>current?.id===id?null:current),duration+40);
  return()=>{cancelAnimationFrame(frame);clearTimeout(timer)};
 },[movingPiece?.id,effects.speed]);
 const flipped=orientation==="Black";
 const performMove=(start,end)=>{
  if(!onMove)return;
  const candidate=game.moves({square:start,verbose:true}).find(move=>move.to===end);
  if(!candidate)return;
  const next=new Chess(game.fen());let result=null;
  try{result=next.move({from:start,to:end,promotion:"q"})}catch{}
  if(!result)return;
  if(soundsEnabled)playBoardSound(next.isCheck()?"check":result.captured?"capture":"move");
  if(!result.flags?.includes("k")&&!result.flags?.includes("q")){
   setMovingPiece({id:++animationId.current,from:start,to:end,piece:result.piece,color:result.color,stage:0});
  }else setMovingPiece(null);
  setFrom(null);setTargets([]);
  onMove(start,end);
 };
 const allArrows=[...arrows,...userArrows];
 const squarePosition=square=>({x:"abcdefgh".indexOf(square?.[0])+.5,y:8-Number(square?.[1])+.5});
 const toggleArrow=(start,end)=>setUserArrows(current=>current.some(a=>a.from===start&&a.to===end)?current.filter(a=>!(a.from===start&&a.to===end)):[...current,{from:start,to:end}]);
 const toggleCircle=square=>setUserCircles(current=>current.includes(square)?current.filter(x=>x!==square):[...current,square]);
 const selectPiece=sq=>{
  const p=game.get(sq);
  if(p&&p.color===game.turn()){
   setFrom(sq);
   setTargets(game.moves({square:sq,verbose:true}).map(move=>move.to));
  }else{setFrom(null);setTargets([])}
 };
 const squareClick=sq=>{
  if(disabled)return;
  if(drawMode){
   if(!drawSource)setDrawSource(sq);
   else{if(drawSource!==sq)toggleArrow(drawSource,sq);setDrawSource(null)}
   return;
  }
  if(from&&targets.includes(sq)){performMove(from,sq);return}
  selectPiece(sq);
 };
 const pointerDown=(event,sq)=>{
  if(disabled)return;
  if(event.button===2||event.shiftKey){
   event.preventDefault();
   drawingRef.current={from:sq,kind:"annotation"};
   suppressClickRef.current=true;
   return;
  }
  if(drawMode||event.button!==0||moveMethod==="click")return;
  const p=game.get(sq);
  if(p&&p.color===game.turn()){
   setFrom(sq);
   setTargets(game.moves({square:sq,verbose:true}).map(move=>move.to));
  }
 };
 const pointerUp=(event,sq)=>{
  if(drawingRef.current){
   const startSquare=drawingRef.current.from;
   drawingRef.current=null;
   if(startSquare===sq)toggleCircle(sq);else toggleArrow(startSquare,sq);
   suppressClickRef.current=true;
   window.setTimeout(()=>{suppressClickRef.current=false},140);
   return;
  }
  if(disabled||drawMode||moveMethod==="click")return;
  if(from&&targets.includes(sq)){
   event.preventDefault();performMove(from,sq);
   suppressClickRef.current=true;
   window.setTimeout(()=>{suppressClickRef.current=false},140);
  }
 };
 const squares=[];
 for(let r=0;r<8;r++)for(let c=0;c<8;c++){
  const sq="abcdefgh"[c]+(8-r),p=game.get(sq),hideDestination=!!movingPiece&&movingPiece.to===sq;
  const isTarget=targets.includes(sq),isCaptureTarget=isTarget&&!!p;
  squares.push(<button type="button" key={sq} disabled={disabled} draggable={false}
   onContextMenu={event=>event.preventDefault()}
   onPointerDown={event=>pointerDown(event,sq)}
   onPointerUp={event=>pointerUp(event,sq)}
   onPointerCancel={()=>{drawingRef.current=null}}
   className={"square "+((r+c)%2?"dark":"light")+(from===sq?" selected":"")+(isTarget?" target":"")+(isCaptureTarget?" capture-target":"")+(drawSource===sq?" draw-source":"")+(userCircles.includes(sq)?" user-circle":"")}
   onClick={()=>{if(suppressClickRef.current){suppressClickRef.current=false;return}squareClick(sq)}}
   onDoubleClick={()=>{if(onDoubleClickSquare&&!disabled&&!drawMode){const piece=game.get(sq);if(piece&&piece.color===game.turn())onDoubleClickSquare(sq,game.moves({square:sq,verbose:true}))}}}>
   {p&&!hideDestination&&<ChessPiece key={sq+"-"+p.color+"-"+p.type} type={p.type} pieceStyle={pieceStyle} className={(p.color==="w"?"white-piece":"black-piece")+" mw-piece-motion mw-motion-"+effects.style+" mw-speed-"+effects.speed}/>}
   {(()=>{const coordinates=getBoardCoordinateLabels(sq,orientation);return <>{coordinates.rank&&<i>{sq[1]}</i>}{coordinates.file&&<em>{sq[0]}</em>}</>})()}
  </button>);
 }
 let animatedStyle={};
 if(movingPiece){
  const fromPos=squarePosition(movingPiece.from),toPos=squarePosition(movingPiece.to);
  animatedStyle={left:(fromPos.x-.5)*12.5+"%",top:(fromPos.y-.5)*12.5+"%",transform:movingPiece.stage===1?"translate3d("+((toPos.x-fromPos.x)*100)+"%,"+((toPos.y-fromPos.y)*100)+"%,0)":"translate3d(0,0,0)"};
 }
 return <div className="board-layout" onContextMenu={event=>event.preventDefault()}>
  <div className="board-draw-tools" role="toolbar" aria-label="Board annotation tools">
   <button type="button" className={drawMode?"active":""} title={drawMode?"Exit arrow drawing":"Draw arrows"} aria-label={drawMode?"Exit arrow drawing mode":"Draw arrows"} aria-pressed={drawMode} onClick={()=>{setDrawMode(value=>!value);setDrawSource(null)}}><ArrowRight size={15}/><span>{drawMode?"Drawing":"Draw arrows"}</span></button>
   {(userArrows.length>0||userCircles.length>0||drawSource)&&<button type="button" title="Clear drawn arrows and circles" aria-label="Clear drawn arrows and circles" onClick={()=>{setUserArrows([]);setUserCircles([]);setDrawSource(null)}}><X size={14}/><span>Clear</span></button>}
  </div>
  <div className="board-wrap">
  <div className={"board"+(flipped?" flipped":"")}>{squares}</div>
  {movingPiece&&<div className={"board-animation-layer"+(flipped?" flipped":"")} aria-hidden="true"><div className={"board-animation-piece mw-animation-"+effects.speed} style={animatedStyle}><ChessPiece type={movingPiece.piece} pieceStyle={pieceStyle} className={movingPiece.color==="w"?"white-piece":"black-piece"}/></div></div>}
  {(allArrows.length>0||userCircles.length>0)&&<svg className={"board-arrows"+(flipped?" flipped":"")} viewBox="0 0 8 8" preserveAspectRatio="none" aria-label="Move arrows and board annotations">
   <defs><marker id={"move-arrow-"+arrowId} markerWidth=".28" markerHeight=".28" refX=".24" refY=".14" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0 L.28 .14 L0 .28 Z" fill="context-stroke"/></marker></defs>
   {userCircles.map(square=>{const p=squarePosition(square);return <circle key={"circle-"+square} cx={p.x} cy={p.y} r=".43" fill="none" stroke="#e1a62f" strokeWidth=".09" opacity=".95"/>})}
   {allArrows.map((arrow,index)=>{const a=squarePosition(arrow.from),b=squarePosition(arrow.to),selected=index===0&&arrow.kind==="selected",color=selected?"#6f9f73":index%2?"#2786c7":"#e1a62f";return <g key={index}>{selected&&<rect x={a.x-.5} y={a.y-.5} width="1" height="1" rx=".04" fill="#6f9f73" opacity=".24"/>}<line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={selected?".13":arrow.kind==="best"?".095":".11"} strokeLinecap="round" opacity={selected?".78":".78"} markerEnd={"url(#move-arrow-"+arrowId+")"}/></g>})}
  </svg>}
  </div>
 </div>;
}

function BoardPreview({fen,orientation="White"}) {
 const game=useMemo(()=>{try{return new Chess(fen)}catch{return new Chess()}},[fen]);
 const flipped=orientation==="Black";
 const pieceStyle=storageGet("gm-lines-piece-style")||"cburnett";
 const squares=[];
 for(let r=0;r<8;r++)for(let c=0;c<8;c++){
  const square="abcdefgh"[c]+(8-r),piece=game.get(square);
  const coordinates=getBoardCoordinateLabels(square,orientation);
  squares.push(<div key={square} className={"square "+((r+c)%2?"dark":"light")} aria-hidden="true">
   {piece&&<ChessPiece type={piece.type} pieceStyle={pieceStyle} className={piece.color==="w"?"white-piece":"black-piece"}/>}
   {coordinates.rank&&<i>{square[1]}</i>}{coordinates.file&&<em>{square[0]}</em>}
  </div>);
 }
 return <div className="board-wrap board-preview"><div className={"board"+(flipped?" flipped":"")}>{squares}</div></div>;
}
function getUserGameOutcome(game,lichessUsername,chessComUsername){
  if(["win","loss","draw"].includes(game?.outcome))return game.outcome;
  const result=String(game?.result||"").trim().toLowerCase();
  if(["½-½","1/2-1/2","draw"].includes(result))return "draw";
  const color=String(game?.userColor||"").toLowerCase();
  if(color==="white"||color==="black"){
    if(result==="1-0")return color==="white"?"win":"loss";
    if(result==="0-1")return color==="black"?"win":"loss";
  }
  const account=String((game?.source==="Chess.com"?chessComUsername:lichessUsername)||"").trim().toLowerCase();
  if(!account)return "unknown";
  const white=String(game?.white||"").trim().toLowerCase(),black=String(game?.black||"").trim().toLowerCase();
  const isWhite=white===account,isBlack=black===account;
  if(result==="1-0"&&(isWhite||isBlack))return isWhite?"win":"loss";
  if(result==="0-1"&&(isWhite||isBlack))return isBlack?"win":"loss";
  return "unknown";
}

function getGameTimeClass(game){const raw=String(game?.timeClass||"").toLowerCase().trim();const aliases={bullet:"bullet",ultrabullet:"bullet",blitz:"blitz",rapid:"rapid",classical:"classical",correspondence:"other",daily:"other",standard:"other"};if(aliases[raw])return aliases[raw];const pgn=String(game?.pgn||"");const header=pgn.match(/\[TimeControl\s+"([^"]+)"/i);const control=String(game?.timeControl||header?.[1]||"").trim();const match=control.match(/^(\d+)(?:\+(\d+))?/);if(match){const base=Number(match[1]),inc=Number(match[2]||0);const estimated=base+40*inc;if(estimated<=180)return"bullet";if(estimated<=600)return"blitz";if(estimated<=1800)return"rapid";return"classical"}return"other"}
function getGameTimeMeta(game){const type=getGameTimeClass(game);const options={bullet:["🔥","Bullet"],blitz:["⚡","Blitz"],rapid:["🚀","Rapid"],classical:["♟️","Classical"],other:["🕰️","Daily / Other"]};const [emoji,label]=options[type]||options.other;return{type,emoji,label,control:game?.timeControl||label};}
function getGameMoveCount(game){if(!game?.pgn)return null;try{const chess=new Chess();chess.loadPgn(game.pgn);return Math.ceil(chess.history().length/2)}catch{return null}}
function lichessWinPercentFromCp(cp){
 const bounded=Math.max(-1000,Math.min(1000,Number(cp)||0));
 return 100/(1+Math.exp(-0.00368208*bounded));
}
function lichessMoveAccuracy(winLoss){
 const loss=Math.max(0,Number(winLoss)||0);
 return Math.max(0,Math.min(100,103.1668100711649*Math.exp(-0.04354415386753951*loss)-3.166924740191411));
}
function getEstimatedGameAccuracy(findings,color){
 const scored=findings.filter(item=>item.winLoss!==null&&item.winLoss!==undefined&&((item.ply%2===1?"white":"black")===color)&&Number.isFinite(item.accuracy));
 if(!scored.length)return null;
 const accuracies=scored.map(item=>Math.max(0,Math.min(100,item.accuracy)));
 const harmonic=accuracies.some(value=>value<=0)?0:accuracies.length/accuracies.reduce((sum,value)=>sum+1/value,0);
 const windowSize=Math.max(2,Math.min(8,Math.round(scored.length/10)));
 const weighted=scored.map((item,index)=>{
  const window=scored.slice(Math.max(0,index-windowSize+1),index+1).map(entry=>Number(entry.winBefore)||0);
  const mean=window.reduce((sum,value)=>sum+value,0)/Math.max(1,window.length);
  const variance=window.reduce((sum,value)=>sum+(value-mean)**2,0)/Math.max(1,window.length);
  return{accuracy:accuracies[index],weight:Math.max(.5,Math.min(12,Math.sqrt(variance)))};
 });
 const volatilityMean=weighted.reduce((sum,item)=>sum+item.accuracy*item.weight,0)/weighted.reduce((sum,item)=>sum+item.weight,0);
 return Math.round(Math.max(0,Math.min(100,(volatilityMean+harmonic)/2)));
}
function reviewCoachText(reviewData,reviewAnalysis,reviewPly){
 if(!reviewData)return "Load a game to begin the review.";
 if(reviewPly===0)return "Starting position: both sides begin with equal material. The first priorities are to contest the centre, develop minor pieces, keep the king safe and coordinate your pieces. As you step through the game, compare each move with those goals.";
 const move=reviewData.history[reviewPly-1],finding=reviewAnalysis?.findings?.[reviewPly-1],current=reviewAnalysis?.evaluations?.[reviewPly];
 const pieceNames={p:"pawn",n:"knight",b:"bishop",r:"rook",q:"queen",k:"king"};
 let text="You played "+move.san+". ";
 if(move.flags?.includes("k")||move.flags?.includes("q"))text+="This is castling: your king moves toward safety while your rook joins the game. ";
 else if(move.promotion)text+="Your pawn promotes to a "+pieceNames[move.promotion]+", gaining a much stronger piece. ";
 else if(move.captured)text+="Your "+pieceNames[move.piece]+" captures the "+pieceNames[move.captured]+" on "+move.to+". Check whether the exchange is favourable and whether the capturing piece can be challenged. ";
 else if(move.san.includes("#"))text+="This delivers checkmate: the opposing king has no legal escape. ";
 else if(move.san.includes("+"))text+="This gives check, so the opponent must answer the attack on their king. ";
 else if(["e4","d4","e5","d5","c4","c5"].includes(move.to))text+="This pawn move contests central space, influencing important squares and opening lines for your pieces. ";
 else if(move.piece==="n"||move.piece==="b")text+="You develop a "+pieceNames[move.piece]+" to "+move.to+". Consider which central squares it controls and whether it is safe from attacks. ";
 else if(move.piece==="r"||move.piece==="q")text+="You reposition your "+pieceNames[move.piece]+" to "+move.to+". Look for open lines, targets and coordination with your other pieces. ";
 else text+="The "+pieceNames[move.piece]+" moves from "+move.from+" to "+move.to+". Ask what the move attacks, what it stops, and whether it leaves anything undefended. ";
 if(!finding){text+="This move has not been evaluated by Stockfish yet. Run the engine review for a concrete judgement and best alternative.";return text}
 if(finding.kind==="Blunder")text+="Stockfish classifies it as a blunder, with an estimated loss of "+Math.round((finding.loss||0)*100)+" centipawns. The position changed significantly; identify the opponent's strongest forcing reply before choosing a move.";
 else if(finding.kind==="Mistake")text+="Stockfish classifies it as a mistake, losing about "+Math.round((finding.loss||0)*100)+" centipawns compared with the best continuation.";
 else if(finding.kind==="Inaccuracy")text+="Stockfish finds a more precise continuation. The move is an inaccuracy, not necessarily a decisive error.";
 else if(finding.kind==="Best move")text+="This matches Stockfish's top choice in the available analysis.";
 else if(finding.kind==="Good move")text+="Stockfish considers this a sound move in the available analysis.";
 else text+="There is no complete engine evaluation for this move, so its quality cannot be confirmed.";
 if(finding.bestMove){try{const g=new Chess(reviewData.positions[reviewPly-1]);const m=g.move({from:finding.bestMove.slice(0,2),to:finding.bestMove.slice(2,4),promotion:finding.bestMove[4]||"q"});if(m)text+=" Best alternative: "+m.san+". Compare its destination square and the threats it creates with your played move."}catch{}}
 if(current?.score!==null&&current?.score!==undefined)text+=" After the move, the engine evaluation is "+(current.score>0?"+":"")+current.score.toFixed(2)+" from White's perspective.";
 return text;
}
function buildMoveSupercoach(reviewData,reviewAnalysis,ply){
 if(!reviewData)return null;
 if(ply===0)return{title:"The starting position",judgement:"Equal starting position",why:"Both sides begin with the same material and a balanced position. The opening is about controlling central squares, developing pieces, and keeping the king safe.",engine:"Run the review to see engine-backed recommendations for the first move.",alternative:"A useful opening checklist: develop knights and bishops, contest the centre, and avoid moving the same piece repeatedly without a reason.",lesson:"Before each move, ask: what does this develop, attack, defend, or prepare?"};
 const move=reviewData.history[ply-1];if(!move)return null;
 const finding=reviewAnalysis?.findings?.[ply-1],before=reviewAnalysis?.evaluations?.[ply-1],after=reviewAnalysis?.evaluations?.[ply];
 const side=ply%2===1?"White":"Black",pieceNames={p:"pawn",n:"knight",b:"bishop",r:"rook",q:"queen",k:"king"};
 let why="";
 if(move.flags?.includes("k")||move.flags?.includes("q"))why="Castling moves your king toward safety and activates a rook. Check whether the destination is safe and whether castling helps connect your rooks.";
 else if(move.promotion)why="Promotion turns your pawn into a "+pieceNames[move.promotion]+". The key question is whether the new piece creates an immediate threat or forces a favourable ending.";
 else if(move.captured)why="Your "+pieceNames[move.piece]+" takes the "+pieceNames[move.captured]+". Evaluate the recapture, any zwischenzug (in-between move), and whether the capturing piece can be trapped.";
 else if(move.san.includes("#"))why="This move checkmates: the opposing king has no legal response that prevents the attack.";
 else if(move.san.includes("+"))why="This move gives check. Checks can gain time, but only help if the resulting position improves your coordination or wins material.";
 else if(move.piece==="p")why="A pawn move changes the pawn structure permanently. It may claim space, open a line, support a piece, or create a weakness on the squares it leaves behind.";
 else if(move.piece==="n"||move.piece==="b")why="You develop a "+pieceNames[move.piece]+" to "+move.to+". Consider the squares it controls, the pieces it attacks, and whether it can be challenged or exchanged.";
 else why="You reposition your "+pieceNames[move.piece]+" to "+move.to+". Rooks and queens are strongest when their lines are open and they coordinate with other pieces.";
 let judgement=finding?.kind||"Not evaluated",engine="",engineName=finding?.source||"The engine"; 
 if(finding?.kind==="Blunder")engine=engineName+" marks this as a blunder. The move gives up approximately "+Math.round((finding.loss||0)*100)+" centipawns compared with the best continuation. Look first for the opponent's forcing checks, captures, and threats.";
 else if(finding?.kind==="Mistake")engine=engineName+" marks this as a mistake, with an estimated loss of "+Math.round((finding.loss||0)*100)+" centipawns. The position remains playable, but a stronger continuation was available.";
 else if(finding?.kind==="Inaccuracy")engine="This is an inaccuracy: "+engineName+" sees a more precise move, although the practical damage is smaller than a mistake or blunder.";
 else if(finding?.kind==="Best move")engine="This move matches "+engineName+"'s top choice in the analysed position.";
 else if(finding?.kind==="Good move")engine="This is a sound move according to "+engineName+" evaluation.";
 else engine="This move has not received a complete engine judgement. Treat the strategic explanation as guidance, not a confirmed engine verdict.";
 let alternative="No best continuation was recorded for this move.";
 if(finding?.bestLine?.length){try{const g=new Chess(reviewData.positions[ply-1]);const san=[];for(const uci of finding.bestLine.slice(0,6)){const m=g.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]||"q"});if(!m)break;san.push(m.san)}if(san.length)alternative="Engine's principal variation: "+san.join(" ")+". This is a sample continuation, not a forced line in every position."}catch{}}
 else if(finding?.bestMove){try{const g=new Chess(reviewData.positions[ply-1]);const m=g.move({from:finding.bestMove.slice(0,2),to:finding.bestMove.slice(2,4),promotion:finding.bestMove[4]||"q"});if(m)alternative="The engine's top alternative was "+m.san+". Compare what this move threatens and what it leaves defended."}catch{}}
 let evalText="Engine evaluation unavailable for this position.";
 if(before?.score!==null&&before?.score!==undefined&&after?.score!==null&&after?.score!==undefined)evalText="Position evaluation: "+(before.score>0?"+":"")+before.score.toFixed(2)+" before the move and "+(after.score>0?"+":"")+after.score.toFixed(2)+" after it (White's perspective). Source: "+(before.source||after.source||"engine")+".";
 const lesson=finding?.kind==="Blunder"||finding?.kind==="Mistake"?"Pause before committing: list your opponent's checks, captures, and threats, then check whether your intended move allows one.":move.captured?"After every capture, calculate the likely recapture and compare the value and safety of the pieces involved.":move.piece==="p"?"Before pushing a pawn, check which squares become weaker and whether the pawn can be defended.":"Ask what changed after the move: which squares, threats, and pieces became more or less important?";
 return{title:side+" played "+move.san,judgement,why,engine,alternative,evalText,lesson};
}
function buildSupercoachReport(reviewData,reviewAnalysis){
 if(!reviewData||!reviewAnalysis)return null;
 const evaluated=reviewAnalysis.findings.filter(x=>x.kind!=="Not evaluated");
 const errors=evaluated.filter(x=>["Blunder","Mistake","Inaccuracy"].includes(x.kind));
 const counts={Blunder:errors.filter(x=>x.kind==="Blunder").length,Mistake:errors.filter(x=>x.kind==="Mistake").length,Inaccuracy:errors.filter(x=>x.kind==="Inaccuracy").length};
 const phaseFor=ply=>{const ratio=ply/Math.max(1,reviewData.history.length);return ratio<.22?"Opening":ratio<.76?"Middlegame":"Endgame"};
 const phaseCounts={Opening:0,Middlegame:0,Endgame:0};
 errors.forEach(x=>phaseCounts[phaseFor(x.ply)]++);
 const focusPhase=Object.entries(phaseCounts).sort((a,b)=>b[1]-a[1])[0];
 const biggest=errors.slice().sort((a,b)=>(b.loss||0)-(a.loss||0))[0]||null;
 let focus="Keep building consistency: review candidate moves before committing and compare your plan with the opponent’s strongest reply.";
 if(counts.Blunder)focus="Before every move, scan forcing replies: checks, captures and direct threats. Your review found "+counts.Blunder+" blunder"+(counts.Blunder===1?"":"s")+".";
 else if(counts.Mistake)focus="Compare candidate moves and ask what your opponent can do next. Your review found "+counts.Mistake+" mistake"+(counts.Mistake===1?"":"s")+".";
 else if(counts.Inaccuracy)focus="Look for more active piece placement and stronger plans when no forcing move is available. Your review found "+counts.Inaccuracy+" inaccuracy/inaccuracies.";
 const phase=focusPhase?.[1]?focusPhase[0]:"No clear phase pattern";
 const keyMoment=biggest?{...biggest,phase:phaseFor(biggest.ply)}:null;
 return {counts,evaluated:reviewAnalysis.evaluated,total:reviewAnalysis.total,phase,keyMoment,focus,coverage:reviewAnalysis.evaluated/Math.max(1,reviewAnalysis.total)};
}

async function runStockfish19Review(reviewData,onProgress=()=>{},maxPositions=121,analysisDepth=16){
 const positions=(reviewData?.positions||[]).slice(0,maxPositions);
 const evaluations=new Array(positions.length).fill(null);
 if(!positions.length)return{evaluations,total:0,limited:false};
 if(typeof Worker==="undefined")throw new Error("This browser does not support the Stockfish worker.");
 const worker=new Worker("/engine/stockfish-19-lite-single.js");
 const waitFor= (predicate,timeout=60000)=>new Promise((resolve,reject)=>{
  const finish=(fn,value)=>{clearTimeout(timer);worker.removeEventListener("message",onMessage);worker.removeEventListener("error",onError);fn(value)};
  const onMessage=event=>{const line=String(event.data||"");if(predicate(line))finish(resolve,line)};
  const onError=()=>finish(reject,new Error("Stockfish could not load its browser engine."));
  const timer=setTimeout(()=>finish(reject,new Error("Stockfish did not respond in time.")),timeout);
  worker.addEventListener("message",onMessage);worker.addEventListener("error",onError);
 });
 const sendAndWait=async(command,predicate,timeout=60000)=>{const response=waitFor(predicate,timeout);worker.postMessage(command);return await response};
 try{
  await sendAndWait("uci",line=>line==="uciok",60000);
  worker.postMessage("setoption name Threads value 1");
  worker.postMessage("setoption name Hash value 48");
  await sendAndWait("isready",line=>line==="readyok",30000);
  for(let index=0;index<positions.length;index++){
   const fen=String(positions[index]||"").trim();
   if(!fen)throw new Error("Game review contains an empty chess position.");
   const evaluation=await new Promise((resolve,reject)=>{
    let latest=null;
    const finish=(fn,value)=>{clearTimeout(timer);worker.removeEventListener("message",onMessage);worker.removeEventListener("error",onError);fn(value)};
    const onMessage=event=>{
     const line=String(event.data||"");
     if(line.startsWith("info ")&&/\\bscore\\s+(?:cp|mate)\\s+-?\\d+/.test(line)){
      const depth=Number(line.match(/\bdepth\s+(\d+)/)?.[1]||0);
      const cp=line.match(/\bscore\s+cp\s+(-?\d+)/);
      const mate=line.match(/\bscore\s+mate\s+(-?\d+)/);
      const sideToWhite=fen.split(/\s+/)[1]==="b"?-1:1;
      const rawScore=cp?Number(cp[1])/100:mate?(Number(mate[1])>0?100:-100):null;
      const score=rawScore===null?null:rawScore*sideToWhite;
      const pvMatch=line.match(/\bpv\s+(.+)$/);
      const pv=pvMatch?pvMatch[1].trim().split(/\s+/).filter(Boolean):[];
      if(score!==null&&(!latest||depth>=latest.depth)){
       latest={score,cp:cp?Number(cp[1])*sideToWhite:null,mate:mate?Number(mate[1])*sideToWhite:null,bestMove:pv[0]||null,pv,depth,source:"Stockfish 19 Lite"};
      }
     }else if(line.startsWith("bestmove ")){
      finish(resolve,latest);
     }
    };
    const onError=()=>finish(reject,new Error("Stockfish stopped while analysing a game position."));
    const timer=setTimeout(()=>finish(reject,new Error("Stockfish timed out while analysing position "+(index+1)+".")),60000);
    worker.addEventListener("message",onMessage);worker.addEventListener("error",onError);
    worker.postMessage("position fen "+fen);
    worker.postMessage("go depth "+Math.max(8,Math.min(22,Number(analysisDepth)||16)));
   });
   evaluations[index]=evaluation;
   onProgress(index+1,positions.length,"Stockfish");
  }
  return{evaluations,total:positions.length,limited:(reviewData?.positions?.length||0)>positions.length};
 }finally{
  worker.terminate();
 }
}

async function fetchLichessCloudEvaluation(fen){
 try{
  const response=await fetch(supabaseFunctionUrl("lichess-cloud-eval","fen="+encodeURIComponent(fen)+"&multiPv=3"),{headers:{Accept:"application/json",...supabaseFunctionHeaders}});
  if(!response.ok)return null;
  const data=await response.json();
  if(!data?.found||!Array.isArray(data.pvs)||!data.pvs.length)return null;
  // Cloud scores are normalised to White's point of view, matching the local Stockfish path.
  const sideToWhite=String(fen).split(/\s+/)[1]==="b"?-1:1;
  const lines=data.pvs.map(line=>{
   const cp=line.cp!==null&&line.cp!==undefined&&Number.isFinite(Number(line.cp))?Number(line.cp):null;
   const mate=line.mate!==null&&line.mate!==undefined&&Number.isFinite(Number(line.mate))?Number(line.mate):null;
   const rawScore=cp!==null?cp/100:mate!==null?(mate>0?10:-10):null;
   const score=rawScore===null?null:rawScore*sideToWhite;
   const moves=String(line.moves||"").trim().split(/\s+/).filter(Boolean);
   return{score,cp:cp===null?null:cp*sideToWhite,mate:mate===null?null:mate*sideToWhite,bestMove:moves[0]||null,pv:moves};
  }).filter(line=>line.score!==null);
  if(!lines.length)return null;
  return{...lines[0],lines,depth:Number(data.depth)||0,knodes:Number(data.knodes)||0,source:"Lichess Cloud"};
 }catch{return null}
}
async function runLichessCloudReview(reviewData,onProgress=()=>{},maxPositions=121){
 const positions=reviewData.positions.slice(0,maxPositions);
 const evaluations=new Array(positions.length).fill(null);
 let cloudEvaluated=0,localEvaluated=0,cloudDone=0,engineError=null;
 const missing=[];
 let nextIndex=0;
 const cloudWorker=async()=>{
  while(true){
   const index=nextIndex++;
   if(index>=positions.length)return;
   const evaluation=await fetchLichessCloudEvaluation(positions[index]);
   if(evaluation){evaluations[index]=evaluation;cloudEvaluated++}
   else missing.push(index);
   cloudDone++;
   onProgress(Math.floor((cloudDone/positions.length)*Math.max(1,Math.floor(positions.length*.4))),positions.length,"Lichess Cloud");
  }
 };
 await Promise.all(Array.from({length:Math.min(4,positions.length)},()=>cloudWorker()));
 if(missing.length){
  try{
   const localData={...reviewData,positions:missing.map(index=>positions[index])};
   const localResult=await runStockfish19Review(localData,(done,total)=>onProgress(Math.floor(positions.length*.4+(done/Math.max(1,total))*positions.length*.6),positions.length,"Stockfish"),missing.length,16);
   localResult.evaluations.forEach((evaluation,index)=>{
    const originalIndex=missing[index];
    if(evaluation){evaluations[originalIndex]={...evaluation,source:"Stockfish 19 Lite"};localEvaluated++}
   });
  }catch(error){
   engineError=error?.message||"Local Stockfish could not complete the remaining positions.";
  }
 }else{
  onProgress(positions.length,positions.length,"Complete");
 }
 return{evaluations,total:positions.length,limited:reviewData.positions.length>positions.length,cloudEvaluated,localEvaluated,engineError};
}

function evaluationWhiteChance(evaluation){
 if(!evaluation||evaluation.score===null||evaluation.score===undefined)return 50;
 if(evaluation.mate!==null&&evaluation.mate!==undefined)return evaluation.mate>0?99:1;
 return Math.max(1,Math.min(99,100/(1+Math.exp(-0.00368208*Number(evaluation.score)*100))));
}
function buildWorldBracket(entries){
 const shuffled=[...entries];
 for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}
 const emptyMatch=()=>({a:null,b:null,winner:null,score:""});
 const rounds=[Array.from({length:4},emptyMatch),Array.from({length:4},emptyMatch),Array.from({length:2},emptyMatch),[emptyMatch()]];
 const ids=shuffled.map(e=>e.user_id);
 let finalRound=3;
 if(ids.length>=5&&ids.length<=7){
  const prelimIndexes=ids.length===5?[0]:ids.length===6?[0,2]:[0,1,2];
  const occupied=new Set();
  prelimIndexes.forEach((matchIndex,k)=>{
   rounds[0][matchIndex].a=ids[k*2];rounds[0][matchIndex].b=ids[k*2+1];
   occupied.add(Math.floor(matchIndex/2)+"-"+(matchIndex%2===0?"a":"b"));
  });
  const semiSlots=[[0,"a"],[0,"b"],[1,"a"],[1,"b"]];
  let byeIndex=ids.length-2*prelimIndexes.length;
  for(let k=0;k<semiSlots.length;k++){
   const [matchIndex,side]=semiSlots[k];
   if(!occupied.has(matchIndex+"-"+side))rounds[1][matchIndex][side]=ids[ids.length-byeIndex--];
  }
  rounds[1]=rounds[1].slice(0,2);rounds[2]=[emptyMatch()];finalRound=2;
 }else if(ids.length===8){
  rounds[0]=[];
  rounds[1].forEach((m,i)=>{m.a=ids[i*2];m.b=ids[i*2+1];});
 }else if(ids.length>=3){
  rounds[0]=[];rounds[1]=[];
  rounds[2][0].a=ids[0];rounds[2][0].b=ids[1];
  if(ids.length===4){rounds[2][1].a=ids[2];rounds[2][1].b=ids[3];}
  else rounds[2][1].a=ids[2];
 }else{
  rounds[0]=[];rounds[1]=[];rounds[2]=[];
  rounds[3][0].a=ids[0]||null;rounds[3][0].b=ids[1]||null;
 }
 const branchEmpty=(roundIndex,matchIndex)=>{
  const match=rounds[roundIndex]?.[matchIndex];
  if(!match)return true;
  if(match.a||match.b||match.winner)return false;
  if(roundIndex<=1)return true;
  return branchEmpty(roundIndex-1,matchIndex*2)&&branchEmpty(roundIndex-1,matchIndex*2+1);
 };
 for(let r=1;r<4;r++)rounds[r].forEach((m,i)=>{
  if(m.winner)return;
  if(m.a&&!m.b&&branchEmpty(r-1,i*2+1))m.winner=m.a;
  else if(m.b&&!m.a&&branchEmpty(r-1,i*2))m.winner=m.b;
  if(m.winner&&r<3){const next=rounds[r+1][Math.floor(i/2)];if(i%2===0)next.a=m.winner;else next.b=m.winner;}
 });
 const roundNames=finalRound===2?["Opening round","Semi-finals","Final",""]:ids.length===8?["Opening round","Quarter-finals","Semi-finals","Final"]:ids.length===4?["Opening round","Opening round","Semi-finals","Final"]:ids.length===3?["Opening round","Opening round","Semi-finals","Final"]:["Opening round","Opening round","Opening round","Final"];
 return{playerIds:ids,rounds,finalRound,roundNames};
}
function WorldChampionship({user}){
 const [event,setEvent]=useState(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[displayName,setDisplayName]=useState(user?.user_metadata?.display_name||user?.user_metadata?.username||user?.email?.split("@")[0]||""),[score,setScore]=useState({}),[message,setMessage]=useState("");
 const userId=user?.id;
 const load=async()=>{if(!userId)return;setLoading(true);const{data,error}=await supabase.from("world_championships").select("*").order("created_at",{ascending:false}).limit(1).maybeSingle();if(error){setMessage(error.message);setEvent(null)}else setEvent(data||null);setLoading(false)};
 useEffect(()=>{load();const channel=supabase.channel("mw-world-championship-updates").on("postgres_changes",{event:"*",schema:"public",table:"world_championships"},()=>load()).subscribe();return()=>{supabase.removeChannel(channel)}},[userId]);
 const entries=event?.entrants||[],bracket=event?.bracket||null,isOrganizer=!!event&&event.created_by===userId,myEntry=entries.find(e=>e.user_id===userId);
 const names=useMemo(()=>Object.fromEntries(entries.map(e=>[e.user_id,e.display_name])),[entries]);
 const act=async(label,fn)=>{setBusy(true);setMessage("");try{const{data,error}=await fn();if(error)throw error;if(data&&typeof data==="object"&&data.id)setEvent(data);await load();setMessage(label)}catch(error){setMessage(error?.message||"The tournament action could not be completed.")}finally{setBusy(false)}};
 const createEvent=()=>act("World Championship created. Registration is open.",()=>supabase.rpc("create_world_championship",{p_title:"World Championship"}));
 const join=()=>act("You're registered for the World Championship.",()=>supabase.rpc("join_world_championship",{p_tournament_id:event.id,p_display_name:displayName.trim()}));
 const leave=()=>act("You've left this tournament.",()=>supabase.rpc("leave_world_championship",{p_tournament_id:event.id}));
 const start=()=>act("The bracket is live. Good luck!",()=>supabase.rpc("start_world_championship",{p_tournament_id:event.id,p_bracket:buildWorldBracket(entries)}));
 const report=(r,i,w)=>act("Match result saved and the bracket advanced.",()=>supabase.rpc("report_world_championship_result",{p_tournament_id:event.id,p_round:r,p_match:i,p_winner:w,p_score:score[r+"-"+i]||""}));
 const rounds=["Preliminary","Quarter-finals","Semi-finals","Final"];
 return <div className="mw-world-page">
  <header className="mw-world-hero"><div className="mw-world-kicker"><Trophy size={14}/> ZEROHEROCHESS · COMPETITIVE PLAY</div><div className="mw-world-hero-row"><div><h1>World Championship</h1><p>Weekly single-elimination tournaments. Up to 8 players. One champion.</p></div><div className="mw-world-trophy"><Trophy size={42}/></div></div><div className="mw-world-facts"><span><b>8</b> player limit</span><span><b>1</b> elimination bracket</span><span><b>0</b> lower brackets</span></div></header>
  {message&&<div className="mw-world-message" role="status">{message}</div>}
  {loading?<section className="card mw-world-empty"><div className="mw-world-loader"/>Loading championship…</section>:
  !event?<section className="card mw-world-empty"><div className="mw-world-empty-icon"><Trophy size={27}/></div><h2>No championship is scheduled</h2><p>Create the next World Championship to open registration. Players in your private ZeroHeroChess workspace can then join.</p><button className="primary" disabled={busy} onClick={createEvent}><Plus size={16}/> Create World Championship</button></section>:
  <><section className="mw-world-eventbar"><div><small>{event.status==="registration"?"REGISTRATION OPEN":event.status==="in_progress"?"TOURNAMENT IN PROGRESS":"COMPLETED"}</small><h2>{event.title||"World Championship"}</h2><p>Created {new Date(event.created_at).toLocaleDateString()} · Organiser: {names[event.created_by]||"Tournament organiser"}</p></div><div className={"mw-world-status "+event.status}>{event.status.replace("_"," ")}</div></section>
   <div className="mw-world-layout"><section className="card mw-world-players"><div className="mw-world-section-head"><div><small>THE LINE-UP</small><h2>Players</h2></div><strong>{entries.length}/8</strong></div><div className="mw-world-capacity"><span style={{width:(entries.length/8*100)+"%"}}/></div>{entries.length?entries.map((e,i)=><div className="mw-world-player" key={e.user_id}><span className="mw-world-seed">{i+1}</span><div><b>{e.display_name}</b><small>{e.user_id===event.created_by?"Organiser":"Seed "+(i+1)}</small></div>{e.user_id===userId&&<em>YOU</em>}</div>):<p className="micro">No players have signed up yet.</p>}
    {event.status==="registration"&&<div className="mw-world-signup">{!myEntry&&entries.length<8&&<><label>Your tournament name<input value={displayName} maxLength={28} onChange={e=>setDisplayName(e.target.value)} placeholder="Chess username"/></label><button className="primary full" disabled={busy||!displayName.trim()} onClick={join}><Check size={15}/> Sign up to play</button></>}{myEntry&&<button className="chip full" disabled={busy} onClick={leave}>Leave tournament</button>}{entries.length>=8&&!myEntry&&<p className="micro">This tournament is full. Registration is closed to new players.</p>}</div>}
    {isOrganizer&&event.status==="registration"&&<div className="mw-world-organizer"><small>ORGANISER CONTROLS</small><button className="primary full" disabled={busy||entries.length<2} onClick={start}>Start tournament <ArrowRight size={15}/></button><p>Start with 2–8 players. The bracket assigns byes where needed.</p></div>}
   </section>
   <section className="card mw-world-bracket"><div className="mw-world-section-head"><div><small>ROAD TO THE TITLE</small><h2>Championship bracket</h2></div><span className="mw-world-format">SINGLE ELIMINATION</span></div>
    {!bracket?<div className="mw-world-bracket-empty"><Trophy size={25}/><b>The bracket hasn't started yet</b><p>Sign-ups are open. The organiser can start once at least two players have joined.</p></div>:
     <div className="mw-world-rounds">{bracket.rounds.map((matches,r)=>matches.some(m=>m.a||m.b||m.winner)&&<div className="mw-world-round" key={r}><h3>{bracket.roundNames?.[r]||rounds[r]}</h3>{matches.map((m,i)=>{if(!m.a&&!m.b&&!m.winner)return null;const a=m.a?names[m.a]||"Player":null,b=m.b?names[m.b]||"Player":null,canReport=isOrganizer&&event.status==="in_progress"&&m.a&&m.b&&!m.winner;return <article className={"mw-world-match "+(m.winner?"decided":"")} key={i}><div className={"mw-world-match-player "+(m.winner===m.a?"winner":"")+(m.a?"":" empty-slot")}><span>{a||"BYE"}</span>{m.winner===m.a&&<Check size={13}/>}</div><div className={"mw-world-match-player "+(m.winner===m.b?"winner":"")+(m.b?"":" empty-slot")}><span>{b||"BYE"}</span>{m.winner===m.b&&<Check size={13}/>}</div>{m.score&&<small className="mw-world-score">{m.score}</small>}{event.status==="in_progress"&&m.a&&m.b&&!m.winner&&(m.a===userId||m.b===userId)&&<a className="mw-world-discord-link" href="https://discord.gg/F2GPzDWGM" target="_blank" rel="noopener noreferrer"><Headphones size={14}/> Join Discord voice chat</a>}{canReport&&<div className="mw-world-result-controls"><input aria-label="Match score" value={score[r+"-"+i]??""} onChange={e=>setScore(old=>({...old,[r+"-"+i]:e.target.value}))} placeholder="Score (optional)"/><div><button disabled={busy} onClick={()=>report(r,i,m.a)}>Winner: {a}</button><button disabled={busy} onClick={()=>report(r,i,m.b)}>Winner: {b}</button></div></div>}</article>})}</div>)}</div>}
    {event.status==="completed"&&bracket?.rounds?.[bracket.finalRound??3]?.[0]?.winner&&<div className="mw-world-champion"><Trophy size={24}/><div><small>WORLD CHAMPION</small><b>{names[bracket.rounds[bracket.finalRound??3][0].winner]||"Champion"}</b></div></div>}
   </section></div>
   {isOrganizer&&event.status==="in_progress"&&<p className="mw-world-organizer-note"><ShieldCheck size={14}/> Organiser controls are available on each undecided match. Save the winner to advance them automatically.</p>}
   {event.status==="completed"&&isOrganizer&&<section className="mw-world-next"><div><small>NEXT EVENT</small><b>Ready for another championship?</b></div><button className="primary" disabled={busy} onClick={createEvent}>Create next World Championship <ArrowRight size={14}/></button></section>}
  </>}
 </div>;
}

function ratingFromPgn(pgn,side){if(!pgn)return null;const key=side==="white"?"WhiteElo":"BlackElo";const header=String(pgn).split(/\r?\n/).find(line=>line.trimStart().startsWith("["+key+" "));const match=header?.match(/"([^"]+)"/);const value=Number(match?.[1]);return Number.isFinite(value)&&value>0?value:null}
function normalizeGameRatings(games){return (Array.isArray(games)?games:[]).map(g=>({...g,whiteRating:Number(g.whiteRating)||ratingFromPgn(g.pgn,"white")||null,blackRating:Number(g.blackRating)||ratingFromPgn(g.pgn,"black")||null}))}
function preferredEnglishVoice(){if(!("speechSynthesis" in window))return null;const voices=window.speechSynthesis.getVoices()||[];const english=voices.filter(v=>/^en(-|_)/i.test(v.lang||""));const preferred=english.find(v=>/natural|neural|google.*english|samantha|aria|jenny|ava|emma/i.test(v.name||""));return preferred||english.find(v=>/microsoft|google/i.test(v.name||""))||english[0]||null}
function App(){
const puzzleLoadSequence=useRef(0),endgameLoadSequence=useRef(0);
const[authSession,setAuthSession]=useState(null),[authReady,setAuthReady]=useState(false),[authorized,setAuthorized]=useState(false),[accountVerified,setAccountVerified]=useState(false),[authEmail,setAuthEmail]=useState(""),[authPassword,setAuthPassword]=useState(""),[authCode,setAuthCode]=useState(""),[authResendWait,setAuthResendWait]=useState(0),[authBusy,setAuthBusy]=useState(false),[authMode,setAuthMode]=useState("signin"),[authMessage,setAuthMessage]=useState(""),[showWhatsNew,setShowWhatsNew]=useState(false),[showAccountModal,setShowAccountModal]=useState(false);
const[cloudReady,setCloudReady]=useState(false),[cloudSyncStatus,setCloudSyncStatus]=useState("Waiting for sign-in");
const[communityNewCount,setCommunityNewCount]=useState(0);
const[homepageImages,setHomepageImages]=useState({}),[homepageImageBusy,setHomepageImageBusy]=useState(""),[homepageImageNotice,setHomepageImageNotice]=useState("");
const[bestPuzzleRating,setBestPuzzleRating]=useState(()=>Number(storageGet("mw-best-puzzle-rating"))||Number(saved.puzzleRating)||1200);
const [profileDisplayName,setProfileDisplayName]=useState(authSession?.user?.user_metadata?.display_name||authSession?.user?.user_metadata?.username||authSession?.user?.email?.split("@")[0]||"");
const [profileHandle,setProfileHandle]=useState("");
const [profileAvatar,setProfileAvatar]=useState(()=>storageGet("mw-profile-avatar")||"♟");
const [profileBio,setProfileBio]=useState(()=>storageGet("mw-profile-bio")||"");
const [favouriteOpening,setFavouriteOpening]=useState(()=>storageGet("mw-profile-favourite-opening")||"");
const [trainingGoal,setTrainingGoal]=useState(()=>storageGet("mw-profile-training-goal")||"Improve my openings");

const [platformRatings,setPlatformRatings]=useState(()=>{try{return JSON.parse(storageGet("mw-platform-ratings")||"{}")}catch{return{}}});
const [profileLoading,setProfileLoading]=useState(false);
const [profileSaving,setProfileSaving]=useState(false);
const [profileNotice,setProfileNotice]=useState("");
const [accountEmail,setAccountEmail]=useState("");
const [accountPassword,setAccountPassword]=useState("");

useEffect(()=>{if(authResendWait<=0)return;const timer=window.setTimeout(()=>setAuthResendWait(value=>Math.max(0,value-1)),1000);return()=>window.clearTimeout(timer)},[authResendWait]);
useEffect(()=>{let active=true;let subscription=null;const hashParams=new URLSearchParams(window.location.hash.replace(/^#/,""));const queryParams=new URLSearchParams(window.location.search);const callbackError=hashParams.get("error_description")||queryParams.get("error_description")||hashParams.get("error")||queryParams.get("error");if(callbackError){const detail=callbackError.replace(/\+/g," ");setAuthMode("confirm");setShowAccountModal(true);setAuthMessage(/expired|invalid|already been used/i.test(detail)?"That email confirmation link has expired or was already opened. Request a fresh code and enter it here.":detail);window.history.replaceState({},document.title,window.location.pathname)}const readyTimer=setTimeout(()=>{if(active)setAuthReady(true)},4000);supabase.auth.getSession().then(({data,error})=>{if(!active)return;clearTimeout(readyTimer);if(error)setAuthMessage(error.message);setAuthSession(data?.session||null);setAuthReady(true)}).catch(error=>{if(!active)return;clearTimeout(readyTimer);setAuthMessage(error?.message||"Could not connect to the sign-in service. Check your connection and try again.");setAuthSession(null);setAuthReady(true)});try{const result=supabase.auth.onAuthStateChange((_event,session)=>{if(!active)return;setAuthSession(session);if(!session)setAuthorized(false);if(session?.user&&!session.user.is_anonymous){setShowAccountModal(false);setAuthPassword("");setAuthCode("");setAuthMessage("Your email is confirmed and your personal chess workspace is loading.")}});subscription=result?.data?.subscription||null}catch(error){clearTimeout(readyTimer);setAuthMessage(error?.message||"Sign-in service could not be initialized.");setAuthReady(true)}return()=>{active=false;clearTimeout(readyTimer);subscription?.unsubscribe?.()}},[]);
useEffect(()=>{let active=true;setAuthorized(false);setAccountVerified(false);if(!authSession?.user)return()=>{active=false};if(authSession.user.is_anonymous){setAuthMessage("");return()=>{active=false}}(async()=>{try{const{data:accountStatus,error:statusError}=await supabase.rpc("social_account_status");if(!active)return;if(statusError)throw statusError;if(accountStatus?.banned||accountStatus?.suspended){setAuthMessage(accountStatus.reason||"Your account has been restricted by the site administrator.");await supabase.auth.signOut();return}setAccountVerified(true);setAuthorized(!!accountStatus?.is_admin);setAuthMessage("")}catch(error){if(active){setAccountVerified(false);setAuthorized(false);setAuthMessage(error?.message||"Could not verify your account. Please retry when your connection is available.")}}})();return()=>{active=false}},[authSession?.user?.id]);
useEffect(()=>{if(!authorized||!authSession?.user?.id)return;let active=true;const checkStatus=async()=>{const{data,error}=await supabase.rpc("social_account_status");if(!active||error)return;if(data?.banned||data?.suspended){setAuthorized(false);setAuthMessage(data.reason||"Your account has been restricted by the site administrator.")}};const channel=supabase.channel("mw-account-moderation-"+authSession.user.id).on("postgres_changes",{event:"*",schema:"public",table:"social_moderation",filter:"user_id=eq."+authSession.user.id},checkStatus).subscribe();return()=>{active=false;supabase.removeChannel(channel)}},[authorized,authSession?.user?.id]);
useEffect(()=>{let active=true;const load=async()=>{const{data,error}=await supabase.from("homepage_section_images").select("section_id,public_url,updated_at");if(active&&!error){const next={};for(const item of data||[])next[item.section_id]=item;setHomepageImages(next)}};load();const channel=supabase.channel("zh-homepage-section-images").on("postgres_changes",{event:"*",schema:"public",table:"homepage_section_images"},load).subscribe();return()=>{active=false;supabase.removeChannel(channel)}},[]);
const uploadHomepageSectionImage=async(sectionId,file,input)=>{if(!file)return;if(!authorized||!authSession?.user?.id){setHomepageImageNotice("Only the administrator can change homepage images.");if(input)input.value="";return}if(!file.type.startsWith("image/")){setHomepageImageNotice("Choose an image file.");if(input)input.value="";return}if(file.size>10*1024*1024){setHomepageImageNotice("Choose an image smaller than 10 MB.");if(input)input.value="";return}setHomepageImageBusy(sectionId);setHomepageImageNotice("");try{const blob=await prepareHomepageImage(file);const path="sections/"+sectionId+".jpg";const{error:uploadError}=await supabase.storage.from("homepage-section-images").upload(path,blob,{upsert:true,contentType:"image/jpeg",cacheControl:"60"});if(uploadError)throw uploadError;const{data:{publicUrl}}=supabase.storage.from("homepage-section-images").getPublicUrl(path);const{error:saveError}=await supabase.from("homepage_section_images").upsert({section_id:sectionId,public_url:publicUrl,updated_by:authSession.user.id,updated_at:new Date().toISOString()},{onConflict:"section_id"});if(saveError)throw saveError;setHomepageImages(old=>({...old,[sectionId]:{section_id:sectionId,public_url:publicUrl,updated_at:new Date().toISOString()}}));setHomepageImageNotice("Homepage image updated. Everyone will see the new image.");}catch(error){setHomepageImageNotice(error?.message||"Could not upload this homepage image.");}finally{setHomepageImageBusy("");if(input)input.value=""}};
useEffect(()=>{if(!authorized)return;const release="mw-release-2026-12-18-opening-library";if(storageGet("mw-whats-new-seen")!==release)setShowWhatsNew(true)},[authorized]);
useEffect(()=>{if(!authorized||!authSession?.user?.id){setCommunityNewCount(0);return}let active=true;const refreshCommunityCount=async()=>{try{const status=await supabase.rpc("social_account_status");if(!active||status.error||!status.data?.is_admin){if(active)setCommunityNewCount(0);return}const result=await supabase.from("community_submissions").select("id",{count:"exact",head:true}).eq("status","new");if(active&&!result.error)setCommunityNewCount(result.count||0)}catch{}};refreshCommunityCount();const channel=supabase.channel("mw-community-admin-badge-"+authSession.user.id).on("postgres_changes",{event:"*",schema:"public",table:"community_submissions"},refreshCommunityCount).subscribe();return()=>{active=false;supabase.removeChannel(channel)}},[authorized,authSession?.user?.id]);

const signIn=async e=>{e.preventDefault();setAuthBusy(true);setAuthMessage("");try{if(authSession?.user?.is_anonymous)await supabase.auth.signOut();const{error}=await supabase.auth.signInWithPassword({email:authEmail.trim(),password:authPassword});if(error)throw error;setShowAccountModal(false);setAuthPassword("");setAuthMessage("Signed in. Your personal chess workspace is loading.")}catch(error){const message=error?.message||"Sign-in failed. Check your email and password, then try again.";if(/email not confirmed|email_not_confirmed/i.test(message)){setAuthMode("confirm");setAuthMessage("Please confirm your email first. Enter the one-time code from your confirmation email below.")}else setAuthMessage(message)}finally{setAuthBusy(false)}};const verifyConfirmation=async e=>{e.preventDefault();const email=authEmail.trim(),token=authCode.replace(/\s/g,"");if(!email){setAuthMessage("Enter the email address used to create your account.");return}if(!/^\d{6}$/.test(token)){setAuthMessage("Enter the 6-digit code from your confirmation email.");return}setAuthBusy(true);setAuthMessage("");try{const{data,error}=await supabase.auth.verifyOtp({email,token,type:"email"});if(error)throw error;if(!data?.session)throw new Error("The code was accepted but no sign-in session was returned. Please log in.");setAuthSession(data.session);setShowAccountModal(false);setAuthPassword("");setAuthCode("");setAuthMessage("Email confirmed. Your personal chess workspace is loading.")}catch(error){setAuthMessage(error?.message||"That code could not be verified. Request a new code and try again.")}finally{setAuthBusy(false)}};const resendConfirmation=async()=>{const email=authEmail.trim();if(!email){setAuthMessage("Enter your email address first.");return}if(authResendWait>0){setAuthMessage("Please wait "+authResendWait+" seconds before requesting another code.");return}setAuthBusy(true);setAuthMessage("");try{const{error}=await supabase.auth.resend({type:"signup",email,options:{emailRedirectTo:"https://zeroherochess.web.app/"}});if(error)throw error;setAuthMode("confirm");setAuthCode("");setAuthResendWait(60);setAuthMessage("A new confirmation request was accepted. Check your inbox and spam folder for a confirmation link or code.")}catch(error){const message=error?.message||"Could not resend the confirmation email.";if(/rate limit|too many requests|over_email_send_rate_limit/i.test(message)){setAuthResendWait(60);setAuthMessage("Email sending is temporarily rate-limited. Wait 60 seconds before trying again.")}else setAuthMessage(message)}finally{setAuthBusy(false)}};const signUp=async e=>{e.preventDefault();if(authPassword.length<8){setAuthMessage("Choose a password with at least 8 characters.");return}setAuthBusy(true);setAuthMessage("");try{if(authSession?.user?.is_anonymous)await supabase.auth.signOut();const{data,error}=await supabase.auth.signUp({email:authEmail.trim(),password:authPassword,options:{emailRedirectTo:"https://zeroherochess.web.app/"}});if(error)throw error;if(data?.session){setShowAccountModal(false);setAuthMessage("Your account is ready. Your chess workspace will now sync to the cloud.")}else{setAuthMode("confirm");setAuthPassword("");setAuthCode("");setAuthResendWait(60);setAuthMessage("Your account has been created. Check your email for a confirmation link or a code. Open the link, or enter the 6-digit code if your email contains one. If nothing arrives, public email delivery still needs SMTP configuration.")}}catch(error){setAuthMessage(error?.message||"Could not create your account. Please try again.")}finally{setAuthBusy(false)}};
const rushDeadlineRef=useRef(0),rushSessionActiveRef=useRef(false),rushSeenPuzzleIdsRef=useRef(new Set()),rushPuzzleQueueRef=useRef([]),rushQueueIndexRef=useRef(-1),rushMistakesRef=useRef(0),rushMistakeProcessingRef=useRef(false);
const signOut=async()=>{if(authSession?.user?.is_anonymous)setPage("home");await supabase.auth.signOut();setAuthorized(false);setAccountVerified(false);setCloudReady(false);setCloudSyncStatus("Waiting for sign-in")};const[puzzleRating,setPuzzleRating]=useState(()=>Number(saved.puzzleRating)||1200),[leaderboard,setLeaderboard]=useState([]),[leaderboardStatus,setLeaderboardStatus]=useState("Loading leaderboard…"),[ratedPuzzle,setRatedPuzzle]=useState(false),[page,setPage]=useState("home"),[mobile,setMobile]=useState(false),[sidebarCollapsed,setSidebarCollapsed]=useState(()=>storageGet("mw-sidebar-collapsed")==="true"),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[puzzleThemeSearch,setPuzzleThemeSearch]=useState(""), [expandedPuzzleSections,setExpandedPuzzleSections]=useState(()=>new Set(["Recommended"])),[repertoire,setRep]=useState(saved.repertoire||[]),[games,setGames]=useState(()=>normalizeGameRatings(saved.games||[])),[siteGames,setSiteGames]=useState([]),[siteGamesBusy,setSiteGamesBusy]=useState(false),[siteGamesError,setSiteGamesError]=useState(""),[gameArchiveTab,setGameArchiveTab]=useState("site"),[solved,setSolved]=useState(saved.solved||0),[username,setUsername]=useState(saved.username||""),[puzzle,setPuzzle]=useState(null),[puzzleFen,setPuzzleFen]=useState(START),[puzzleOrientation,setPuzzleOrientation]=useState("White"),[puzzleIndex,setPuzzleIndex]=useState(0),[puzzleDone,setPuzzleDone]=useState(false),[puzzleMessage,setPuzzleMessage]=useState(""),[puzzleTheme,setPuzzleTheme]=useState("daily"),[puzzleMode,setPuzzleMode]=useState("daily"),[puzzleDifficulty,setPuzzleDifficulty]=useState("normal"),[rushMode,setRushMode]=useState(0),[rushActive,setRushActive]=useState(false),[rushRemaining,setRushRemaining]=useState(0),[rushScore,setRushScore]=useState(0),[rushMistakes,setRushMistakes]=useState(0),[rushCombo,setRushCombo]=useState(0),[rushBestCombo,setRushBestCombo]=useState(0),[rushBest,setRushBest]=useState(()=>Number(storageGet("mw-puzzle-rush-best"))||0),[focusOpeningId,setFocusOpeningId]=useState(saved.focusOpeningId||""),[endgameTheme,setEndgameTheme]=useState("rookEndgame"),[endgamePuzzle,setEndgamePuzzle]=useState(null),[endgameFen,setEndgameFen]=useState(START),[endgameIndex,setEndgameIndex]=useState(0),[endgameDone,setEndgameDone]=useState(false),[endgameMessage,setEndgameMessage]=useState("Choose an endgame theme and load a Lichess exercise."),[endgameBusy,setEndgameBusy]=useState(false),[middlePlanId,setMiddlePlanId]=useState(saved.focusOpeningId?"rep:"+saved.focusOpeningId:"lib:italian"),[middlePlanData,setMiddlePlanData]=useState(null),[middlePlanBusy,setMiddlePlanBusy]=useState(false),[middlePlanAnswer,setMiddlePlanAnswer]=useState(""),[middlePlanFeedback,setMiddlePlanFeedback]=useState(""),[openingStudyId,setOpeningStudyId]=useState(saved.focusOpeningId||""),[openingStudyData,setOpeningStudyData]=useState(null),[openingStudyFen,setOpeningStudyFen]=useState(START),[openingStudyBusy,setOpeningStudyBusy]=useState(false),[dailyTasks,setDailyTasks]=useState(()=>{const d=new Date(),today=[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");try{const v=JSON.parse(storageGet("gm-lines-daily-tasks")||"{}");return v.date===today?v:{date:today,puzzles:0,drills:0}}catch{return{date:today,puzzles:0,drills:0}}}),[activeDays,setActiveDays]=useState(()=>{try{return JSON.parse(storageGet("mw-active-days")||"[]")}catch{return[]}}),[calendarTasks,setCalendarTasks]=useState(()=>{try{return JSON.parse(storageGet("mw-calendar-tasks")||"[]")}catch{return[]}}),[calendarSelectedDate,setCalendarSelectedDate]=useState(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")}),[calendarTaskType,setCalendarTaskType]=useState("puzzles"),[calendarTaskTime,setCalendarTaskTime]=useState("17:00"),[calendarTaskTitle,setCalendarTaskTitle]=useState(""),[calendarTaskNotes,setCalendarTaskNotes]=useState(""),[calendarView,setCalendarView]=useState("week"),[calendarNotification,setCalendarNotification]=useState(()=>storageGet("mw-calendar-notifications")==="true"),[addOpen,setAddOpen]=useState(false),[opening,setOpening]=useState(""),[colour,setColour]=useState("White"),[line,setLine]=useState(""),[fen,setFen]=useState(START),[explorer,setExplorer]=useState(null),[filter,setFilter]=useState("All"),[query,setQuery]=useState(""),[drill,setDrill]=useState(null),[drillFen,setDrillFen]=useState(START),[drillIndex,setDrillIndex]=useState(0),[drillEvaluation,setDrillEvaluation]=useState(null),[drillEvaluationBusy,setDrillEvaluationBusy]=useState(false),[drillMessage,setDrillMessage]=useState(""),[drillHint,setDrillHint]=useState(false),[chessComUsername,setChessComUsername]=useState(saved.chessComUsername||""),[chessComProfile,setChessComProfile]=useState(saved.chessComProfile||null),[selectedGame,setSelectedGame]=useState(null),[reviewPly,setReviewPly]=useState(0),[reviewSelectedMovePly,setReviewSelectedMovePly]=useState(null),[reviewAnalysis,setReviewAnalysis]=useState(null),[reviewBusy,setReviewBusy]=useState(false),[reviewProgress,setReviewProgress]=useState(0),[blunderReport,setBlunderReport]=useState(null),[blunderBusy,setBlunderBusy]=useState(false),[blunderProgress,setBlunderProgress]=useState(0),[blunderExerciseIndex,setBlunderExerciseIndex]=useState(0),[blunderExerciseFen,setBlunderExerciseFen]=useState(START),[blunderFeedback,setBlunderFeedback]=useState(""),[blunderSolved,setBlunderSolved]=useState(false),[timeFilter,setTimeFilter]=useState("All"),[selectedOpening,setSelectedOpening]=useState(null),[selectedRepertoireOpening,setSelectedRepertoireOpening]=useState(null), [selectedPersonalOpening,setSelectedPersonalOpening]=useState(null),[openingDetailReturn,setOpeningDetailReturn]=useState(false),[openingStats,setOpeningStats]=useState(null),[openingStatsBusy,setOpeningStatsBusy]=useState(false),[openingVariations,setOpeningVariations]=useState([]),[openingVariationCards,setOpeningVariationCards]=useState([]),[openingVariationPageBusy,setOpeningVariationPageBusy]=useState(false),[openingVariationPageError,setOpeningVariationPageError]=useState(""),[openingVariationReturnPage,setOpeningVariationReturnPage]=useState("openings"),[selectedOpeningVariation,setSelectedOpeningVariation]=useState(null),[openingVariationLines,setOpeningVariationLines]=useState([]),[openingVariationLinesBusy,setOpeningVariationLinesBusy]=useState(false),[openingVariationLinesError,setOpeningVariationLinesError]=useState(""),[openingVariationLinePage,setOpeningVariationLinePage]=useState(0),[openingLineMode,setOpeningLineMode]=useState("all"),[repertoireLineSelection,setRepertoireLineSelection]=useState([]),[openingEngineResults,setOpeningEngineResults]=useState({}),[openingEngineBusy,setOpeningEngineBusy]=useState(false),[openingEngineProgress,setOpeningEngineProgress]=useState(0),[activeOpeningVariation,setActiveOpeningVariation]=useState(null),[linePlayback,setLinePlayback]=useState(null),[linePlaybackIndex,setLinePlaybackIndex]=useState(0),[linePlaybackPlaying,setLinePlaybackPlaying]=useState(true),[openingCategory,setOpeningCategory]=useState("All"),[openingSearch,setOpeningSearch]=useState(""),[openingSide,setOpeningSide]=useState("All"),[openingStudySide,setOpeningStudySide]=useState("All"),[openingSort,setOpeningSort]=useState("name"),[openingSavedOnly,setOpeningSavedOnly]=useState(false),[visualTheme,setVisualTheme]=useState(()=>{const saved=storageGet("gm-lines-visual-theme");return !saved||saved==="shonen"||saved==="arena"?"eclipse":saved}),[pieceStyle,setPieceStyle]=useState(()=>{const savedStyle=storageGet("gm-lines-piece-style");return PIECE_THEMES.includes(savedStyle)?savedStyle:(savedStyle==="neo"?"merida":"cburnett")}),[moveMethod,setMoveMethod]=useState(()=>storageGet("mw-move-method")||"both"),[coachEnabled,setCoachEnabled]=useState(()=>storageGet("mw-coach-enabled")!=="false"),[coachReminders,setCoachReminders]=useState(()=>storageGet("mw-coach-reminders")!=="false"),[coachVoice,setCoachVoice]=useState(()=>storageGet("mw-coach-voice")==="true"),[coachVoiceBusy,setCoachVoiceBusy]=useState(false),[coachVoiceLoading,setCoachVoiceLoading]=useState(false),[coachVoiceProgress,setCoachVoiceProgress]=useState(0),[coachVoiceStatus,setCoachVoiceStatus]=useState("Voice not loaded"),[coachVoiceType,setCoachVoiceType]=useState("Not loaded"),[coachVoiceName,setCoachVoiceName]=useState(()=>storageGet("mw-coach-voice-name")||"af_heart"),[coachVoiceSpeed,setCoachVoiceSpeed]=useState(()=>storageGet("mw-coach-voice-speed")||"1"),[coachSkills,setCoachSkills]=useState(()=>storageGet("mw-coach-skills")!=="false"),[autoSaveCoachGames,setAutoSaveCoachGames]=useState(()=>storageGet("mw-auto-save-coach-games")!=="false"),[showOpponentTheme,setShowOpponentTheme]=useState(()=>storageGet("mw-show-opponent-theme")!=="false"),[boardSounds,setBoardSounds]=useState(()=>storageGet("mw-board-sounds")!=="false"),[resultAnimations,setResultAnimations]=useState(()=>storageGet("mw-result-animations")!=="false"),[specialThemes,setSpecialThemes]=useState(()=>storageGet("mw-special-themes")!=="false"),[winCelebration,setWinCelebration]=useState(()=>storageGet("mw-win-celebration")||"none"),[pieceAnimationSpeed,setPieceAnimationSpeed]=useState(()=>storageGet("mw-piece-animation-speed")||"medium"),[pieceAnimationStyle,setPieceAnimationStyle]=useState(()=>storageGet("mw-piece-animation-style")||"natural"),[boardPreset,setBoardPreset]=useState(()=>{const savedPreset=storageGet("mw-board-preset");return !savedPreset||savedPreset==="walnut"?"slate":savedPreset}),[customLight,setCustomLight]=useState(storageGet("mw-board-light")||"#eeeed2"),[customDark,setCustomDark]=useState(storageGet("mw-board-dark")||"#769656"),[customFrame,setCustomFrame]=useState(storageGet("mw-board-frame")||"#4d6540"),[customBackground,setCustomBackground]=useState(storageGet("mw-background")||"#edf1f4"),[customBackgroundActive,setCustomBackgroundActive]=useState(storageGet("mw-background-active")==="true"),[customBackgroundImage,setCustomBackgroundImage]=useState(()=>storageGet("mw-background-image")||""),[customBackgroundImageName,setCustomBackgroundImageName]=useState(()=>storageGet("mw-background-image-name")||""),[animationPreviewKey,setAnimationPreviewKey]=useState(0),[animationPreviewFen,setAnimationPreviewFen]=useState(START),[lineCelebration,setLineCelebration]=useState("none"),[drillQueue,setDrillQueue]=useState([]),[drillQueueIndex,setDrillQueueIndex]=useState(0),[drillMissedQueue,setDrillMissedQueue]=useState([]),[drillQueuePhase,setDrillQueuePhase]=useState("main"),[activeRecallSession,setActiveRecallSession]=useState(false),[drillLineHadMistake,setDrillLineHadMistake]=useState(false),[reviewSchedule,setReviewSchedule]=useState(saved.reviewSchedule||{}),[mistakeMemory,setMistakeMemory]=useState(saved.mistakeMemory||{}),[blindfoldMode,setBlindfoldMode]=useState(false),[gameReviewDays,setGameReviewDays]=useState(saved.gameReviewDays||{}),[coachLearning,setCoachLearning]=useState(saved.coachLearning||{events:[]});
const[coachCustomAvatar,setCoachCustomAvatar]=useState(()=>storageGet("mw-coach-custom-avatar")||"");
const[practiceLineReviews,setPracticeLineReviews]=useState(()=>{try{return JSON.parse(storageGet("mw-practice-lines-reviews")||"{}")}catch{return{}}});
const[preferredMoves,setPreferredMoves]=useState(()=>{try{return JSON.parse(storageGet("mw-preferred-opening-moves")||"{}")}catch{return{}}});
const[movePicker,setMovePicker]=useState(null);
const[preferredMoveBusy,setPreferredMoveBusy]=useState(false);
const[coachPrompt,setCoachPrompt]=useState(""),[coachReply,setCoachReply]=useState("I’m Coach Zero. Ask me about opening plans, tactics, endgames or your training. I’ll explain the idea in plain language."),[coachAvatarChoice,setCoachAvatarChoice]=useState(()=>storageGet("mw-coach-avatar")||"zero"),[coachFloatingOpen,setCoachFloatingOpen]=useState(()=>storageGet("mw-coach-floating-open")!=="false"),[coachAutoSpeak,setCoachAutoSpeak]=useState(()=>storageGet("mw-coach-auto-speak")!=="false");
const[coachGuideTarget,setCoachGuideTarget]=useState("");
const[homeWidgets,setHomeWidgets]=useState(()=>{try{return{online:true,today:true,twitch:true,activity:true,puzzles:true,training:true,games:true,...JSON.parse(storageGet("mw-home-widgets")||"{}")}}catch{return{online:true,today:true,twitch:true,activity:true,puzzles:true,training:true,games:true}}});
const[workspaceNavHidden,setWorkspaceNavHidden]=useState(()=>{try{return JSON.parse(storageGet("mw-workspace-nav-hidden")||"[]")}catch{return[]}});
const[workspaceNavOrder,setWorkspaceNavOrder]=useState(()=>{try{return JSON.parse(storageGet("mw-workspace-nav-order")||"[]")}catch{return[]}});
const[trainingIntensity,setTrainingIntensity]=useState(()=>storageGet("mw-training-intensity")||"balanced");
const[trainingMinutes,setTrainingMinutes]=useState(()=>storageGet("mw-training-minutes")||"20");
const[trainingFocus,setTrainingFocus]=useState(()=>storageGet("mw-training-focus")||"balanced");
const[gameInterface,setGameInterface]=useState(()=>{try{return{layout:"classic",showMoves:true,showVoice:true,...JSON.parse(storageGet("mw-game-interface")||"{}")}}catch{return{layout:"classic",showMoves:true,showVoice:true}}});
const[accessibility,setAccessibility]=useState(()=>{try{return{textScale:"normal",highContrast:false,reduceMotion:false,...JSON.parse(storageGet("mw-accessibility")||"{}")}}catch{return{textScale:"normal",highContrast:false,reduceMotion:false}}});
const[showTourWelcome,setShowTourWelcome]=useState(()=>storageGet("mw-workspace-tour-welcome-seen")!=="true"),[workspaceTourStep,setWorkspaceTourStep]=useState(-1);
const coachIsAllowed=page!=="online-play"&&page!=="ranked";
useEffect(()=>{
 if(page!=="opening-drill"||!drill){setDrillEvaluation(null);setDrillEvaluationBusy(false);return}
 let cancelled=false;
 setDrillEvaluation(null);
 setDrillEvaluationBusy(true);
 const analyse=async()=>{
  let evaluation=await fetchLichessCloudEvaluation(drillFen);
  if(!evaluation){
   try{
    const local=await runStockfish19Review({positions:[drillFen]},()=>{},1,14);
    evaluation=local.evaluations?.[0]?{...local.evaluations[0],source:"Stockfish 19 Lite"}:null;
   }catch(error){if(!cancelled)console.warn("Live Variation Trainer evaluation unavailable:",error)}
  }
  if(!cancelled){setDrillEvaluation(evaluation);setDrillEvaluationBusy(false)}
 };
 analyse().catch(error=>{if(!cancelled){console.warn("Live Variation Trainer evaluation failed:",error);setDrillEvaluation(null);setDrillEvaluationBusy(false)}});
 return()=>{cancelled=true};
},[drillFen,page,drill?.repertoireId]);

useEffect(()=>{if(!coachIsAllowed){setCoachFloatingOpen(false);setWorkspaceTourStep(-1)}},[coachIsAllowed]);
const answerCoach=(question)=>{const q=String(question||"").toLowerCase();if(/middlegame|plan|idea|position|strategy|positional/.test(q))return "Start by asking three questions: what is your opponent threatening, which of your pieces is least active, and what pawn break could improve your position? Improve your worst-placed piece before launching an attack. If you share a position, I can make the explanation specific to that board.";if(/opening|repertoire|variation|petrov|sicilian|italian|french|caro/.test(q))return "In the opening, develop your minor pieces, fight for the centre and make your king safe. Learn the purpose behind each move, not just the move order. After the opening, identify the pawn break that fits the structure. Choose an opening line in your library for a position-specific explanation.";if(/tactic|calculate|combination|blunder|mistake|missed/.test(q))return "Before every move, use a quick scan: checks, captures and threats for both sides. Calculate forcing replies first, then check whether your intended move leaves a piece undefended. Don’t stop at your first candidate—compare at least one alternative.";if(/endgame|king|pawn|rook/.test(q))return "In many endgames, king activity matters enormously. Bring your king toward the centre, create a passed pawn when it is safe, and keep your pieces active. Before trading, check whether the resulting pawn ending is actually favourable.";if(/improv|train|practice|weak|focus/.test(q))return "A balanced session works well: solve a few puzzles slowly, practise one opening variation, study one middlegame plan, then review a moment from a recent game. Spend more time understanding mistakes than counting how many exercises you finish.";return "Good question. A useful chess explanation should cover the goal of the move, the threat it creates, what it leaves behind, and the opponent’s strongest reply. Tell me the opening or share a position and I’ll narrow the explanation down."};
const workspaceTourSteps=[{id:"online-play",title:"Play live chess",description:"Find an opponent, choose a time control and play live games."},{id:"openings",title:"Explore the opening library",description:"Browse openings, compare variations and add lines to your repertoire."},{id:"repertoire",title:"Build your repertoire",description:"Keep your White and Black openings organised and practise the lines you want to remember."},{id:"puzzles",title:"Train your tactics",description:"Solve puzzles and sharpen your calculation with themed practice."},{id:"middlegame",title:"Understand middlegame plans",description:"Study plans, pawn breaks and ideas that help you make better decisions."},{id:"endgames",title:"Master endgames",description:"Practise key endgame positions and learn the ideas behind them."},{id:"games",title:"Review your games",description:"Import your games and look for moments where you can improve."},{id:"coach-hub",title:"Meet Coach Zero",description:"Ask for guidance and get pointed toward the right Workspace section."},{id:"friends",title:"Connect and compete",description:"Find friends, take part in social features and join community events."}];
const tourPageForStep=(step)=>({"online-play":"online-play","openings":"openings","repertoire":"repertoire","puzzles":"puzzles","middlegame":"middlegame","endgames":"endgames","games":"games","coach-hub":"coach-hub","friends":"friends"}[step]||"home");
const beginWorkspaceTour=()=>{storageSet("mw-workspace-tour-welcome-seen","true");setShowTourWelcome(false);setWorkspaceTourStep(0);setCoachGuideTarget("");setPage(tourPageForStep(workspaceTourSteps[0].id));setMobile(false)};
const finishWorkspaceTour=()=>{setWorkspaceTourStep(-1);setCoachGuideTarget("");storageSet("mw-workspace-tour-welcome-seen","true")};
const moveWorkspaceTour=(next)=>{const index=Math.max(0,Math.min(workspaceTourSteps.length-1,next));setWorkspaceTourStep(index);setCoachGuideTarget("");setPage(tourPageForStep(workspaceTourSteps[index].id));setMobile(false)};
const coachWorkspaceGuide=(question)=>{const q=String(question||"").toLowerCase();if(/middlegame|middle game|plan|positional/.test(q))return ["middlegame","Middlegame plans"];if(/endgame|rook ending|pawn ending/.test(q))return ["endgames","Endgame study"];if(/tactic|puzzle|calculate|combination|blunder|missed/.test(q))return ["puzzles","Puzzle trainer"];if(/opening|repertoire|variation|petrov|sicilian|italian|french|caro/.test(q))return ["openings","Opening library"];if(/game review|my game|recent game|blunder replay/.test(q))return ["games","My games"];if(/training calendar|daily plan|routine|schedule/.test(q))return ["training-calendar","Training calendar"];return null};
const askCoach=async(question=coachPrompt)=>{const q=String(question||"").trim();if(!q)return;setCoachPrompt("");setCoachReply("I’m checking the opening position against the ZeroHero opening database…");let reply="";try{const againstMatch=/\\b(?:against|versus|vs\\.?|counter|best reply to|good against)\\b/i.test(q);const matches=againstMatch?OPENING_LIBRARY.filter(item=>q.toLowerCase().includes(item.name.toLowerCase())||q.toLowerCase().includes(item.id.replace(/-/g," "))):[];const opening=matches.sort((a,b)=>b.name.length-a.name.length)[0];if(againstMatch&&!opening){reply="I can’t safely identify the opening from that question. Please use its full name from the Opening Library so I don’t analyse the wrong position or invent statistics.";}else if(opening){const board=new Chess();const loaded=board.loadPgn(opening.moves);if(loaded===false)throw new Error("The saved opening line could not be parsed.");const side=board.turn();const params=new URLSearchParams({fen:board.fen(),moves:"12",topGames:"0"});const response=await fetch("https://explorer.lichess.ovh/masters?"+params);if(!response.ok)throw new Error("The ZeroHero opening database is unavailable right now.");const data=await response.json();const rows=(data.moves||[]).map(move=>{const white=Number(move.white)||0,draws=Number(move.draws)||0,black=Number(move.black)||0,total=white+draws+black;const wins=side==="w"?white:black;const losses=side==="w"?black:white;return{san:move.san,total,wins,draws,losses,winRate:total?wins/total*100:0,score:total?(wins+draws/2)/total*100:0}}).filter(move=>move.total>=100).sort((a,b)=>b.score-a.score||b.total-a.total).slice(0,5);if(!rows.length){reply="I found "+opening.name+", but the exact position in the ZeroHero opening database has fewer than 100 games for each candidate move. I won’t present a percentage from such a small sample. This is a master-game database, so it may not reflect online or club-level play.";}else{const sideName=side==="w"?"White":"Black";reply="Position-based results against "+opening.name+" — "+sideName+" to move. These are candidate next moves from the exact position in the saved repertoire line, not a proven ranking of complete opening systems.\n\n"+rows.map((row,index)=>{const confidence=row.total>=1000?"larger sample":row.total>=300?"medium sample":"limited sample";return(index+1)+". "+row.san+" — "+row.winRate.toFixed(1)+"% wins · "+row.score.toFixed(1)+"% score · "+row.total.toLocaleString()+" games (W "+row.wins+", D "+row.draws+", L "+row.losses+") · "+confidence}).join("\n")+"\n\nSource: master-game opening database, queried for the exact FEN shown by the saved line. Win rate means wins divided by all games; score rate counts each draw as half a point. These are historical master-game outcomes, not engine evaluations or a prediction of your personal results. A high percentage alone does not prove a move is objectively best; use Stockfish analysis to assess the position.";}}}catch(error){reply="I couldn’t verify opening statistics right now: "+(error?.message||"database request failed")+". I can explain general plans, but I won’t invent a win rate or pretend an unverified line is engine-approved.";}if(!reply)reply=answerCoach(q);const guide=coachWorkspaceGuide(q);const guidedReply=guide?reply+"\n\nHead to "+guide[1]+" in the Workspace — I’ve highlighted that section for you.":reply;setCoachGuideTarget(guide?.[0]||"");setCoachReply(guidedReply);if(coachVoice&&coachAutoSpeak)speakCoachText(guidedReply);};
useEffect(()=>{let active=true;let objectUrl="";(async()=>{try{let savedImage=await readBackgroundBlob();if(!savedImage){const legacy=storageGet("mw-background-image");if(legacy){const response=await fetch(legacy);const blob=await response.blob();const name=storageGet("mw-background-image-name")||"Custom background";await saveBackgroundBlob(blob,name);storageSet("mw-background-image","");savedImage={blob,name}}}if(active&&savedImage?.blob){objectUrl=URL.createObjectURL(savedImage.blob);setCustomBackgroundImage(objectUrl);setCustomBackgroundImageName(savedImage.name||storageGet("mw-background-image-name")||"Custom background");setCustomBackgroundActive(storageGet("mw-background-active")==="true")}}catch(error){console.warn("Could not restore custom background:",error)}})();return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl)}},[]);
useEffect(()=>{let active=true;let objectUrl="";const userId=authSession?.user?.id;if(!authorized||!userId)return()=>{active=false};(async()=>{try{const{data:remoteBlob,error}=await supabase.storage.from(BACKGROUND_BUCKET).download(backgroundObjectPath(userId));if(error){if(error.message&&!/not found|object not found|404/i.test(error.message))throw error;const local=await readBackgroundBlob();if(local?.blob){await uploadBackgroundToCloud(userId,local.blob);if(active)flash("Your custom background is now backed up to your account.")}return}if(!remoteBlob)return;const name=storageGet("mw-background-image-name")||"Custom background";await saveBackgroundBlob(remoteBlob,name);if(!active)return;objectUrl=URL.createObjectURL(remoteBlob);setCustomBackgroundImage(previous=>{if(previous&&previous.startsWith("blob:"))URL.revokeObjectURL(previous);return objectUrl});setCustomBackgroundImageName(name);setCustomBackgroundActive(true);storageSet("mw-background-active","true");flash("Your account background has synced to this device.")}catch(error){console.error("Background cloud sync failed:",error);if(active)flash("Background sync failed: "+(error?.message||"Please try again."))}})();return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl)}},[authorized,authSession?.user?.id]);
useEffect(()=>{const timer=window.setTimeout(()=>{try{storageSet(KEY,JSON.stringify(makeCloudWorkspace()))}catch(error){console.error("Local workspace save failed:",error)}},250);return()=>window.clearTimeout(timer)},[repertoire,games,solved,preferredMoves,username,chessComUsername,chessComProfile,focusOpeningId,reviewSchedule,mistakeMemory,dailyTasks,activeDays,gameReviewDays,coachLearning,calendarTasks,calendarNotification,practiceLineReviews,puzzleRating,bestPuzzleRating,rushBest,profileAvatar,profileBio,favouriteOpening,trainingGoal,platformRatings,visualTheme,pieceStyle,moveMethod,coachEnabled,coachReminders,coachVoice,coachVoiceName,coachVoiceSpeed,coachSkills,autoSaveCoachGames,coachAvatarChoice,coachAutoSpeak,showOpponentTheme,boardSounds,resultAnimations,specialThemes,winCelebration,pieceAnimationSpeed,pieceAnimationStyle,boardPreset,customLight,customDark,customFrame,customBackground,customBackgroundActive,homeWidgets,workspaceNavHidden,workspaceNavOrder,sidebarCollapsed,trainingIntensity,trainingMinutes,trainingFocus,gameInterface,accessibility]);
useEffect(()=>{if(page!=="games"||!authSession?.user?.id)return;let active=true;setSiteGamesBusy(true);setSiteGamesError("");(async()=>{try{const uid=authSession.user.id;const {data:rooms,error}=await supabase.from("challenge_rooms").select("id,white_player_id,black_player_id,mode,status,fen,moves,result,initial_ms,white_time_ms,increment_ms,created_at,updated_at").or("white_player_id.eq."+uid+",black_player_id.eq."+uid).eq("status","finished").order("updated_at",{ascending:false}).limit(200);if(error)throw error;const rows=rooms||[];const opponentIds=[...new Set(rows.map(r=>r.white_player_id===uid?r.black_player_id:r.white_player_id).filter(Boolean))];let profileMap={};if(opponentIds.length){const {data:profiles}=await supabase.from("social_profiles").select("user_id,handle,display_name").in("user_id",opponentIds);for(const p of profiles||[])profileMap[p.user_id]=p}const ids=rows.map(r=>r.id);let ratedIds=new Set();if(ids.length){const {data:ratings}=await supabase.from("online_rating_history").select("game_id").eq("user_id",uid).in("game_id",ids);for(const r of ratings||[])ratedIds.add(r.game_id)}const mapped=rows.map(r=>{const isWhite=r.white_player_id===uid;const opponentId=isWhite?r.black_player_id:r.white_player_id;const opponent=profileMap[opponentId];const white=isWhite?(profileDisplayName||profileHandle||"You"):(opponent?.display_name||opponent?.handle||"Opponent");const black=isWhite?(opponent?.display_name||opponent?.handle||"Opponent"):(profileDisplayName||profileHandle||"You");const result=r.result||"—";const outcome=result==="1/2-1/2"?"draw":result==="1-0"?(isWhite?"win":"loss"):result==="0-1"?(isWhite?"loss":"win"):"unknown";const game=new Chess();for(const move of Array.isArray(r.moves)?r.moves:[]){try{if(move?.san)game.move(move.san);else if(move?.from&&move?.to)game.move({from:move.from,to:move.to,promotion:move.promotion||"q"})}catch{}}game.setHeader("Event",ratedIds.has(r.id)?"ZeroHeroChess Competitive":"ZeroHeroChess Casual","Site","ZeroHeroChess","White",white,"Black",black,"Result",result,"TimeControl",String(Math.floor(Number(r.initial_ms||r.white_time_ms||300000)/1000))+"+"+String(Math.floor(Number(r.increment_ms||0)/1000)));const dateValue=r.updated_at||r.created_at;return{id:"zerohero-"+r.id,roomId:r.id,white,black,whiteRating:null,blackRating:null,result,outcome,userColor:isWhite?"white":"black",opening:"Unclassified",eco:"—",date:dateValue?new Date(dateValue).toLocaleDateString():"—",pgn:game.pgn(),source:"ZeroHeroChess",gameType:ratedIds.has(r.id)?"Competitive":"Casual",timeClass:r.mode||"other",timeControl:Math.floor(Number(r.initial_ms||r.white_time_ms||300000)/60000)+"+"+Math.floor(Number(r.increment_ms||0)/1000),timestamp:dateValue?Math.floor(new Date(dateValue).getTime()/1000):0}});if(active)setSiteGames(mapped)}catch(e){if(active)setSiteGamesError(e.message||"Your ZeroHeroChess games could not be loaded.")}finally{if(active)setSiteGamesBusy(false)}})();return()=>{active=false}},[page,authSession?.user?.id,profileDisplayName,profileHandle]);
useEffect(()=>{if(page==="middlegame"&&!middlePlanData&&!middlePlanBusy&&middlePlanId)loadMiddlePlan(middlePlanId)},[page]);

const [personalRepertoirePrefs,setPersonalRepertoirePrefs]=useState(()=>{try{return JSON.parse(storageGet("mw-personal-repertoire-preferences")||"{}")}catch{return{}}});
const makeCloudWorkspace=()=>({personalRepertoirePrefs,repertoire,games,solved,preferredMoves,profileDisplayName,profileHandle,username,chessComUsername,chessComProfile,focusOpeningId,reviewSchedule,mistakeMemory,dailyTasks,activeDays,gameReviewDays,coachLearning,calendarTasks,calendarNotification,practiceLineReviews,puzzleRating,bestPuzzleRating,rushBest,profileAvatar,profileBio,favouriteOpening,trainingGoal,platformRatings,visualTheme,pieceStyle,moveMethod,coachEnabled,coachReminders,coachVoice,coachVoiceName,coachVoiceSpeed,coachSkills,autoSaveCoachGames,coachAvatarChoice,coachAutoSpeak,showOpponentTheme,boardSounds,resultAnimations,specialThemes,winCelebration,pieceAnimationSpeed,pieceAnimationStyle,boardPreset,customLight,customDark,customFrame,customBackground,customBackgroundActive,homeWidgets,workspaceNavHidden,workspaceNavOrder,sidebarCollapsed,trainingIntensity,trainingMinutes,trainingFocus,gameInterface,accessibility});
useEffect(()=>{const timer=window.setTimeout(()=>{try{storageSet(KEY,JSON.stringify(makeCloudWorkspace()))}catch(error){console.error("Local workspace save failed:",error)}},250);return()=>window.clearTimeout(timer)},[personalRepertoirePrefs]);
useEffect(()=>{
 let active=true;
 if(!accountVerified||!authSession?.user?.id){setCloudReady(false);setCloudSyncStatus("Sign in to back up your workspace");return()=>{active=false}};
 setCloudReady(false);setCloudSyncStatus("Loading your cloud workspace…");
 (async()=>{
  const{data,error}=await supabase.from("user_workspaces").select("workspace").eq("user_id",authSession.user.id).maybeSingle();
  if(error)throw error;
  const cloud=data?.workspace;
  if(cloud&&Object.keys(cloud).length){
   setRep(Array.isArray(cloud.repertoire)?cloud.repertoire:[]);
   if(cloud.personalRepertoirePrefs&&typeof cloud.personalRepertoirePrefs==="object")setPersonalRepertoirePrefs(cloud.personalRepertoirePrefs);
   setGames(normalizeGameRatings(cloud.games));
   setSolved(Number(cloud.solved)||0);
   setPuzzleRating(Number(cloud.puzzleRating)||1200);
   setBestPuzzleRating(Number(cloud.bestPuzzleRating)||Number(cloud.puzzleRating)||1200);
   if(Number.isFinite(Number(cloud.rushBest)))setRushBest(Number(cloud.rushBest));
   if(cloud.profileDisplayName)setProfileDisplayName(cloud.profileDisplayName);if(cloud.profileHandle)setProfileHandle(cloud.profileHandle);if(cloud.profileAvatar)setProfileAvatar(cloud.profileAvatar);
   if(cloud.platformRatings)setPlatformRatings(cloud.platformRatings);
   if(typeof cloud.profileBio==="string")setProfileBio(cloud.profileBio);
   if(typeof cloud.favouriteOpening==="string")setFavouriteOpening(cloud.favouriteOpening);
   if(typeof cloud.trainingGoal==="string")setTrainingGoal(cloud.trainingGoal);
   setUsername(cloud.username||"");
   setChessComUsername(cloud.chessComUsername||"");
   setChessComProfile(cloud.chessComProfile||null);
   setFocusOpeningId(cloud.focusOpeningId||"");
   setReviewSchedule(cloud.reviewSchedule||{});
    setMistakeMemory(cloud.mistakeMemory||{});
   setGameReviewDays(cloud.gameReviewDays||{});
   setCoachLearning(cloud.coachLearning||{events:[]});
   if(cloud.practiceLineReviews&&typeof cloud.practiceLineReviews==="object")setPracticeLineReviews(cloud.practiceLineReviews);if(cloud.preferredMoves&&typeof cloud.preferredMoves==="object")setPreferredMoves(cloud.preferredMoves);if(cloud.dailyTasks)setDailyTasks(cloud.dailyTasks);if(Array.isArray(cloud.activeDays))setActiveDays(cloud.activeDays);if(Array.isArray(cloud.calendarTasks))setCalendarTasks(cloud.calendarTasks);if(typeof cloud.calendarNotification==="boolean")setCalendarNotification(cloud.calendarNotification);
   if(cloud.visualTheme)setVisualTheme(cloud.visualTheme);
   if(cloud.pieceStyle)setPieceStyle(PIECE_THEMES.includes(cloud.pieceStyle)?cloud.pieceStyle:(cloud.pieceStyle==="neo"?"merida":"cburnett"));
   if(cloud.boardPreset)setBoardPreset(cloud.boardPreset);
   if(cloud.customLight)setCustomLight(cloud.customLight);
   if(cloud.customDark)setCustomDark(cloud.customDark);
   if(cloud.customFrame)setCustomFrame(cloud.customFrame);
   if(cloud.customBackground)setCustomBackground(cloud.customBackground);
   if(typeof cloud.customBackgroundActive==="boolean")setCustomBackgroundActive(cloud.customBackgroundActive);
    if(cloud.homeWidgets&&typeof cloud.homeWidgets==="object")setHomeWidgets(old=>({...old,...cloud.homeWidgets}));
    if(Array.isArray(cloud.workspaceNavHidden))setWorkspaceNavHidden(cloud.workspaceNavHidden);
    if(Array.isArray(cloud.workspaceNavOrder))setWorkspaceNavOrder(cloud.workspaceNavOrder);
    if(cloud.trainingIntensity)setTrainingIntensity(cloud.trainingIntensity);
    if(cloud.trainingMinutes)setTrainingMinutes(String(cloud.trainingMinutes));
    if(cloud.trainingFocus)setTrainingFocus(cloud.trainingFocus);
    if(cloud.gameInterface&&typeof cloud.gameInterface==="object")setGameInterface(old=>({...old,...cloud.gameInterface}));
    if(cloud.accessibility&&typeof cloud.accessibility==="object")setAccessibility(old=>({...old,...cloud.accessibility}));
   if(cloud.moveMethod)setMoveMethod(cloud.moveMethod);
   for(const [key,setter] of [["coachEnabled",setCoachEnabled],["coachReminders",setCoachReminders],["coachVoice",setCoachVoice],["coachSkills",setCoachSkills],["autoSaveCoachGames",setAutoSaveCoachGames],["coachAutoSpeak",setCoachAutoSpeak],["showOpponentTheme",setShowOpponentTheme],["boardSounds",setBoardSounds],["resultAnimations",setResultAnimations],["specialThemes",setSpecialThemes],["sidebarCollapsed",setSidebarCollapsed]])if(typeof cloud[key]==="boolean")setter(cloud[key]);
   if(cloud.coachVoiceName)setCoachVoiceName(cloud.coachVoiceName);if(cloud.coachVoiceSpeed)setCoachVoiceSpeed(String(cloud.coachVoiceSpeed));if(cloud.coachAvatarChoice)setCoachAvatarChoice(cloud.coachAvatarChoice);
   if(cloud.winCelebration)setWinCelebration(cloud.winCelebration);if(cloud.pieceAnimationSpeed)setPieceAnimationSpeed(cloud.pieceAnimationSpeed);if(cloud.pieceAnimationStyle)setPieceAnimationStyle(cloud.pieceAnimationStyle);
  }else{
   const{error:saveError}=await supabase.from("user_workspaces").upsert({user_id:authSession.user.id,workspace:makeCloudWorkspace(),updated_at:new Date().toISOString()},{onConflict:"user_id"});
   if(saveError)throw saveError;
  }
  if(active){setCloudReady(true);setCloudSyncStatus("Synced to cloud");}
 })().catch(error=>{if(active){setCloudSyncStatus("Cloud sync unavailable");console.error("ZeroHeroChess cloud load failed:",error);}});
 return()=>{active=false};
},[accountVerified,authSession?.user?.id]);
useEffect(()=>{
 if(!cloudReady||!accountVerified||!authSession?.user?.id)return;
 setCloudSyncStatus("Saving…");
 const timer=setTimeout(async()=>{
  const{error}=await supabase.from("user_workspaces").upsert({user_id:authSession.user.id,workspace:makeCloudWorkspace(),updated_at:new Date().toISOString()},{onConflict:"user_id"});
  if(error){setCloudSyncStatus("Cloud sync unavailable");console.error("ZeroHeroChess cloud save failed:",error);}
  else setCloudSyncStatus("Synced to cloud");
 },300);
 return()=>clearTimeout(timer);
},[cloudReady,accountVerified,authSession?.user?.id,personalRepertoirePrefs,repertoire,games,solved,profileDisplayName,profileHandle,puzzleRating,bestPuzzleRating,rushBest,profileAvatar,profileBio,favouriteOpening,trainingGoal,platformRatings,username,chessComUsername,chessComProfile,focusOpeningId,reviewSchedule,mistakeMemory,dailyTasks,activeDays,gameReviewDays,coachLearning,calendarTasks,calendarNotification,practiceLineReviews,preferredMoves,visualTheme,pieceStyle,moveMethod,coachEnabled,coachReminders,coachVoice,coachVoiceName,coachVoiceSpeed,coachSkills,autoSaveCoachGames,coachAvatarChoice,coachAutoSpeak,showOpponentTheme,boardSounds,resultAnimations,specialThemes,winCelebration,pieceAnimationSpeed,pieceAnimationStyle,boardPreset,customLight,customDark,customFrame,customBackground,customBackgroundActive,homeWidgets,workspaceNavHidden,workspaceNavOrder,sidebarCollapsed,trainingIntensity,trainingMinutes,trainingFocus,gameInterface,accessibility]);

useEffect(()=>storageSet("mw-personal-repertoire-preferences",JSON.stringify(personalRepertoirePrefs)),[personalRepertoirePrefs]);
useEffect(()=>storageSet("gm-lines-daily-tasks",JSON.stringify(dailyTasks)),[dailyTasks]);
useEffect(()=>storageSet("mw-active-days",JSON.stringify(activeDays)),[activeDays]);
useEffect(()=>storageSet("mw-calendar-tasks",JSON.stringify(calendarTasks)),[calendarTasks]);
useEffect(()=>{if(!calendarNotification||typeof Notification==="undefined"||Notification.permission!=="granted")return;const check=()=>{const now=new Date();calendarTasks.filter(t=>!t.completed&&!t.notified).forEach(t=>{const at=new Date(t.date+"T"+(t.time||"09:00")+":00");if(at<=now&&now-at<24*60*60*1000){try{new Notification("ZeroHeroChess training reminder",{body:t.title+" · "+t.time,tag:"mw-"+t.id});setCalendarTasks(old=>old.map(x=>x.id===t.id?{...x,notified:true}:x))}catch{}}})};check();const timer=window.setInterval(check,30000);return()=>window.clearInterval(timer)},[calendarTasks,calendarNotification]);
useEffect(()=>{if(!linePlayback||!linePlaybackPlaying)return;const current=linePlayback.sequence[linePlaybackIndex];const delay=current?.lineEnd?1300:950;const timer=setTimeout(()=>{if(linePlaybackIndex+1>=linePlayback.sequence.length){setLinePlaybackPlaying(false);return}setLinePlaybackIndex(i=>i+1)},delay);return()=>clearTimeout(timer)},[linePlayback,linePlaybackIndex,linePlaybackPlaying]);
useEffect(()=>{const prefs={"coach-enabled":coachEnabled,"coach-reminders":coachReminders,"coach-voice":coachVoice,"coach-skills":coachSkills,"auto-save-coach-games":autoSaveCoachGames};Object.entries(prefs).forEach(([key,value])=>storageSet("mw-"+key,String(value)));storageSet("mw-coach-voice-name",coachVoiceName);storageSet("mw-coach-voice-speed",coachVoiceSpeed)},[coachEnabled,coachReminders,coachVoice,coachSkills,autoSaveCoachGames,coachVoiceName,coachVoiceSpeed]);
useEffect(()=>{setAccountEmail(authSession?.user?.email||"");setProfileDisplayName(authSession?.user?.user_metadata?.display_name||authSession?.user?.user_metadata?.username||authSession?.user?.email?.split("@")[0]||"")},[authSession?.user?.id]);
useEffect(()=>{storageSet("mw-home-widgets",JSON.stringify(homeWidgets));storageSet("mw-workspace-nav-hidden",JSON.stringify(workspaceNavHidden));storageSet("mw-workspace-nav-order",JSON.stringify(workspaceNavOrder));storageSet("mw-training-intensity",trainingIntensity);storageSet("mw-training-minutes",String(trainingMinutes));storageSet("mw-training-focus",trainingFocus);storageSet("mw-game-interface",JSON.stringify(gameInterface));storageSet("mw-accessibility",JSON.stringify(accessibility))},[homeWidgets,workspaceNavHidden,workspaceNavOrder,trainingIntensity,trainingMinutes,trainingFocus,gameInterface,accessibility]);
useEffect(()=>{document.documentElement.dataset.mwTextScale=accessibility.textScale;document.documentElement.classList.toggle("mw-high-contrast",!!accessibility.highContrast);document.documentElement.classList.toggle("mw-reduce-motion",!!accessibility.reduceMotion);return()=>{delete document.documentElement.dataset.mwTextScale;document.documentElement.classList.remove("mw-high-contrast","mw-reduce-motion")}},[accessibility]);
useEffect(()=>{storageSet("mw-profile-avatar",profileAvatar);storageSet("mw-profile-bio",profileBio);storageSet("mw-profile-favourite-opening",favouriteOpening);storageSet("mw-profile-training-goal",trainingGoal);storageSet("mw-best-puzzle-rating",String(bestPuzzleRating));storageSet("mw-platform-ratings",JSON.stringify(platformRatings))},[profileAvatar,profileBio,favouriteOpening,trainingGoal,bestPuzzleRating,platformRatings]);
useEffect(()=>{if(page!=="profile"||!authSession?.user?.id)return;let active=true;setProfileLoading(true);supabase.from("social_profiles").select("handle,display_name").eq("user_id",authSession.user.id).maybeSingle().then(({data,error})=>{if(!active)return;if(error){setProfileNotice(error.message)}else if(data){setProfileHandle(data.handle||"");setProfileDisplayName(data.display_name||profileDisplayName)}setProfileLoading(false)}).catch(e=>{if(active){setProfileNotice(e?.message||"Could not load your profile.");setProfileLoading(false)}});return()=>{active=false}},[page,authSession?.user?.id]);
async function saveProfileSettings(){if(!profileDisplayName.trim()||!profileHandle.trim()){setProfileNotice("Add both a display name and a username.");return}setProfileSaving(true);setProfileNotice("");try{const{error}=await supabase.rpc("social_register_profile",{p_display_name:profileDisplayName.trim(),p_handle:profileHandle.trim().toLowerCase()});if(error)throw error;const{error:metaError}=await supabase.auth.updateUser({data:{display_name:profileDisplayName.trim()}});if(metaError)throw metaError;setProfileNotice("Your in-game name and profile username have been saved.")}catch(e){setProfileNotice(e?.message||"Could not save your profile.")}finally{setProfileSaving(false)}}
async function saveAccountChanges(){const updates={};const nextEmail=accountEmail.trim();if(nextEmail&&nextEmail.toLowerCase()!==String(authSession?.user?.email||"").toLowerCase())updates.email=nextEmail;if(accountPassword){if(accountPassword.length<8){setProfileNotice("Choose a password with at least 8 characters.");return}updates.password=accountPassword}if(!Object.keys(updates).length){setProfileNotice("Enter a new email or password first.");return}setProfileSaving(true);setProfileNotice("");try{const{error}=await supabase.auth.updateUser(updates);if(error)throw error;setAccountPassword("");setProfileNotice(updates.email?"Email change requested. Check your inbox to confirm the new address.":"Your password has been updated.")}catch(e){setProfileNotice(e?.message||"Could not update your account.")}finally{setProfileSaving(false)}}
async function connectLichessProfile(){const name=username.trim();if(!name){setProfileNotice("Enter your chess account username first.");return}setProfileSaving(true);setProfileNotice("");try{const response=await fetch("https://lichess.org/api/user/"+encodeURIComponent(name),{headers:{Accept:"application/json"}});if(!response.ok)throw Error(response.status===404?"chess account username not found.":"Could not verify that connected chess account right now.");const data=await response.json();setUsername(data.username||name);setPlatformRatings(old=>({...old,lichess:{bullet:data.perfs?.bullet?.rating||null,blitz:data.perfs?.blitz?.rating||null,rapid:data.perfs?.rapid?.rating||null,classical:data.perfs?.classical?.rating||null}}));setProfileNotice("Lichess profile verified. Your public ratings were refreshed.")}catch(e){setProfileNotice(e?.message||"Could not connect to Lichess.")}finally{setProfileSaving(false)}}
async function handleCoachAvatarUpload(event){
 const file=event.target.files?.[0];event.target.value="";
 if(!file)return;
 if(!file.type.startsWith("image/")){flash("Choose an image file.");return}
 if(file.size>12*1024*1024){flash("Choose an image smaller than 12 MB.");return}
 try{
  const bitmap=await createImageBitmap(file);
  const side=Math.min(bitmap.width,bitmap.height);
  const sx=Math.floor((bitmap.width-side)/2),sy=Math.floor((bitmap.height-side)/2);
  const canvas=document.createElement("canvas");canvas.width=384;canvas.height=384;
  const context=canvas.getContext("2d");if(!context)throw Error("Image editor is unavailable in this browser.");
  context.imageSmoothingEnabled=true;context.imageSmoothingQuality="high";
  context.drawImage(bitmap,sx,sy,side,side,0,0,384,384);bitmap.close?.();
  let imageData=canvas.toDataURL("image/webp",0.84);
  if(!imageData.startsWith("data:image/webp"))imageData=canvas.toDataURL("image/jpeg",0.86);
  storageSet("mw-coach-custom-avatar",imageData);setCoachCustomAvatar(imageData);
  flash("Coach profile picture updated and cropped to a square.");
 }catch(error){flash(error?.message||"Could not process that image. Try another photo.")}
}
function clearCoachCustomAvatar(){storageSet("mw-coach-custom-avatar","");setCoachCustomAvatar("");flash("Coach's original avatar has been restored.")}
const coachTtsRef=React.useRef(null);
async function loadCoachVoice(){
 if(coachVoiceLoading)return;
 setCoachVoiceLoading(true);setCoachVoiceProgress(0);setCoachVoiceStatus("Checking AI voice support…");
 let engine=null;
 try{
  let gpuAdapter=null;
  if(typeof navigator!=="undefined"&&navigator.gpu?.requestAdapter)gpuAdapter=await navigator.gpu.requestAdapter();
  if(gpuAdapter){
   engine=createKokoroTts({model:DEFAULT_KOKORO_MODEL,voice:coachVoiceName,speed:Number(coachVoiceSpeed)||1});
   await engine.init(progress=>{setCoachVoiceProgress(Math.max(0,Math.min(100,Math.round(progress.pct||0))));setCoachVoiceStatus(progress.label||"Downloading and preparing Kokoro AI voice…")});
   coachTtsRef.current=engine;setCoachVoiceType("Kokoro AI voice · "+coachVoiceName);setCoachVoiceStatus("Kokoro AI voice ready. The model is cached on this device.");setCoachVoiceProgress(100);
  }else{
   engine=createWebSpeechTts({lang:"en-US",rate:Number(coachVoiceSpeed)||1,pitch:1});
   await engine.init();coachTtsRef.current=engine;setCoachVoiceType("Browser voice");setCoachVoiceStatus("WebGPU is not available here, so Coach is using your best available browser voice.");setCoachVoiceProgress(100);
  }
 }catch(error){
  try{engine?.dispose?.()}catch{}
  try{
   const fallback=createWebSpeechTts({lang:"en-US",rate:Number(coachVoiceSpeed)||1,pitch:1});
   await fallback.init();coachTtsRef.current=fallback;setCoachVoiceType("Browser voice");setCoachVoiceStatus("Kokoro could not start; using your browser voice instead.");setCoachVoiceProgress(100);
  }catch(fallbackError){coachTtsRef.current=null;setCoachVoiceType("Not loaded");setCoachVoiceStatus(error?.message||fallbackError?.message||"Voice could not be loaded in this browser.");}
 }finally{setCoachVoiceLoading(false)}
}
async function speakCoachText(text){
 if(!coachVoice||!text)return;
 setCoachVoiceBusy(true);
 try{
  if(coachTtsRef.current&&coachVoiceType.startsWith("Kokoro AI voice")){await coachTtsRef.current.speak(text);return}
  if(coachTtsRef.current&&coachVoiceType.startsWith("Browser voice")&&"speechSynthesis" in window&&"SpeechSynthesisUtterance" in window){await new Promise(resolve=>{window.speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(text);utterance.lang="en-US";utterance.rate=Number(coachVoiceSpeed)||1;utterance.pitch=1;const voice=preferredEnglishVoice();if(voice)utterance.voice=voice;utterance.onend=resolve;utterance.onerror=resolve;window.speechSynthesis.speak(utterance)});return}
  if("speechSynthesis" in window&&"SpeechSynthesisUtterance" in window){
   await new Promise(resolve=>{window.speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(text);utterance.rate=Number(coachVoiceSpeed)||1;utterance.pitch=1;utterance.onend=resolve;utterance.onerror=resolve;window.speechSynthesis.speak(utterance)});
  }else{flash("This browser does not support spoken coaching.")}
 }catch(error){flash(error?.message||"Coach voice could not be played.")}finally{setCoachVoiceBusy(false)}
}
useEffect(()=>{const prefs={"mw-coach-enabled":coachEnabled,"mw-coach-reminders":coachReminders,"mw-coach-voice":coachVoice,"mw-coach-skills":coachSkills,"mw-auto-save-coach-games":autoSaveCoachGames};Object.entries(prefs).forEach(([key,value])=>storageSet(key,String(value)))},[coachEnabled,coachReminders,coachVoice,coachSkills,autoSaveCoachGames]);useEffect(()=>{if(!coachVoice){coachTtsRef.current?.stop?.();if("speechSynthesis" in window)window.speechSynthesis.cancel();setCoachVoiceBusy(false)}},[coachVoice]);
useEffect(()=>()=>{coachTtsRef.current?.dispose?.();coachTtsRef.current=null},[]);

useEffect(()=>{if(lineCelebration==="none")return;const timer=window.setTimeout(()=>setLineCelebration("none"),2400);return()=>window.clearTimeout(timer)},[lineCelebration]);useEffect(()=>{if(!drill||drillIndex<drill.moves.length||!drillQueue.length||(!(activeRecallSession||drill.returnPage==="opening-variation-lines")&&drillQueue.length<2))return;const timer=window.setTimeout(()=>nextQueuedDrill(),1100);return()=>window.clearTimeout(timer)},[drill,drillIndex,drillQueueIndex,drillQueue,activeRecallSession,drillQueuePhase,drillMissedQueue]);
useEffect(()=>{storageSet("mw-move-method",moveMethod);window.dispatchEvent(new CustomEvent("mw-move-method",{detail:moveMethod}))},[moveMethod]);useEffect(()=>{storageSet("mw-board-sounds",String(boardSounds));window.dispatchEvent(new CustomEvent("mw-board-sounds",{detail:boardSounds}))},[boardSounds]);useEffect(()=>{const prefs={showOpponentTheme,resultAnimations,specialThemes,winCelebration,pieceAnimationSpeed,pieceAnimationStyle};Object.entries(prefs).forEach(([k,v])=>storageSet("mw-"+({showOpponentTheme:"show-opponent-theme",resultAnimations:"result-animations",specialThemes:"special-themes",winCelebration:"win-celebration",pieceAnimationSpeed:"piece-animation-speed",pieceAnimationStyle:"piece-animation-style"}[k]),String(v)));window.dispatchEvent(new CustomEvent("mw-board-effects",{detail:prefs}))},[showOpponentTheme,resultAnimations,specialThemes,winCelebration,pieceAnimationSpeed,pieceAnimationStyle]);useEffect(()=>{storageSet("gm-lines-visual-theme",visualTheme);storageSet("gm-lines-piece-style",pieceStyle);window.dispatchEvent(new CustomEvent("mw-piece-style",{detail:pieceStyle}));storageSet("mw-move-method",moveMethod);storageSet("mw-board-preset",boardPreset);storageSet("mw-board-light",customLight);storageSet("mw-board-dark",customDark);storageSet("mw-board-frame",customFrame);storageSet("mw-background",customBackground);storageSet("mw-background-active",String(customBackgroundActive))},[visualTheme,pieceStyle,boardPreset,customLight,customDark,customFrame,customBackground,customBackgroundActive]);
useEffect(()=>{if(page!=="repertoire-line-picker"||!selectedOpening||!selectedOpeningVariation||!openingVariationLines.length)return;const prefix="library-"+selectedOpening.id+"-variation-"+selectedOpeningVariation.key+"-practice-";setRepertoireLineSelection(openingVariationLines.filter(line=>repertoire.some(item=>item.id===prefix+line.id)).map(line=>String(line.id)))},[page,selectedOpening,selectedOpeningVariation,openingVariationLines]);
const flash=m=>{setNotice(m);window.setTimeout(()=>setNotice(""),5000)};
function removeRepertoireOpening(groupKey){
 const group=repertoire.filter(item=>getRepertoireGroupInfo(item).key===groupKey);
 if(!group.length)return;
 const info=getRepertoireGroupInfo(group[0]);
 const label=info.label||info.library?.name||"this opening";
 if(!window.confirm("Remove "+label+" and all "+group.length+" saved "+(group.length===1?"line":"lines")+" from your repertoire?"))return;
 setRep(current=>current.filter(item=>getRepertoireGroupInfo(item).key!==groupKey));
 if(selectedRepertoireOpening&&getRepertoireGroupInfo(selectedRepertoireOpening).key===groupKey){setSelectedRepertoireOpening(null);setPage("repertoire")}
 flash(label+" and its saved lines were removed from your repertoire.");
}

const PUZZLE_THEMES=[
["daily","Daily puzzle"],["mix","Healthy mix"],
["opening","Opening"],["middlegame","Middlegame"],["endgame","Endgame"],["rookEndgame","Rook endgame"],["bishopEndgame","Bishop endgame"],["pawnEndgame","Pawn endgame"],["knightEndgame","Knight endgame"],["queenEndgame","Queen endgame"],["queenRookEndgame","Queen and rook"],
["advancedPawn","Advanced pawn"],["attackingF2F7","Attacking f2 or f7"],["capturingDefender","Capture the defender"],["discoveredAttack","Discovered attack"],["doubleCheck","Double check"],["exposedKing","Exposed king"],["fork","Fork"],["hangingPiece","Hanging piece"],["kingsideAttack","Kingside attack"],["pin","Pin"],["queensideAttack","Queenside attack"],["sacrifice","Sacrifice"],["skewer","Skewer"],["trappedPiece","Trapped piece"],
["attraction","Attraction"],["clearance","Clearance"],["collinearMove","Collinear move"],["discoveredCheck","Discovered check"],["defensiveMove","Defensive move"],["deflection","Deflection"],["interference","Interference"],["intermezzo","Intermezzo (zwischenzug)"],["quietMove","Quiet move"],["xRayAttack","X-ray attack"],["zugzwang","Zugzwang"],
["mate","Checkmate"],["mateIn1","Mate in 1"],["mateIn2","Mate in 2"],["mateIn3","Mate in 3"],["mateIn4","Mate in 4"],["mateIn5","Mate in 5 or more"],
["anastasiaMate","Anastasia's mate"],["arabianMate","Arabian mate"],["backRankMate","Back-rank mate"],["balestraMate","Balestra mate"],["blindSwineMate","Blind swine mate"],["bodenMate","Boden's mate"],["cornerMate","Corner mate"],["doubleBishopMate","Double bishop mate"],["dovetailMate","Dovetail mate"],["epauletteMate","Epaulette mate"],["hookMate","Hook mate"],["killBoxMate","Kill box mate"],["pillsburysMate","Pillsbury's mate"],["morphysMate","Morphy's mate"],["operaMate","Opera mate"],["swallowstailMate","Swallow's tail mate"],["triangleMate","Triangle mate"],["vukovicMate","Vuković mate"],["smotheredMate","Smothered mate"],
["castling","Castling"],["enPassant","En passant"],["promotion","Promotion"],["underPromotion","Underpromotion"],
["equality","Equality"],["advantage","Advantage"],["crushing","Crushing"],
["oneMove","One move"],["short","Short combination"],["long","Long combination"],["veryLong","Very long combination"],
["master","Master games"],["masterVsMaster","Master vs master"],["superGM","Super GM games"]
];
const PUZZLE_SECTIONS=[
{title:"Recommended",note:"A daily challenge or a healthy mix of tactics",themes:["daily","mix"]},
{title:"Phases",note:"Train positions from each stage of the game",themes:["opening","middlegame","endgame","rookEndgame","bishopEndgame","pawnEndgame","knightEndgame","queenEndgame","queenRookEndgame"]},
{title:"Motifs",note:"The core tactical patterns to recognise",themes:["advancedPawn","attackingF2F7","capturingDefender","discoveredAttack","doubleCheck","exposedKing","fork","hangingPiece","kingsideAttack","pin","queensideAttack","sacrifice","skewer","trappedPiece"]},
{title:"Advanced",note:"More subtle combinations and positional tactics",themes:["attraction","clearance","collinearMove","discoveredCheck","defensiveMove","deflection","interference","intermezzo","quietMove","xRayAttack","zugzwang"]},
{title:"Mates",note:"Calculate forced checkmates in a set number of moves",themes:["mate","mateIn1","mateIn2","mateIn3","mateIn4","mateIn5"]},
{title:"Mate patterns",note:"Learn recognisable checkmating constructions",themes:["anastasiaMate","arabianMate","backRankMate","balestraMate","blindSwineMate","bodenMate","cornerMate","doubleBishopMate","dovetailMate","epauletteMate","hookMate","killBoxMate","pillsburysMate","morphysMate","operaMate","swallowstailMate","triangleMate","vukovicMate","smotheredMate"]},
{title:"Special moves",note:"Tactics involving the special chess rules",themes:["castling","enPassant","promotion","underPromotion"]},
{title:"Goals",note:"Find the move that changes the game result",themes:["equality","advantage","crushing"]},
{title:"Lengths",note:"Choose how deeply you want to calculate",themes:["oneMove","short","long","veryLong"]},
{title:"Puzzle origins",note:"Positions from titled players and master games",themes:["master","masterVsMaster","superGM"]}
];
const MIDDLEGAME_PLANS=[{id:"italian",name:"Italian Game",openingId:"italian",plan:"Build a strong centre with c3 and d4 when development is ready. If the centre stays closed, improve the pieces and look for a kingside expansion with h3 and g4 only when safe.",prompt:"What is White’s main strategic goal in the Italian structure?",options:["Prepare the central d4 break and keep pieces active","Trade every minor piece immediately","Push the a-pawn before developing"],answer:"Prepare the central d4 break and keep pieces active",why:"The c3–d4 plan challenges Black’s centre. Preparation matters: finish development and keep the king safe before opening the position."},{id:"french",name:"French Advance",openingId:"french-advance",plan:"Black should undermine the white pawn chain with ...c5 and often ...f6. White supports d4, keeps the space advantage and watches the kingside.",prompt:"Which pawn break is the most thematic challenge for Black?",options:["...c5, attacking the base of White’s centre","...h5, ignoring the centre","...a5, starting a flank attack"],answer:"...c5, attacking the base of White’s centre",why:"The French is a battle against the pawn chain. ...c5 attacks d4; ...f6 can later challenge e5."},{id:"kings-indian",name:"King’s Indian",openingId:"kings-indian",plan:"Black often seeks ...e5 or ...c5 and may build kingside pressure. White usually uses space on the queenside and should react to the central tension.",prompt:"What is a typical counterplay plan for Black?",options:["Prepare ...e5 or ...c5 to challenge the centre","Move the same piece repeatedly","Exchange the queen’s rook for a pawn"],answer:"Prepare ...e5 or ...c5 to challenge the centre",why:"The King’s Indian is dynamic: Black allows White space, then attacks the centre with a timely pawn break."},{id:"sicilian",name:"Sicilian Najdorf",openingId:"sicilian-najdorf",plan:"White often develops actively and may use f3, Qd2 and queenside castling for a kingside attack. Black looks for ...b5 and central counterplay with ...d5 or ...e5.",prompt:"Which idea is a common source of Black’s queenside counterplay?",options:["...b5 to gain space and open lines","...h6 followed by a king walk","Retreat all pieces to the back rank"],answer:"...b5 to gain space and open lines",why:"The Najdorf is a race of plans. Black frequently expands on the queenside while White may attack on the kingside."},{id:"queens-gambit",name:"Queen’s Gambit structures",openingId:"queens-gambit",plan:"White can use the c-file and minority attack with b4–b5 in many Carlsbad structures. Black often seeks ...c5 or piece activity to counter the queenside pressure.",prompt:"In a typical Carlsbad structure, what is White’s minority attack trying to do?",options:["Create a weakness with b4–b5 on the queenside","Mate immediately with the h-pawn","Give up the centre without compensation"],answer:"Create a weakness with b4–b5 on the queenside",why:"The minority attack uses two pawns against three to create a target, often an isolated or backward c-pawn."},{id:"caro",name:"Caro-Kann Advance",openingId:"caro-advance",plan:"Black challenges the advanced e5-pawn with ...c5 and develops the light-squared bishop actively. White supports the centre and uses space to restrict Black.",prompt:"What should Black usually challenge first?",options:["White’s pawn chain with ...c5","The a-pawn with ...a5","The king with an early queen sortie"],answer:"White’s pawn chain with ...c5",why:"The central pawn chain determines the plans. ...c5 pressures d4 and gives Black counterplay."},{"id":"ruy","name":"Ruy Lopez","openingId":"ruy","plan":"White usually builds pressure on e5 with Re1, c3 and d4, while keeping the bishop pair or exchanging on c6 when it damages Black’s pawn structure. Black should complete development and challenge the centre with ...d5 or ...c5 when prepared.","prompt":"What is White’s classic central plan in many Ruy Lopez positions?","options":["Prepare d4 with c3 and Re1","Push the h-pawn before developing","Trade the queen for a knight"],"answer":"Prepare d4 with c3 and Re1","why":"The c3–d4 plan challenges e5 and opens lines for White’s pieces. Timing matters: White should be developed before opening the centre."},{"id":"sicilian-dragon","name":"Sicilian Dragon","openingId":"sicilian-dragon","plan":"Black’s fianchettoed bishop on g7 is a key defender and attacker along the long diagonal. Black often seeks ...Rc8, ...Qa5 and queenside counterplay, while White may launch a kingside pawn storm. Both sides must calculate accurately because opposite-side attacks can become races.","prompt":"Which feature is central to Black’s play in the Dragon?","options":["The bishop on g7 controlling the long diagonal","A permanent knight on a1","An early exchange of both rooks"],"answer":"The bishop on g7 controlling the long diagonal","why":"The g7-bishop is a defining Dragon piece. Black’s queenside play often relies on its pressure along the long diagonal."},{"id":"sicilian-sveshnikov","name":"Sicilian Sveshnikov","openingId":"sicilian-sveshnikov","plan":"Black accepts a backward d-pawn and a potentially weak d5-square in return for active pieces and dynamic counterplay. White can use d5 as an outpost, but must respect Black’s activity and avoid drifting into passive defence.","prompt":"What is White’s typical positional target in the Sveshnikov?","options":["The d5 square as an outpost","The h8 square","Black’s a-pawn at any cost"],"answer":"The d5 square as an outpost","why":"The d5-square is often a strategic feature of the Sveshnikov. White may occupy it with a knight, while Black seeks active piece play and counter-chances."},{"id":"sicilian-accelerated","name":"Sicilian Accelerated Dragon","openingId":"sicilian-accelerated","plan":"Black develops the bishop to g7 quickly and aims for ...d5 in one move when conditions allow. White often uses c4 to restrict ...d5 and create a Maroczy Bind, gaining space but needing patient piece improvement.","prompt":"What is White trying to achieve with the Maroczy Bind?","options":["Control d5 and restrict Black’s central breaks","Open the h-file immediately","Win a pawn by moving the king"],"answer":"Control d5 and restrict Black’s central breaks","why":"The c4 and e4 pawns control d5. White uses the space advantage to limit Black’s freeing ...d5 break."},{"id":"slav","name":"Slav Defence","openingId":"slav","plan":"Black supports the d5-pawn with ...c6 while keeping the c8-bishop’s diagonal open. White often develops with Nf3, e3 or Bg5 and looks for pressure on the centre. Black should seek timely ...c5 or ...e5 breaks rather than remain cramped.","prompt":"Why is ...c6 useful in the Slav?","options":["It supports d5 while leaving the c8-bishop free","It traps Black’s queen","It immediately wins a rook"],"answer":"It supports d5 while leaving the c8-bishop free","why":"Unlike some Queen’s Gambit structures, ...c6 supports the centre without blocking the light-squared bishop behind the pawn chain."},{"id":"nimzo","name":"Nimzo-Indian Defence","openingId":"nimzo","plan":"Black uses ...Bb4 to pressure the c3-knight and influence White’s central control. White may accept doubled c-pawns for the bishop pair and central space, or avoid them with a3 and flexible development. Black should target the resulting pawn structure and use piece activity.","prompt":"What is Black’s main strategic idea with ...Bb4?","options":["Pressure the c3-knight and influence the centre","Attack the h-pawn with the bishop","Force an immediate queen trade"],"answer":"Pressure the c3-knight and influence the centre","why":"The pin or exchange on c3 can affect White’s control of e4 and the pawn structure. The resulting weaknesses and bishop pair shape the middlegame."},{"id":"grunfeld","name":"Grünfeld Defence","openingId":"grunfeld","plan":"Black allows White a broad centre, then attacks it with pieces and pawn breaks such as ...c5 and ...e5. White should support the centre, coordinate the pieces and avoid assuming that space alone guarantees an advantage.","prompt":"What is Black’s core counterattacking idea in the Grünfeld?","options":["Attack White’s large centre with pieces and pawn breaks","Keep every piece on the back rank","Avoid all central exchanges"],"answer":"Attack White’s large centre with pieces and pawn breaks","why":"The Grünfeld deliberately challenges White’s centre from a distance. Black’s activity is the compensation for allowing White space."},{"id":"english","name":"English Opening","openingId":"english","plan":"White often controls d5 from the flank with c4 and develops flexibly before choosing a central setup. Depending on Black’s formation, White can expand with e4, play d4, or build pressure on the queenside. Avoid committing the centre before the pieces are ready.","prompt":"What is a key strategic feature of the English Opening?","options":["Flank control of the centre, especially d5","An immediate forced kingside attack","Moving the queen repeatedly in the opening"],"answer":"Flank control of the centre, especially d5","why":"The English often controls central squares with pieces and flank pawns rather than occupying the centre with e4 and d4 immediately."},{"id":"catalan","name":"Catalan Opening","openingId":"catalan","plan":"White combines a fianchettoed bishop on g2 with central pressure and long-term control of the dark squares. The bishop can become powerful on the long diagonal, especially if Black takes on c4 and struggles to hold the extra pawn.","prompt":"Which piece is often White’s long-term strategic asset in the Catalan?","options":["The bishop on g2","The rook on a1 before it moves","The king on e1"],"answer":"The bishop on g2","why":"The fianchettoed bishop exerts lasting pressure along the long diagonal and can become especially strong when the centre opens."},{"id":"benoni","name":"Modern Benoni","openingId":"benoni","plan":"Black accepts a potentially weak d6-pawn and less central space to gain active piece play and queenside majority chances. The ...b5 break is thematic, while White often uses e4–e5 or central control to restrict Black’s activity.","prompt":"Which pawn break is a common source of Black’s queenside counterplay?","options":["...b5","...h5 in every position","...a6 followed by a king march"],"answer":"...b5","why":"The ...b5 break challenges White’s queenside and can activate Black’s pieces. It often needs careful preparation."},{"id":"london","name":"London System","openingId":"london","plan":"White develops the dark-squared bishop outside the pawn chain and builds a solid setup with e3, Nf3 and c3. Look for a timely e4 break, kingside initiative or pressure against Black’s centre; do not make automatic moves without checking Black’s setup.","prompt":"Which central break is often an important goal for White in the London?","options":["e4, prepared with development","a4 on every move","Moving the f-pawn before castling"],"answer":"e4, prepared with development","why":"The e4 break challenges Black’s centre and can give White active piece play. Preparation is more important than following a fixed move order."},{"id":"queens-indian","name":"Queen’s Indian Defence","openingId":"queens-indian","plan":"Black’s fianchetto and ...Bb7 place pressure on the central e4-square and long diagonal. White often tries to establish e4 or use central space, while Black seeks ...c5 or ...d5 breaks and flexible piece activity.","prompt":"What does Black’s fianchettoed bishop on b7 commonly pressure?","options":["The e4-square along the long diagonal","White’s h-pawn directly","The a1-rook through its own pawns"],"answer":"The e4-square along the long diagonal","why":"The bishop on b7 is a key positional piece, influencing the centre and making an unprepared e4 advance more difficult."},{"id":"dutch","name":"Dutch Defence","openingId":"dutch","plan":"Black’s ...f5 claims kingside space and can support an attack, but it also weakens dark squares and the king. White should challenge the centre, develop smoothly and look for the e4 break or pressure against the weakened dark squares.","prompt":"What should White often try to do against the Dutch?","options":["Challenge the centre and use the squares weakened by ...f5","Launch a flank attack without developing","Trade all pawns immediately"],"answer":"Challenge the centre and use the squares weakened by ...f5","why":"The ...f5 pawn gains space but leaves strategic weaknesses. Central play and dark-square control are important ways to respond."},{"id":"scandinavian","name":"Scandinavian Defence","openingId":"scandinavian","plan":"After the early central exchange, Black aims for quick development and a sound pawn structure while White uses the lead in development and central space. Both sides should prioritize piece activity and avoid wasting tempi with repeated queen moves.","prompt":"What should White use as compensation after Black’s early ...Qxd5?","options":["A lead in development and central space","An immediate king walk","Moving the same pawn repeatedly"],"answer":"A lead in development and central space","why":"White can gain tempi by developing with attacks on the queen and use the central space advantage. Development should come before speculative attacks."},{"id":"pirc","name":"Pirc Defence","openingId":"pirc","plan":"Black allows White to build a broad centre, then challenges it with ...e5 or ...c5 and piece pressure. White should maintain central coordination and be ready to respond when Black strikes; an overextended centre can become a target.","prompt":"What is Black’s typical strategic response to White’s broad centre?","options":["Challenge it with ...e5 or ...c5","Ignore the centre and move the rook","Exchange the king for a bishop"],"answer":"Challenge it with ...e5 or ...c5","why":"The Pirc is a hypermodern opening: Black invites central expansion and then attacks the pawn centre with timely breaks."},{"id":"kings-indian-attack","name":"King’s Indian Attack","openingId":"kings-indian-attack","plan":"White often builds with d3, Nf3, g3, Bg2, O-O and e4, then prepares a kingside expansion with Nbd2, Re1 and sometimes f4. The plan is flexible: central tension and Black’s setup determine when to attack.","prompt":"What is White’s usual attacking direction in a typical King’s Indian Attack setup?","options":["Kingside, after completing development","Queenside only, with no central play","The opponent’s rook before castling"],"answer":"Kingside, after completing development","why":"The standard setup aims for a compact centre and a later kingside build-up. White should complete development before pushing pawns."},{"id":"qga","name":"Queen’s Gambit Accepted","openingId":"qga","plan":"Black has taken the c4-pawn but must decide when and how to return it or hold it safely. White uses rapid development and central control with e4 or e3 and aims to recover the pawn with active pieces rather than chase it prematurely.","prompt":"What is White’s main compensation for the pawn in the Queen’s Gambit Accepted?","options":["Rapid development and central control","A trapped bishop with no activity","A guaranteed immediate checkmate"],"answer":"Rapid development and central control","why":"White gains time and central influence. Developing actively is usually more important than trying to win the pawn back at any cost."}];

const EXTRA_MIDDLEGAME_PLANS=[
{id:"scotch",name:"Scotch Game",openingId:"scotch",plan:"The Scotch opens the centre early. White should use active piece development and pressure on d5 rather than launch a premature attack. Black should challenge the centre, develop quickly and avoid falling behind in piece activity.",prompt:"What should White prioritise after the central exchange?",options:["Rapid development and pressure on the central squares","A rook lift before developing","A flank pawn storm regardless of king safety"],answer:"Rapid development and pressure on the central squares",why:"The open centre rewards active development. Pieces need to reach useful squares quickly so the open files and diagonals work in your favour."},
{id:"vienna",name:"Vienna Game",openingId:"vienna",plan:"White combines a flexible knight development with the possibility of f4. Before pushing the f-pawn, check whether the king is safe and whether the centre can be held. Black should contest e4 and develop with tempo when possible.",prompt:"Before playing an aggressive f-pawn push, what must White check?",options:["King safety and whether the centre is stable","Whether the queenside pawns are still on their starting squares","Whether the queen can move twice"],answer:"King safety and whether the centre is stable",why:"The Vienna can create attacking chances, but a weakened king and an unstable centre can turn the initiative against White."},
{id:"four-knights",name:"Four Knights Game",openingId:"four-knights",plan:"Both sides usually develop naturally, so the middlegame often turns on central breaks and piece placement. Look for d4 or ...d5 at the right moment, and use open files rather than making unnecessary pawn moves.",prompt:"What is a useful way to create play in a balanced Four Knights position?",options:["Prepare a central break such as d4 or ...d5","Move the same knight repeatedly","Push rook pawns without a target"],answer:"Prepare a central break such as d4 or ...d5",why:"Central breaks change the position and open lines for the developed pieces. Prepare them with enough support."},
{id:"bishops",name:"Bishop’s Opening",openingId:"bishops",plan:"White’s early bishop development leaves several central structures available. Compare the opponent’s setup before choosing d4 or a quieter d3 plan. If the centre opens, prioritise development and active diagonals.",prompt:"What should guide White’s choice between d4 and d3?",options:["The opponent’s centre and the readiness of White’s pieces","A fixed rule to always push d4 immediately","Whether the a-pawn can advance"],answer:"The opponent’s centre and the readiness of White’s pieces",why:"The best central setup depends on Black’s moves. A prepared break is stronger than an automatic pawn push."},
{id:"kings-gambit",name:"King’s Gambit",openingId:"kings-gambit",plan:"White has sacrificed a pawn for rapid development and attacking chances. Keep the initiative by bringing pieces toward the king, but do not ignore central counterplay. Black should consolidate the extra pawn when safe and return it if needed to finish development.",prompt:"What is White’s main compensation for the gambit pawn?",options:["A lead in development and attacking activity","A guaranteed extra pawn later","A safer king in every variation"],answer:"A lead in development and attacking activity",why:"The gambit is about time and open lines. If White loses the initiative, the missing pawn can become important."},
{id:"alekhine",name:"Alekhine Defence",openingId:"alekhine",plan:"Black invites White to advance pawns, then attacks the extended centre with piece pressure and timely breaks such as ...d6. White should support the centre, develop quickly and avoid creating targets that cannot be defended.",prompt:"How should Black challenge White’s advanced centre?",options:["Attack its base with ...d6 and coordinated piece pressure","Ignore it and trade the queenside rook","Push flank pawns without developing"],answer:"Attack its base with ...d6 and coordinated piece pressure",why:"The advanced pawns can become overextended. Attacking their base and increasing pressure is more effective than chasing them one by one."},
{id:"modern",name:"Modern Defence",openingId:"modern",plan:"Black’s fianchetto controls central squares from a distance. Choose between ...c5 and ...e5 according to White’s setup, and avoid allowing a broad centre to advance with tempo. White should build space while keeping the pawn centre protected.",prompt:"What is Black trying to do against White’s broad centre?",options:["Undermine it with a timely ...c5 or ...e5 break","Exchange the fianchettoed bishop immediately in every position","Move the king toward the centre"],answer:"Undermine it with a timely ...c5 or ...e5 break",why:"The Modern Defence relies on challenging the pawn centre at the right moment. Timing and piece support matter."},
{id:"benko",name:"Benko Gambit",openingId:"benko",plan:"Black’s compensation comes from lasting queenside pressure, especially along the a- and b-files. Keep rooks active and target weak pawns rather than trying to win the gambit pawn back immediately. White should consolidate, challenge the files and seek central play.",prompt:"Where does Black usually seek long-term pressure in the Benko?",options:["Along the queenside a- and b-files","Only on the kingside h-file","On the central e-file with no queenside play"],answer:"Along the queenside a- and b-files",why:"The open queenside files are the positional justification for Black’s pawn sacrifice. Active rooks and pressure can persist for a long time."},
{id:"budapest",name:"Budapest Gambit",openingId:"budapest",plan:"Black gives up a pawn for rapid development and active piece play. White should return material if necessary to finish development and blunt the initiative. Black must use the lead in activity before White consolidates.",prompt:"What is Black’s compensation for the pawn?",options:["Fast development and active piece pressure","A permanently superior pawn structure","An immediate forced endgame win"],answer:"Fast development and active piece pressure",why:"The gambit is based on time and activity. If Black allows White to consolidate comfortably, the compensation fades."},
{id:"trompowsky",name:"Trompowsky Attack",openingId:"trompowsky",plan:"White’s early bishop move can damage Black’s structure or provoke concessions, but the bishop should not become a target. Black should decide whether to challenge it, exchange it or gain central space, then develop without losing time.",prompt:"What is Black’s practical response to the early Bg5?",options:["Choose a clear plan to challenge or exchange the bishop while developing","Move the queen repeatedly to attack it","Ignore development and push rook pawns"],answer:"Choose a clear plan to challenge or exchange the bishop while developing",why:"The bishop is only a target if Black can gain useful tempi. Sound development and a clear central plan are more important than chasing it blindly."},
{id:"reti",name:"Réti Opening",openingId:"reti",plan:"White pressures the centre from the flank and keeps the option to transpose into a Queen’s Gambit or English structure. Watch for ...dxc4, ...c5 and ...e5 breaks, and choose a central setup that fits the opponent’s pawn formation.",prompt:"What is the Réti’s defining strategic approach?",options:["Control the centre from the flanks before committing pawns","Occupy every central square with pawns immediately","Launch a kingside attack before developing"],answer:"Control the centre from the flanks before committing pawns",why:"The Réti is flexible and hypermodern. Piece pressure and carefully timed pawn advances are its central ideas."},
{id:"bird",name:"Bird’s Opening",openingId:"bird",plan:"The early f-pawn advance gives White kingside space and control of e5, but it also weakens some dark squares. Develop smoothly, keep the king safe and use e3 or b3 setups to support the centre. Black should challenge the centre and exploit weakened squares when possible.",prompt:"What is an important positional cost of 1.f4?",options:["Some kingside and dark-square weaknesses","The loss of castling rights","A forced isolated queen’s pawn"],answer:"Some kingside and dark-square weaknesses",why:"The f-pawn move gains space but loosens squares around the king. Development and king safety remain essential."},
{id:"polish",name:"Polish Opening",openingId:"polish",plan:"White’s b-pawn advance gains queenside space but does not directly occupy the centre. Develop pieces toward central squares and be ready to support a later d4 or e4 break. Black should claim central space and avoid allowing White’s flank expansion to become a stable bind.",prompt:"What should Black aim to do against the early b-pawn expansion?",options:["Claim central space and develop actively","Copy the flank pawn move without a plan","Trade the king for a bishop"],answer:"Claim central space and develop actively",why:"A flank pawn move gives up some central influence. Black can use the time to occupy and challenge the centre."},
{id:"french-winawer",name:"French Winawer",openingId:"french-winawer",plan:"The Winawer creates an imbalanced structure: Black pressures the centre and often targets c3, while White may gain space and use the bishop pair. Both sides should understand the pawn chain before choosing a wing attack.",prompt:"What is a key strategic feature of the Winawer?",options:["Black’s pressure on the c3-knight and White’s space/pawn-structure choices","A forced queen exchange on move three","An automatic kingside mate for White"],answer:"Black’s pressure on the c3-knight and White’s space/pawn-structure choices",why:"The pin and possible exchange on c3 shape the pawn structure. The resulting imbalances determine where each side should play."},
{id:"qga",name:"Queen’s Gambit Accepted",openingId:"qga",plan:"Black has taken the c4-pawn but must use the time to develop and decide when to return it. White should use central control and rapid development rather than chase the pawn with repeated moves. Open lines usually favour the better-developed side.",prompt:"What should White prioritise after Black accepts the gambit?",options:["Development and central control","Trying to win the pawn back with repeated queen moves","A flank attack before completing development"],answer:"Development and central control",why:"White’s compensation is time and central influence. Active development is usually more valuable than an immediate pawn recovery."}
];

const RECENT_PUZZLE_IDS=new Set((()=>{try{const ids=JSON.parse(storageGet("mw-puzzle-rush-seen")||"[]");return Array.isArray(ids)?ids.filter(x=>typeof x==="string").slice(-500):[]}catch{return[]}})());
async function fetchPuzzleResponse(url,timeoutMs=12000){
 const controller=new AbortController();
 const timeout=window.setTimeout(()=>controller.abort(),timeoutMs);
 try{
  return await fetch(url,{method:"GET",headers:{Accept:"application/json",...supabaseFunctionHeaders},cache:"no-store",signal:controller.signal});
 }catch(error){
  if(error?.name==="AbortError")throw Error("The puzzle service took too long to respond. Please try again.");
  throw Error("Could not load a puzzle. Check your connection and try again.");
 }finally{window.clearTimeout(timeout)}
}
async function fetchThemePuzzle(theme,difficulty="normal"){
  const params=new URLSearchParams({difficulty});
  if(theme&&theme!=="daily"&&theme!=="mix")params.set("angle",theme);
  const url=supabaseFunctionUrl("lichess-puzzle",params);
  let lastError=null,accepted=null;
  // Prefer an unseen puzzle, but never strand the player because the feed
  // briefly repeats IDs. Validate every candidate before it can be displayed.
  for(let attempt=0;attempt<7;attempt++){
   try{
    const requestUrl=new URL(url,window.location.origin);
     requestUrl.searchParams.set("_",String(Date.now())+"-"+String(attempt)+"-"+String(puzzleLoadSequence.current));
     const response=await fetchPuzzleResponse(requestUrl.toString());
    let payload=null;try{payload=await response.json()}catch{}
    if(response.status===429)throw Error("Puzzle requests are temporarily limited. Please wait a minute before trying again.");
    if(response.status===503)throw Error(payload?.error||"The ZeroHero puzzle service needs to be configured by the site administrator.");
    if(!response.ok)throw Error(payload?.error||"The puzzle service returned "+response.status+".");
    const data=payload;
    if(!data?.puzzle?.id||!Array.isArray(data.puzzle.solution)||!data.puzzle.solution.length){lastError=Error("The puzzle service returned an incomplete puzzle.");continue}
    let position;
    try{position=validatePuzzle(data)}catch(error){lastError=error;continue}
    const seen=RECENT_PUZZLE_IDS.has(data.puzzle.id)||(rushSessionActiveRef.current&&rushSeenPuzzleIdsRef.current.has(data.puzzle.id));
    if(seen){lastError=Error("A recently used puzzle was returned. Loading another one.");continue}
    accepted=data;break;
   }catch(error){
    const message=String(error?.message||"");
    if(message.includes("rate-limiting")||message.includes("took too long")||message.includes("Could not connect")||message.includes("configured")||message.includes("token"))throw error;
    lastError=error;
   }
  }
  if(!accepted)throw Error(lastError?.message||"ZeroHero could not load a fresh valid puzzle. Please try again.");
  RECENT_PUZZLE_IDS.delete(accepted.puzzle.id);
  RECENT_PUZZLE_IDS.add(accepted.puzzle.id);
  while(RECENT_PUZZLE_IDS.size>120)RECENT_PUZZLE_IDS.delete(RECENT_PUZZLE_IDS.values().next().value);
  storageSet("mw-puzzle-rush-seen",JSON.stringify([...RECENT_PUZZLE_IDS]));
  if(rushSessionActiveRef.current)rushSeenPuzzleIdsRef.current.add(accepted.puzzle.id);
  return accepted;
 }
 function validatePuzzle(data){return validateLichessPuzzle(data)}
async function startUnlimitedPuzzle(theme="mix",difficulty){setPuzzleMode(theme==="daily"?"daily":theme==="mix"?"classic":"theme");setRushMode(0);setRushActive(false);setRushRemaining(0);setPage("puzzle-solve");await loadPuzzle(theme,difficulty)}
function startTrainingPreset(){const difficulty=trainingIntensity==="casual"?"easier":trainingIntensity==="challenging"?"harder":trainingIntensity==="master"?"hardest":(puzzleRating<900?"easiest":puzzleRating<1200?"easier":puzzleRating<1600?"normal":puzzleRating<2000?"harder":"hardest");if(trainingFocus==="openings"){setPage("opening-study");return}if(trainingFocus==="endgames"){setPage("endgames");return}if(trainingFocus==="games"){setPage("games");return}startUnlimitedPuzzle("mix",difficulty)}
async function fetchRushPuzzleBatch(scoreForDifficulty=rushScore){
 const difficulty=getRushPuzzleDifficulty(scoreForDifficulty);
 const requestUrl=supabaseFunctionUrl("lichess-puzzle","mode=storm&difficulty="+encodeURIComponent(difficulty)+"&_="+encodeURIComponent(String(Date.now())+"-"+String(puzzleLoadSequence.current)));
 let batchFailure=null;
 try{
  const response=await fetchPuzzleResponse(requestUrl,25000);
  let payload=null;try{payload=await response.json()}catch{}
  if(response.status===429)throw Error(payload?.error||"Puzzle requests are temporarily limited. Wait a minute before starting another run.");
  if(response.status===503)throw Error(payload?.error||"The ZeroHero puzzle service is not configured yet.");
  if(!response.ok)throw Error(payload?.error||"The ZeroHero puzzle service returned "+response.status+".");
  if(!Array.isArray(payload?.puzzles))throw Error("The puzzle feed returned an unexpected response.");
  const valid=[];
  const seenInResponse=new Set();
  for(const item of payload.puzzles){
   const id=String(item?.puzzle?.id||"");
   if(!id||seenInResponse.has(id)||rushSeenPuzzleIdsRef.current.has(id))continue;
   seenInResponse.add(id);
   try{valid.push(normalizeLichessBatchPuzzle(item))}catch(error){console.warn("Skipping an invalid puzzle",id,error?.message)}
  }
  // Never recycle a previously seen puzzle just because the current batch
  // happens to contain only recent IDs. Fall back to the single-puzzle feed instead.
  const accepted=valid.filter(item=>!RECENT_PUZZLE_IDS.has(item.puzzle.id));
  accepted.sort((a,b)=>a.puzzle.rating-b.puzzle.rating);
  if(accepted.length)return accepted;
  batchFailure=new Error("The batch contained no fresh playable puzzles after validation.");
 }catch(error){
  // Rate limits and configuration failures must be shown clearly; retrying
  // immediately would make the upstream service less reliable.
  const message=String(error?.message||"");
  if(message.includes("limited")||message.includes("configured")||message.includes("not configured"))throw error;
  batchFailure=error;
 }
 // A batch is an optimization, not a single point of failure. The standard
 // next-puzzle endpoint returns the same documented puzzle model and lets us
 // continue with a valid one-puzzle queue if batch data is unavailable or has
 // a shape we cannot normalize.
 const fallbackDifficulty=getRushPuzzleDifficulty(scoreForDifficulty);
 try{
  const data=await fetchThemePuzzle("mix",fallbackDifficulty);
  const position=validatePuzzle(data);
  return [{puzzle:data.puzzle,position}];
 }catch(fallbackError){
  console.warn("Rush batch and single-puzzle fallback both failed",{
   batch:batchFailure?.message,
   fallback:fallbackError?.message
  });
  throw fallbackError;
 }
}
function rememberRushPuzzle(id){
 rushSeenPuzzleIdsRef.current.add(id);
 RECENT_PUZZLE_IDS.add(id);
 while(RECENT_PUZZLE_IDS.size>500)RECENT_PUZZLE_IDS.delete(RECENT_PUZZLE_IDS.values().next().value);
 storageSet("mw-puzzle-rush-seen",JSON.stringify([...RECENT_PUZZLE_IDS]));
}
function loadRushQueueItem(index){
 const item=rushPuzzleQueueRef.current[index];
 if(!item)return false;
 rushQueueIndexRef.current=index;
 rememberRushPuzzle(item.puzzle.id);
 setPuzzle(item.puzzle);
 setPuzzleFen(item.position);
 setPuzzleOrientation(item.position.split(" ")[1]==="b"?"Black":"White");
 setPuzzleIndex(0);
 setPuzzleDone(false);
 setPuzzleMessage("Find the best move. Puzzle difficulty increases throughout the run.");
 return true;
}
async function loadNextRushPuzzle(scoreForDifficulty=rushScore){
 if(!rushSessionActiveRef.current||Date.now()>=rushDeadlineRef.current)return false;
 const nextIndex=rushQueueIndexRef.current+1;
 if(nextIndex<rushPuzzleQueueRef.current.length)return loadRushQueueItem(nextIndex);
 setBusy(true);
 setPuzzleDone(true);
 setPuzzleMessage("Loading your next puzzle set…");
 try{
  const nextBatch=await fetchRushPuzzleBatch(scoreForDifficulty);
  if(!rushSessionActiveRef.current||Date.now()>=rushDeadlineRef.current)return false;
  rushPuzzleQueueRef.current=nextBatch;
  rushQueueIndexRef.current=-1;
  return loadRushQueueItem(0);
 }catch(error){
  if(rushSessionActiveRef.current){
   finishPuzzleRush();
   setPuzzleMessage(error?.message||"Could not load the next puzzle set. Your run has ended.");
  }
  return false;
 }finally{setBusy(false)}
}
async function startPuzzleRush(minutes){
 if(![3,5].includes(minutes)||busy)return;
 rushSessionActiveRef.current=true;
 rushSeenPuzzleIdsRef.current.clear();
 rushPuzzleQueueRef.current=[];
 rushQueueIndexRef.current=-1;
 rushDeadlineRef.current=0;
 setPuzzleMode("rush");
 setRushMode(minutes);
 setRushScore(0);
 setRushMistakes(0);
 rushMistakesRef.current=0;
 rushMistakeProcessingRef.current=false;
 setRushCombo(0);
 setRushBestCombo(0);
 setRushRemaining(minutes*60);
 setRushActive(false);
 setPuzzleDone(false);
 setPuzzle(null);
 setBusy(true);
 setPage("puzzle-solve");
 try{
  const batch=await fetchRushPuzzleBatch(0);
  if(!rushSessionActiveRef.current)return;
  rushPuzzleQueueRef.current=batch;
  if(!loadRushQueueItem(0))throw Error("ZeroHero could not load a playable puzzle.");
  rushDeadlineRef.current=Date.now()+minutes*60*1000;
  setRushActive(true);
  setPuzzleMessage("ZeroHero puzzle set loaded. Solve accurately to build your combo and earn time bonuses.");
 }catch(error){
  rushSessionActiveRef.current=false;
  setRushActive(false);
  setRushRemaining(0);
  setPuzzle(null);
  setPuzzleMessage(error?.message||"Could not start Puzzle Rush. Please try again.");
 }finally{setBusy(false)}
}
function finishPuzzleRush(scoreOverride=rushScore){
 rushSessionActiveRef.current=false;rushDeadlineRef.current=0;setRushActive(false);setRushRemaining(0);setPuzzleDone(true);
 setRushBest(best=>{const next=Math.max(best,scoreOverride);storageSet("mw-puzzle-rush-best",String(next));return next})
}
async function loadPuzzle(theme=puzzleTheme,difficulty=puzzleDifficulty){const request=++puzzleLoadSequence.current;setBusy(true);setRatedPuzzle(false);setPuzzleTheme(theme);setPuzzle(null);setPuzzleMessage("");setPuzzleDone(false);setPuzzleIndex(0);setPuzzleFen(START);try{let data;if(theme==="daily"){const r=await fetchPuzzleResponse(supabaseFunctionUrl("lichess-puzzle","mode=daily"));let payload=null;try{payload=await r.json()}catch{}if(r.status===429)throw Error(payload?.error||"Puzzle requests are temporarily limited. Please try again shortly.");if(!r.ok)throw Error(payload?.error||"The daily puzzle is temporarily unavailable.");data=payload;if(!data?.puzzle?.id||!Array.isArray(data.puzzle.solution)||!data.puzzle.solution.length)throw Error("The daily puzzle returned incomplete data.");}else{const adaptiveDifficulty=difficulty|| (puzzleRating<900?"easiest":puzzleRating<1200?"easier":puzzleRating<1600?"normal":puzzleRating<2000?"harder":"hardest");setPuzzleDifficulty(adaptiveDifficulty);data=await fetchThemePuzzle(theme,adaptiveDifficulty)}const position=validatePuzzle(data);if(request!==puzzleLoadSequence.current)return false;setPuzzle(data.puzzle);setPuzzleFen(position);setPuzzleOrientation(position.split(" ")[1]==="b"?"Black":"White");setRatedPuzzle(false);setPuzzleMessage("Puzzle loaded. Find the strongest move.");return true}catch(error){if(request!==puzzleLoadSequence.current)return false;setPuzzle(null);setPuzzleMessage(error?.message||"Puzzle could not be loaded. Please try again.");return false}finally{if(request===puzzleLoadSequence.current)setBusy(false)}}
useEffect(()=>{if(authorized)loadPuzzle("mix")},[authorized]);
useEffect(()=>{rushMistakeProcessingRef.current=false},[puzzle?.id]);
useEffect(()=>{if(!rushActive)return;const tick=()=>{const left=Math.max(0,Math.ceil((rushDeadlineRef.current-Date.now())/1000));setRushRemaining(left);if(left===0){rushSessionActiveRef.current=false;setRushActive(false);setRushBest(best=>{const next=Math.max(best,rushScore);storageSet("mw-puzzle-rush-best",String(next));return next});setPuzzleMessage("Time is up! Your score: "+rushScore);setPuzzleDone(true)}};tick();const timer=window.setInterval(tick,200);return()=>window.clearInterval(timer)},[rushActive,rushScore]);
useEffect(()=>{if(!authorized||!authSession?.user?.id)return;let active=true;(async()=>{const{data,error}=await supabase.from("puzzle_leaderboard").select("user_id,display_name,puzzle_elo,puzzles_solved").order("puzzle_elo",{ascending:false}).limit(10);if(!active)return;if(error){setLeaderboardStatus("Leaderboard setup required — see the database migration in the repository.");return}setLeaderboard(data||[]);setLeaderboardStatus((data||[]).length?"Top puzzle solvers":"Be the first on the leaderboard.");})();return()=>{active=false}},[authorized,authSession?.user?.id]);
useEffect(()=>{if(!cloudReady||!authorized||!authSession?.user?.id)return;supabase.from("puzzle_leaderboard").upsert({user_id:authSession.user.id,display_name:username||chessComUsername||"ZeroHeroChess player",puzzle_elo:puzzleRating,puzzles_solved:solved,updated_at:new Date().toISOString()},{onConflict:"user_id"}).then(async({error})=>{if(error){setLeaderboardStatus("Run the puzzle leaderboard SQL migration to enable global rankings.");return}const result=await supabase.from("puzzle_leaderboard").select("user_id,display_name,puzzle_elo,puzzles_solved").order("puzzle_elo",{ascending:false}).limit(10);if(result.data)setLeaderboard(result.data)});},[cloudReady,authorized,authSession?.user?.id,puzzleRating,solved,username,chessComUsername]);
async function loadEndgamePuzzle(theme=endgameTheme){const request=++endgameLoadSequence.current;setEndgameBusy(true);setEndgamePuzzle(null);setEndgameDone(false);setEndgameIndex(0);setEndgameFen(START);setEndgameMessage("Finding a valid endgame position…");try{let accepted=null,lastError=null;for(let attempt=0;attempt<10;attempt++){try{const params=new URLSearchParams({difficulty:"normal",angle:theme==="oppositeBishops"||theme==="sameBishops"?"endgame":theme});const response=await fetchPuzzleResponse(supabaseFunctionUrl("lichess-puzzle",params));if(response.status===429)throw Error("Puzzle requests are temporarily limited. Please wait a minute and try again.");if(!response.ok)throw Error("The puzzle service returned "+response.status+".");const data=await response.json();const tags=Array.isArray(data?.puzzle?.themes)?data.puzzle.themes:[];const hasEndgame=tags.includes("endgame")||tags.some(tag=>["rookEndgame","pawnEndgame","bishopEndgame","knightEndgame","queenEndgame","queenRookEndgame","oppositeBishops","sameBishops"].includes(tag));const themeMatches=tags.includes(theme);if(!data?.puzzle?.id||!hasEndgame||!themeMatches||RECENT_PUZZLE_IDS.has(data.puzzle.id))continue;const pos=validatePuzzle(data);accepted={data,pos};break;}catch(error){lastError=error;if(["rate-limiting","took too long","Could not connect"].some(message=>String(error?.message||"").includes(message)))throw error;}}if(!accepted)throw Error(lastError?.message||"No matching endgame puzzle is available right now. Choose another endgame type or try again.");if(request!==endgameLoadSequence.current)return;RECENT_PUZZLE_IDS.add(accepted.data.puzzle.id);if(RECENT_PUZZLE_IDS.size>100)RECENT_PUZZLE_IDS.delete(RECENT_PUZZLE_IDS.values().next().value);setEndgamePuzzle(accepted.data.puzzle);setEndgameFen(accepted.pos);setEndgameMessage("Verified "+theme+" endgame position. Find the best move and complete the full solution.");}catch(e){if(request!==endgameLoadSequence.current)return;setEndgamePuzzle(null);setEndgameMessage(e.message||"Could not load a valid endgame exercise. Try another theme.")}finally{if(request===endgameLoadSequence.current)setEndgameBusy(false)}}
function tryEndgameMove(from,to){if(!endgamePuzzle||endgameDone)return;const result=playLichessPuzzleMove(endgameFen,endgamePuzzle.solution,endgameIndex,from,to);if(result.status==="illegal")return;if(result.status==="incorrect"){recordCoachEvent("endgames",false,endgameTheme);setEndgameMessage("Not quite. Check the king, forcing moves and pawn races, then try again.");return}if(result.status==="invalid-line"){setEndgamePuzzle(null);setEndgameMessage("This exercise line could not be replayed. Load a fresh position.");return}recordCoachEvent("endgames",true,endgameTheme);setEndgameFen(result.fen);setEndgameIndex(result.nextIndex);if(result.status==="complete"){setEndgameDone(true);setEndgameMessage("Endgame exercise completed — well played. You can load another position now.");}else setEndgameMessage("Correct. Your opponent's reply was played automatically. Find the next move.");}
function resolveMiddleOpening(key){if(!key)return null;if(key.startsWith("rep:"))return repertoire.find(x=>String(x.id)===key.slice(4))||null;if(key.startsWith("lib:"))return OPENING_LIBRARY.find(x=>x.id===key.slice(4))||null;return null}
async function loadMiddlePlan(key=middlePlanId){const opening=resolveMiddleOpening(key);if(!opening)return;setMiddlePlanId(key);setMiddlePlanAnswer("");setMiddlePlanFeedback("");setMiddlePlanBusy(true);setMiddlePlanData(null);try{const g=new Chess();g.loadPgn(opening.moves);const hist=g.history({verbose:true});const pos=new Chess();for(const m of hist.slice(0,Math.min(16,hist.length)))pos.move({from:m.from,to:m.to,promotion:m.promotion||"q"});const fen=pos.fen();const params=new URLSearchParams({fen,moves:"8",topGames:"0"});const r=await fetch("https://explorer.lichess.ovh/masters?"+params);if(!r.ok)throw Error("ZeroHero opening database unavailable.");const stats=await r.json();const plan=[...MIDDLEGAME_PLANS,...EXTRA_MIDDLEGAME_PLANS].find(x=>x.openingId===opening.id||x.id===opening.id);setMiddlePlanData({fen,baseFen:fen,stats,openingName:opening.name,openingDescription:opening.description,plan:plan?.plan||"First identify the pawn structure and central tension. Compare the available master continuations, then ask which pawn break changes the position, which piece is least active, and where each side should play.",planPrompt:plan?.prompt||"",planOptions:plan?.options||[],planAnswer:plan?.answer||"",planWhy:plan?.why||""})}catch{const g=new Chess();try{g.loadPgn(opening.moves);const hist=g.history({verbose:true});const pos=new Chess();for(const m of hist.slice(0,Math.min(16,hist.length)))pos.move(m);setMiddlePlanData({fen:pos.fen(),baseFen:pos.fen(),openingName:opening.name,openingDescription:opening.description,unavailable:true,plan:"Study the pawn structure, identify the main pawn breaks, improve your least active piece and compare candidate plans with master games when the database is available."})}catch{setMiddlePlanData({unavailable:true,openingName:opening.name})}}finally{setMiddlePlanBusy(false)}}
async function exploreMiddleMove(uci){if(!middlePlanData?.fen)return;const g=new Chess(middlePlanData.fen);const move=g.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]||"q"});if(!move)return;const fen=g.fen();setMiddlePlanBusy(true);try{const params=new URLSearchParams({fen,moves:"8",topGames:"0"});const r=await fetch("https://explorer.lichess.ovh/masters?"+params);if(!r.ok)throw Error();const stats=await r.json();setMiddlePlanData(old=>({...old,fen,stats}))}catch{setMiddlePlanData(old=>({...old,fen,unavailable:true}))}finally{setMiddlePlanBusy(false)}}
async function loadOpeningStudy(item){if(!item)return;setOpeningStudyId(String(item.id));setOpeningStudyBusy(true);setOpeningStudyData(null);try{const g=new Chess();g.loadPgn(item.moves);const hist=g.history({verbose:true});const pos=new Chess();for(const m of hist.slice(0,Math.min(8,hist.length)))pos.move({from:m.from,to:m.to,promotion:m.promotion||"q"});setOpeningStudyFen(pos.fen());const params=new URLSearchParams({fen:pos.fen(),moves:"10",topGames:"0"});const r=await fetch("https://explorer.lichess.ovh/masters?"+params);if(!r.ok)throw Error("ZeroHero opening database unavailable.");setOpeningStudyData(await r.json())}catch{setOpeningStudyData({unavailable:true})}finally{setOpeningStudyBusy(false)}}
async function fetchOpening(position=fen){setBusy(true);try{const p=new URLSearchParams({fen:position,moves:"12",topGames:"0"});const r=await fetch("https://explorer.lichess.ovh/masters?"+p);if(!r.ok)throw Error();setExplorer(await r.json())}catch{setExplorer(null);flash("Opening explorer unavailable right now. Try again shortly.")}finally{setBusy(false)}}
async function connectChessCom(navigateToGames=true){const name=chessComUsername.trim().toLowerCase();if(!name){flash("Enter your Chess.com username.");return}setBusy(true);try{const r=await fetch("https://api.chess.com/pub/player/"+encodeURIComponent(name));if(!r.ok)throw Error(r.status===404?"Chess.com username not found.":"Chess.com profile lookup failed ("+r.status+").");const profile=await r.json();if(!profile.username)throw Error("Chess.com did not return a valid public profile.");setChessComProfile({username:profile.username,url:profile.url,avatar:profile.avatar,title:profile.title,name:profile.name});try{const statsResponse=await fetch("https://api.chess.com/pub/player/"+encodeURIComponent(name)+"/stats");if(statsResponse.ok){const stats=await statsResponse.json();setPlatformRatings(old=>({...old,chesscom:{bullet:stats.chess_bullet?.last?.rating||null,blitz:stats.chess_blitz?.last?.rating||null,rapid:stats.chess_rapid?.last?.rating||null,classical:stats.chess_daily?.last?.rating||null}}))}}catch{}const ar=await fetch("https://api.chess.com/pub/player/"+encodeURIComponent(name)+"/games/archives");if(!ar.ok)throw Error("Profile found, but game archives could not be loaded.");const archives=(await ar.json()).archives||[];const recent=archives.slice().reverse();let imported=[];for(const url of recent){if(imported.length>=50)break;const response=await fetch(url);if(!response.ok)continue;const data=await response.json();for(const g of (data.games||[]).slice().reverse()){if(imported.length>=50)break;const winner=g.white?.result==="win"?"1-0":g.black?.result==="win"?"0-1":"½-½";const account=String(profile.username||name).toLowerCase();const userIsWhite=String(g.white?.username||"").toLowerCase()===account;const userIsBlack=String(g.black?.username||"").toLowerCase()===account;const outcome=winner==="½-½"?"draw":userIsWhite?(winner==="1-0"?"win":"loss"):userIsBlack?(winner==="0-1"?"win":"loss"):"unknown";const userColor=userIsWhite?"white":userIsBlack?"black":"";const eco=g.eco?g.eco.split("/").pop():"—";imported.push({id:"chesscom-"+(g.uuid||g.url),white:g.white?.username||"White",black:g.black?.username||"Black",whiteRating:Number(g.white?.rating)||null,blackRating:Number(g.black?.rating)||null,result:winner,outcome,userColor,opening:g.tournament?"Tournament game":(eco!=="—"?"Opening "+eco:"Chess.com game"),eco,date:g.end_time?new Date(g.end_time*1000).toLocaleDateString():"—",url:g.url,pgn:g.pgn||"",source:"Chess.com",timeClass:g.time_class||"other",timeControl:g.time_control||"",timestamp:g.end_time||0})}}setGames(old=>[...imported.filter(x=>!old.some(y=>y.id===x.id)),...old].slice(0,300));flash("Connected public Chess.com profile "+profile.username+" · imported "+imported.length+" of your latest 50 games.");if(navigateToGames)setPage("games")}catch(e){setChessComProfile(null);flash(e.message||"Couldn't connect to Chess.com.")}finally{setBusy(false)}}
async function importGames(){if(!username.trim()){flash("Enter your public chess account username.");return}setBusy(true);try{const r=await fetch("https://lichess.org/api/games/user/"+encodeURIComponent(username.trim())+"?max=50&opening=true&moves=true",{headers:{Accept:"application/x-ndjson"}});if(!r.ok)throw Error(r.status===404?"chess account username not found.":"Chess account import failed ("+r.status+").");const text=await r.text();const rows=text.split("\n").filter(Boolean).map(s=>JSON.parse(s)).map(g=>{const account=username.trim().toLowerCase();const whiteId=String(g.players?.white?.user?.id||g.players?.white?.user?.name||"").toLowerCase();const blackId=String(g.players?.black?.user?.id||g.players?.black?.user?.name||"").toLowerCase();const userColor=whiteId===account?"white":blackId===account?"black":"";const result=g.winner?(g.winner==="white"?"1-0":"0-1"):"½-½";const outcome=result==="½-½"?"draw":userColor?(result==="1-0"?(userColor==="white"?"win":"loss"):(userColor==="black"?"win":"loss")):"unknown";return {id:g.id,white:g.players?.white?.user?.name||"Anonymous",black:g.players?.black?.user?.name||"Anonymous",whiteRating:Number(g.players?.white?.rating)||null,blackRating:Number(g.players?.black?.rating)||null,result,outcome,userColor,opening:g.opening?.name||"Unclassified",eco:g.opening?.eco||"—",date:g.createdAt?new Date(g.createdAt).toLocaleDateString():"—",url:"https://lichess.org/"+g.id,pgn:g.pgn||"",source:"Chess account",timeClass:g.speed||"other",timeControl:g.clock?g.clock.initial+"+"+g.clock.increment:"",timestamp:g.createdAt?Math.floor(g.createdAt/1000):0}});setGames(old=>[...rows.filter(x=>!old.some(y=>y.id===x.id)),...old].slice(0,200));flash("Imported "+rows.length+" public games.");setPage("games")}catch(e){flash(e.message||"Import failed.")}finally{setBusy(false)}}
async function openLibraryVariationPage(item,returnPage="openings"){
 setOpeningVariationReturnPage(returnPage);setSelectedOpening(item);setOpeningVariationCards([]);setOpeningVariationPageError("");setOpeningVariationPageBusy(true);setPage("opening-variations");
 try{
  const response=await fetch("/data/opening-practice/"+encodeURIComponent(item.id)+"-all.json",{cache:"no-store",headers:{Accept:"application/json"}});
  if(!response.ok)throw Error("The prepared catalogue for "+item.name+" is not available yet (HTTP "+response.status+").");
  const catalogue=await response.json();
  const expectedVariationCount=item.id==="petrov"?13:2;
  if(catalogue?.openingId!==item.id||catalogue?.ratingBand!=="all"||!Array.isArray(catalogue.variations)||catalogue.variations.length!==expectedVariationCount)throw Error("The prepared catalogue for "+item.name+" must contain "+expectedVariationCount+" verified variations.");
  const cards=catalogue.variations.map((variation,index)=>{
   const game=new Chess();game.loadPgn(variation.moves);
   const history=game.history({verbose:true});
   const expectedLines=item.id==="petrov"?20:10;
   if(!history.length||!Array.isArray(variation.lines)||variation.lines.length!==expectedLines)throw Error("A variation catalogue for "+item.name+" must contain exactly "+expectedLines+" verified lines.");
   const preview=new Chess();for(const move of history.slice(0,10))preview.move({from:move.from,to:move.to,promotion:move.promotion||"q"});
   return {key:String(variation.key??index),name:variation.name,moves:game.pgn(),description:variation.description||"A prepared master-game variation with "+expectedLines+" verified practice lines.",games:Number(variation.games)||0,practiceLines:expectedLines,previewFen:preview.fen(),moveText:history.map((move,i)=>(i%2===0?Math.floor(i/2)+1+". ":"")+(i%2===1?" ":"")+move.san).join(" ")};
  });
  if(cards.length!==expectedVariationCount||new Set(cards.map(card=>card.key)).size!==expectedVariationCount)throw Error("The prepared variations for "+item.name+" are not distinct.");
  setOpeningVariationCards(cards);
 }catch(error){setOpeningVariationPageError(error?.message||"The prepared opening catalogue could not be loaded.");}
 finally{setOpeningVariationPageBusy(false)}
}
async function loadOpeningVariationLines(variation,forRepertoire=false){
 if(!selectedOpening||!variation?.moves)return null;
 const destinationPage=forRepertoire?"repertoire-line-picker":"opening-variation-lines";
 if(forRepertoire)setRepertoireLineSelection([]);
 const restoreSavedSelections=lines=>{
  if(!forRepertoire)return;
  const prefix="library-"+selectedOpening.id+"-variation-"+variation.key+"-practice-";
  const savedIds=new Set(repertoire.filter(item=>item.id?.startsWith(prefix)).map(item=>String(item.id).slice(prefix.length)));
  setRepertoireLineSelection(lines.filter(line=>savedIds.has(String(line.id))).map(line=>String(line.id)));
 };
 setSelectedOpeningVariation(variation);setOpeningVariationLines([]);setOpeningVariationLinesError("");setOpeningVariationLinePage(0);setOpeningLineMode("all");setOpeningVariationLinesBusy(true);setPage(destinationPage);
 try{
  const response=await fetch("/data/opening-practice/"+encodeURIComponent(selectedOpening.id)+"-all.json",{cache:"no-store",headers:{Accept:"application/json"}});
  if(!response.ok)throw Error("The prepared catalogue for "+selectedOpening.name+" is missing (HTTP "+response.status+").");
  const catalogue=await response.json();
  const expectedVariationCount=selectedOpening.id==="petrov"?13:2;
  if(catalogue?.openingId!==selectedOpening.id||catalogue?.ratingBand!=="all"||!Array.isArray(catalogue.variations)||catalogue.variations.length!==expectedVariationCount)throw Error("The prepared catalogue for "+selectedOpening.name+" is incomplete.");
  const prepared=catalogue.variations.find((entry,index)=>String(entry.key??index)===String(variation.key));
  const expectedLines=selectedOpening.id==="petrov"?20:10;
  if(!prepared||!sameOpeningMoveSequence(prepared.moves,variation.moves)||!Array.isArray(prepared.lines)||prepared.lines.length!==expectedLines)throw Error("This variation does not have exactly "+expectedLines+" prepared practice lines.");
  const validation=validateOpeningPracticeLines(prepared.lines,variation.moves,expectedLines);
  if(!validation.valid)throw Error("The prepared catalogue failed legal-line validation: "+validation.reason);
  const reviews=practiceLineReviews||{};
  const checked=validation.lines.map(line=>({...line,review:reviews[line.lineKey]||line.review||{}}));
  checked.sort((a,b)=>(Number(b.practicalScore)||0)-(Number(a.practicalScore)||0)||(Number(b.games)||0)-(Number(a.games)||0));
  setOpeningVariationLines(checked);restoreSavedSelections(checked);
  return checked;
 }catch(error){setOpeningVariationLinesError(error?.message||"The prepared practice catalogue could not be loaded.");return null;}
 finally{setOpeningVariationLinesBusy(false)}
}
function startVariationTraining(variation){
 // A Practice action from the repertoire must never silently enqueue the full 50-line library.
 // Only lines explicitly saved to this opening and variation are eligible.
 startSelectedRepertoireVariationTrainer(variation);
}
function startSelectedRepertoireVariationTrainer(variation){
 if(!selectedOpening||!variation?.moves)return;
 // The repertoire is the source of truth: only saved practice-line records for
 // this exact opening + variation may enter this session (never the 50-line
 // catalogue used by the library picker).
 const prefix="library-"+selectedOpening.id+"-variation-"+String(variation.key)+"-practice-";
 const seen=new Set();
 const chosen=repertoire.filter(item=>{
  const id=String(item?.id||"");
  if(!id.startsWith(prefix)||!item.moves?.trim()||seen.has(id))return false;
  seen.add(id);
  return true;
 });
 if(!chosen.length){flash("No selected lines are saved for this variation yet. Select and save the lines first.");loadOpeningVariationLines(variation,true);return}
 const sequence=chosen.map((item,index)=>({
  id:String(item.id),
  name:item.name||selectedOpening.name+" · "+variation.name+" · Selected line "+(index+1),
  colour:item.colour||selectedOpening.side,
  moves:item.moves,
  practiceKey:item.practiceKey||item.id,
  returnPage:"repertoire",
  queueSource:"selected-repertoire-lines"
 }));
 const invalid=sequence.find(item=>!validateOpeningPracticeLines([{id:item.id,lineKey:item.practiceKey,moves:item.moves}],variation.moves,1).valid);
 if(invalid){flash("A saved line no longer matches this variation. Please reselect the lines before training.");loadOpeningVariationLines(variation,true);return}
 // Replace the previous session atomically from one immutable queue snapshot.
 const sessionQueue=sequence.slice();
 setDrillQueue(sessionQueue);
 setDrillQueueIndex(0);
 setDrillMissedQueue([]);
 setDrillQueuePhase("main");
 setActiveRecallSession(true);
 setDrillLineHadMistake(false);
 setPage("opening-drill");
 startDrill(sessionQueue[0]);
}
function saveSelectedRepertoireLines(){
 if(!selectedOpening||!selectedOpeningVariation)return;
 const prefix="library-"+selectedOpening.id+"-variation-"+selectedOpeningVariation.key+"-practice-";
 const selectedIds=new Set(repertoireLineSelection.map(String));
 const expectedLines=selectedOpening.id==="petrov"?20:10;
 const validation=validateOpeningPracticeLines(openingVariationLines,selectedOpeningVariation.moves,expectedLines);
 if(!validation.valid){flash("This variation does not have a complete, verified set of "+expectedLines+" lines: "+validation.reason);return}
 const chosen=validation.lines.filter(line=>selectedIds.has(String(line.id)));
 const lineIndexes=new Map(openingVariationLines.map((entry,index)=>[String(entry.id),index]));
 const additions=chosen.map(line=>{
  const index=lineIndexes.get(String(line.id))??-1;
  return {id:prefix+line.id,name:selectedOpening.name+" · "+selectedOpeningVariation.name+" · Practice line "+(index+1),colour:selectedOpening.side,eco:selectedOpening.eco,moves:line.moves,description:line.description,practiceKey:line.lineKey};
 }).filter(item=>item.moves?.trim());
 if(additions.length!==selectedIds.size||additions.length!==chosen.length){flash("Some selected lines could not be saved. Nothing was changed.");return}
 const retained=repertoire.filter(item=>!item.id?.startsWith(prefix)||selectedIds.has(String(item.id).slice(prefix.length)));
 const merged=[...additions.filter(item=>!retained.some(existing=>existing.id===item.id)),...retained];
 setRep(merged);
 setRepertoireLineSelection([]);
 setPage("repertoire");
 flash(selectedIds.size+" selected "+(selectedIds.size===1?"line":"lines")+" saved for "+selectedOpeningVariation.name+".");
}
function savePracticeDatabaseLine(line,index){
 if(!selectedOpening||!selectedOpeningVariation||!line?.moves)return;
 const id="library-"+selectedOpening.id+"-variation-"+selectedOpeningVariation.key+"-practice-"+line.id;
 if(repertoire.some(item=>item.id===id)){flash("This practice line is already saved.");return}
 setRep(old=>[{id,name:selectedOpening.name+" · "+selectedOpeningVariation.name+" · Practice line "+(index+1),colour:selectedOpening.side,eco:selectedOpening.eco,moves:line.moves,description:line.description,practiceKey:line.lineKey},...old]);
 flash("Practice line saved to your repertoire.");
}
function startPracticeDatabaseLine(line,index){
 if(!selectedOpening||!selectedOpeningVariation||!line?.moves)return;
 const source=openingVariationLines.filter(item=>item?.moves);
 const originalIndex=source.findIndex(item=>item.id===line.id||item.lineKey===line.lineKey);
 const lineNumber=originalIndex>=0?originalIndex+1:index+1;
 const practiceKey=line.lineKey||selectedOpening.id+":"+selectedOpeningVariation.key+":"+line.id;
 const selectedLine={id:"practice-"+practiceKey,name:selectedOpening.name+" · "+selectedOpeningVariation.name+" · Line "+lineNumber,colour:selectedOpening.side,moves:line.moves,practiceKey,returnPage:"opening-variation-lines",sourceStats:{games:line.games||0,averageRating:line.averageRating||null,personalGames:line.personalGames||0}};
 // The individual Practice line button starts exactly one line, not all 50 catalogue entries.
 setDrillQueue([selectedLine]);setDrillQueueIndex(0);setDrillMissedQueue([]);setDrillQueuePhase("main");setActiveRecallSession(true);setDrillLineHadMistake(false);setPage("opening-drill");startDrill(selectedLine);
}
async function reportOpeningVariationLine(line){
 if(!line?.lineKey||!line?.id)return;
 const reason=window.prompt("Why should an admin review this line? (For example: incorrect move order or unsuitable continuation)","");
 if(reason===null)return;
 if(!reason.trim()){flash("Please add a short reason so the admin knows what to check.");return}
 const {error}=await supabase.from("opening_line_reports").insert({
  reporter_id:authSession?.user?.id||null,line_key:line.lineKey,source_game_id:String(line.id),
  opening_id:selectedOpening?.id||"",opening_name:selectedOpening?.name||"Opening",
  variation_key:selectedOpeningVariation?.key||"",variation_name:selectedOpeningVariation?.name||"Variation",
  line_pgn:line.moves,reason:reason.trim().slice(0,500),status:"pending"
 });
 if(error){flash(error.message||"The line report could not be sent. Please try again.");return}
 flash("Line sent to the administrator for review.");
}
function saveOpeningVariationCard(variation){
 if(!selectedOpening||!variation?.moves)return;
 const id="library-"+selectedOpening.id+"-variation-"+variation.key;
 if(repertoire.some(entry=>entry.id===id)){flash("This variation is already in your repertoire.");return}
 setRep(old=>[{id,name:selectedOpening.name+" · "+variation.name,colour:selectedOpening.side,eco:selectedOpening.eco,moves:variation.moves,description:variation.description},...old]);
 flash(variation.name+" added to your repertoire.");
}
function practiseOpeningVariationCard(variation){
 // Opening Library is browse-and-add only. Training is started from Repertoire.
 saveOpeningVariationCard(variation);
}
function goToOpeningLibrary(){setSelectedOpening(null);setSelectedOpeningVariation(null);setOpeningDetailReturn(false);setOpeningVariationReturnPage("openings");setOpeningVariationCards([]);setOpeningVariationPageError("");setOpeningVariationPageBusy(false);setOpeningVariationLines([]);setOpeningVariationLinesError("");setOpeningVariationLinesBusy(false);setOpeningVariationLinePage(0);setRepertoireLineSelection([]);setOpeningStats(null);setOpeningVariations([]);setOpeningEngineResults({});setOpeningEngineBusy(false);setOpeningEngineProgress(0);setActiveOpeningVariation(null);setPage("openings");setMobile(false)}
 async function openLibraryOpening(item){
 setSelectedOpening(item);setOpeningStats(null);setOpeningVariations([]);setOpeningEngineResults({});setOpeningEngineBusy(false);setOpeningEngineProgress(0);setActiveOpeningVariation(null);setOpeningStatsBusy(true);
 const requestWithRetry=async(url,options={},attempts=3)=>{
  let lastError;
  for(let attempt=0;attempt<attempts;attempt++){
   try{
    const response=await fetch(url,{...options,cache:options.cache||"force-cache"});
    if(response.ok)return response;
    if(response.status!==429&&response.status<500)throw Error("The opening database returned "+response.status+".");
    lastError=Error("The chess data service is busy ("+response.status+").");
   }catch(error){lastError=error}
   if(attempt<attempts-1)await new Promise(resolve=>setTimeout(resolve,250*Math.pow(2,attempt)));
  }
  throw lastError||Error("The chess data service could not be reached.");
 };
 const moveCache=new Map();
 const fetchMoves=async(fen,topGames=0)=>{
  const cacheKey=fen+"|"+topGames;
  if(moveCache.has(cacheKey))return moveCache.get(cacheKey);
  const task=(async()=>{
   const params=new URLSearchParams({fen,moves:"30",topGames:String(topGames)});
   const response=await requestWithRetry("https://explorer.lichess.ovh/masters?"+params.toString(),{headers:{Accept:"application/json"}});
   return await response.json();
  })();
  moveCache.set(cacheKey,task);
  try{return await task}catch(error){moveCache.delete(cacheKey);throw error}
 };
 const fetchMasterGame=async id=>{
  const response=await requestWithRetry("https://explorer.lichess.ovh/masters/pgn/"+encodeURIComponent(id),{headers:{Accept:"application/x-chess-pgn, text/plain"}});
  return await response.text();
 };
 const mapLimit=async(items,limit,fn)=>{
  const out=new Array(items.length);let next=0;
  const workers=Array.from({length:Math.min(limit,items.length)},async()=>{
   while(true){const index=next++;if(index>=items.length)return;try{out[index]=await fn(items[index],index)}catch{out[index]=null}}
  });
  await Promise.all(workers);return out;
 };
 let history=[];
 // Lichess explorer data can encode standard castling as king-to-rook (e1h1/e1a1).
 // chess.js expects orthodox UCI king destinations (e1g1/e1c1). Normalize
 // against the live position before validating or replaying any explorer move.
 const normalizeExplorerMove=(game,move)=>{
  if(!move?.uci||move.uci.length<4)return null;
  const from=move.uci.slice(0,2),rawTo=move.uci.slice(2,4),piece=game.get(from);
  let to=rawTo;
  if(piece?.type==="k"){
   const castleTargets=piece.color==="w"?{h1:"g1",a1:"c1"}:{h8:"g8",a8:"c8"};
   to=castleTargets[rawTo]||rawTo;
  }
  const played=game.move({from,to,promotion:move.uci[4]||"q"});
  if(!played)return null;
  return {...move,uci:played.from+played.to+(played.promotion||""),san:played.san};
 };
 const makeLine=moves=>{
  const game=new Chess();
  for(const move of history)if(!game.move({from:move.from,to:move.to,promotion:move.promotion||"q"}))return null;
  for(const move of moves)if(!normalizeExplorerMove(game,move))return null;
  return game.history().length?game.pgn():null;
 };
 try{
  const base=new Chess();base.loadPgn(item.moves);history=base.history({verbose:true});
  if(!history.length)throw Error("This opening has no valid starting line.");
  const rootStats=await fetchMoves(base.fen());setOpeningStats(rootStats);
  const roots=(rootStats.moves||[]).slice(0,30);
  if(!roots.length)throw Error("No master-game continuations are available for this position.");
  const rootBranches=await mapLimit(roots,5,async rawRoot=>{
   const position=new Chess(base.fen());
   const root=normalizeExplorerMove(position,rawRoot);
   if(!root)return null;
   const replyStats=await fetchMoves(position.fen());
   const replies=[];
   for(const rawReply of (replyStats.moves||[]).slice(0,30)){
    const replyPosition=new Chess(position.fen());
    const reply=normalizeExplorerMove(replyPosition,rawReply);
    if(reply)replies.push(reply);
   }
   return {root,replies};
  });
  const replyGroups=rootBranches.filter(Boolean).map(branch=>branch.replies.map(reply=>({root:branch.root,reply})));
  const candidates=[];
  for(let depth=0;depth<20;depth++)for(const group of replyGroups)if(group[depth])candidates.push(group[depth]);
  const selectedCandidates=candidates.slice(0,50);
  const completed=await mapLimit(selectedCandidates,5,async candidate=>{
   const afterReply=new Chess(base.fen());
   if(!normalizeExplorerMove(afterReply,candidate.root))return null;
   if(!normalizeExplorerMove(afterReply,candidate.reply))return null;
   const continuation=await fetchMoves(afterReply.fen(),1);
   const topGame=continuation.topGames?.[0];
   if(topGame?.id){
    try{
     const masterPgn=await fetchMasterGame(topGame.id);
     const masterGame=new Chess();masterGame.loadPgn(masterPgn);
     const fullHistory=masterGame.history({verbose:true});
     const expectedPrefix=[...history.map(move=>move.from+move.to+(move.promotion||"")) ,candidate.root.uci,candidate.reply.uci];
     const actualPrefix=fullHistory.slice(0,expectedPrefix.length).map(move=>move.from+move.to+(move.promotion||""));
     if(actualPrefix.length===expectedPrefix.length&&actualPrefix.every((uci,index)=>uci===expectedPrefix[index])){
      const deepMoves=fullHistory.slice(history.length+2,history.length+18).map(move=>({uci:move.from+move.to+(move.promotion||""),san:move.san}));
      if(deepMoves.length>=4){
       const moves=[{uci:candidate.root.uci,san:candidate.root.san},{uci:candidate.reply.uci,san:candidate.reply.san},...deepMoves];
       const pgn=makeLine(moves);
       if(pgn)return [{name:moves.map(x=>x.san).join(" ")+" · master game",label:moves.map(x=>x.san).join(" "),moves:pgn,description:"A longer, legal continuation taken from a complete master game. The line is replayed and validated before it is shown."}];
      }
     }
    }catch{/* Fall back to the verified move-tree continuation below. */}
   }
   const nextMoves=(continuation.moves||[]).slice(0,3);
   const branches=nextMoves.length?nextMoves:[null];
   return branches.map(next=>{
    const moves=[{uci:candidate.root.uci,san:candidate.root.san},{uci:candidate.reply.uci,san:candidate.reply.san}];
    if(next)moves.push({uci:next.uci,san:next.san});
    const pgn=makeLine(moves);if(!pgn)return null;
    return {name:moves.map(x=>x.san).join(" ")+" · master line",label:moves.map(x=>x.san).join(" "),moves:pgn,description:"A legal continuation from master-game move statistics. Full-game continuations are used whenever a matching recorded game is available."};
   }).filter(Boolean);
  });
  const unique=new Map();
  for(const group of completed)for(const branch of group||[])if(branch.moves&&!unique.has(branch.moves))unique.set(branch.moves,branch);
  const choices=[...unique.values()].slice(0,50).map((v,i)=>({...v,key:String(i)}));
  setOpeningVariations(choices);
  if(choices.length)setActiveOpeningVariation({...choices[0],openingId:item.id});
  if(choices.length){
   setOpeningEngineBusy(true);setOpeningEngineProgress(0);
   const worker=new Worker("/engine/stockfish-19-lite-single.js");
   const waitFor=(predicate,timeout=60000)=>new Promise((resolve,reject)=>{
    const done=(fn,value)=>{clearTimeout(timer);worker.removeEventListener("message",onMessage);worker.removeEventListener("error",onError);fn(value)};
    const onMessage=e=>{const line=String(e.data||"");if(predicate(line))done(resolve,line)};
    const onError=()=>done(reject,Error("Stockfish could not load."));
    const timer=setTimeout(()=>done(reject,Error("Stockfish initialisation timed out.")),timeout);
    worker.addEventListener("message",onMessage);worker.addEventListener("error",onError);
   });
   const sendAndWait=async(command,predicate,timeout=60000)=>{const response=waitFor(predicate,timeout);worker.postMessage(command);return await response};
   try{
    await sendAndWait("uci",line=>line==="uciok");
    worker.postMessage("setoption name Threads value 1");worker.postMessage("setoption name Hash value 64");
    await sendAndWait("isready",line=>line==="readyok",30000);
    for(let index=0;index<choices.length;index++){
     const game=new Chess();game.loadPgn(choices[index].moves);const fen=game.fen();
     const evaluation=await new Promise((resolve,reject)=>{
      let latest=null;
      const done=(fn,value)=>{clearTimeout(timer);worker.removeEventListener("message",onMessage);worker.removeEventListener("error",onError);fn(value)};
      const onMessage=e=>{
       const line=String(e.data||"");
       if(line.startsWith("info depth ")){
        const depth=Number(line.match(/\bdepth\s+(\d+)/)?.[1]||0);
        const cp=line.match(/\bscore\s+cp\s+(-?\d+)/),mate=line.match(/\bscore\s+mate\s+(-?\d+)/);
        if(cp||mate){
         const stm=fen.split(" ")[1]==="b"?-1:1;
         const whiteScore=cp?Number(cp[1])/100*stm:(Number(mate[1])>0?100:-100)*stm;
         const score=item.side==="Black"?-whiteScore:whiteScore;
         if(!latest||depth>=latest.depth)latest={score,depth,mate:mate?Number(mate[1])*(item.side==="Black"?-stm:stm):null};
        }
       }else if(line.startsWith("bestmove "))done(resolve,latest);
      };
      const onError=()=>done(reject,Error("Stockfish stopped during evaluation."));
      const timer=setTimeout(()=>done(reject,Error("Stockfish timed out on line "+(index+1))),45000);
      worker.addEventListener("message",onMessage);worker.addEventListener("error",onError);
      worker.postMessage("position fen "+fen);worker.postMessage("go depth 10");
     });
     if(evaluation)setOpeningEngineResults(old=>({...old,[choices[index].key]:evaluation}));
     setOpeningEngineProgress(index+1);
    }
   }catch(engineError){flash("Stockfish evaluation stopped: "+(engineError.message||"engine error")+". The verified playable lines remain available without scores.");}
   finally{worker.terminate();setOpeningEngineBusy(false)}
  }
  if(choices.length<50)flash("The opening database returned "+choices.length+" verified playable lines for this opening. The library shows all lines the master database provides.");
 }catch(error){
  setOpeningStats({unavailable:true});setOpeningVariations([]);
  flash(error?.message||"Couldn't load master-game variations. Try again shortly.");
 }finally{setOpeningStatsBusy(false)}
}function saveAllLibraryVariations(item){
 const entries=openingVariations.filter(v=>v.moves).map(v=>({id:"library-"+item.id+"-"+v.key,name:item.name+" · "+v.name,colour:item.side,eco:item.eco,moves:v.moves,description:v.description}));
 const additions=entries.filter(entry=>!repertoire.some(existing=>existing.id===entry.id));
 if(additions.length)setRep(old=>[...additions,...old]);
 flash(additions.length?additions.length+" playable "+item.name+" variations saved to your repertoire.":"All loaded variations are already in your repertoire.");
}
function saveLibraryOpening(item){const chosen=activeOpeningVariation&&activeOpeningVariation.openingId===item.id?activeOpeningVariation:null;const prepared={id:"library-"+item.id+(chosen?"-"+chosen.key:""),name:item.name+(chosen?" · "+chosen.name:""),colour:item.side,eco:item.eco,moves:chosen?.moves||item.moves,description:chosen?.description||item.description};if(!repertoire.some(x=>x.id===prepared.id)){setRep(old=>[prepared,...old]);flash(prepared.name+" saved to your repertoire.")}else flash(prepared.name+" is already in your repertoire.")}
function startLibraryDrill(item){const chosen=activeOpeningVariation&&activeOpeningVariation.openingId===item.id?activeOpeningVariation:null;const prepared={id:"library-"+item.id+(chosen?"-"+chosen.key:""),name:item.name+(chosen?" · "+chosen.name:""),colour:item.side,eco:item.eco,moves:chosen?.moves||item.moves};if(!repertoire.some(x=>x.id===prepared.id))setRep(old=>[prepared,...old]);setDrillQueue([prepared]);setDrillQueueIndex(0);setSelectedOpening(null);setPage("opening-drill");startDrill(prepared)}
function startLibrarySequence(item){const source=openingVariations.filter(v=>v.moves);const sequence=source.map((v,i)=>({id:"library-"+item.id+"-sequence-"+i,name:item.name+" · "+v.name,colour:item.side,eco:item.eco,moves:v.moves}));if(!sequence.length){flash("No playable variations are available yet.");return}setRep(old=>[...sequence.filter(p=>!old.some(x=>x.id===p.id)),...old]);setDrillQueue(sequence);setDrillQueueIndex(0);setSelectedOpening(null);setPage("opening-drill");startDrill(sequence[0])}
function nextQueuedDrill(){const isRecall=activeRecallSession||drill?.returnPage==="opening-variation-lines";const next=drillQueueIndex+1;if(next>=drillQueue.length&&isRecall){if(drillMissedQueue.length){const retry=[...drillMissedQueue];setDrillMissedQueue([]);setDrillQueue(retry);setDrillQueueIndex(0);setDrillQueuePhase("review");startDrill(retry[0]);setDrillMessage("First pass complete. Now repeat the lines you missed.");return}const returnPage=drill?.returnPage||"opening-study";setDrillQueue([]);setDrillQueueIndex(0);setDrillMissedQueue([]);setDrillQueuePhase("main");setActiveRecallSession(false);setDrill(null);if(page==="opening-drill")setPage(returnPage);flash("Active recall complete — all selected lines and mistake reviews finished.");return}if(next>=drillQueue.length){const returnPage=drill?.returnPage||"opening-study";setDrillQueue([]);setDrillQueueIndex(0);setDrill(null);if(page==="opening-drill")setPage(returnPage);flash("All practice lines completed — excellent work.");return}setDrillQueueIndex(next);startDrill(drillQueue[next])}
function startChessComPersonalTrainer(lines){
 const queue=(Array.isArray(lines)?lines:[]).filter(item=>{
  if(!item?.moves?.trim())return false;
  try{const game=new Chess();game.loadPgn(item.moves);return game.history().length>0}catch{return false}
 }).map((item,index)=>({
  ...item,
  id:String(item.id),
  name:item.name||"Chess.com repertoire line "+(index+1),
  colour:item.colour==="Black"?"Black":"White",
  returnPage:"opening-study",
  queueSource:"chesscom-personal-repertoire"
 }));
 if(!queue.length){flash("No playable selected Chess.com lines are available. Add lines in Repertoire first.");return}
 setBlindfoldMode(false);
 setDrillQueue(queue);
 setDrillQueueIndex(0);
 setDrillMissedQueue([]);
 setDrillQueuePhase("main");
 setActiveRecallSession(true);
 setDrillLineHadMistake(false);
 setPage("opening-drill");
 startDrill(queue[0]);
 flash("Started your combined Chess.com repertoire session: "+queue.length+" selected lines.");
}
function startOpeningExerciseSession(side,blindfold=false){
 if(side!=="White"&&side!=="Black")return;
 setBlindfoldMode(blindfold);
 const candidates=repertoire.filter(item=>{
  if(item?.colour!==side||!item?.moves?.trim())return false;
  try{const game=new Chess();game.loadPgn(item.moves);return game.history().length>0}catch{return false}
 });
 if(!candidates.length){
  flash("No playable "+side.toLowerCase()+" opening lines are saved yet. Add "+side.toLowerCase()+" openings to your repertoire first.");
  setPage("repertoire");
  return;
 }
 // Shuffle the selected side's playable lines so each session starts differently.
 const queue=[...candidates];
 for(let i=queue.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[queue[i],queue[j]]=[queue[j],queue[i]];}
 setDrillQueue(queue);
 setDrillQueueIndex(0);
 setPage("opening-drill");
 startDrill(queue[0]);
}
function startDailyOpeningDrill(item){const playable=repertoire.filter(x=>x?.moves?.trim());const selected=playable.find(x=>String(x.id)===String(item?.id));if(!selected||!playable.length){flash("Choose a playable opening line from your repertoire first.");return}const ordered=[selected,...playable.filter(x=>String(x.id)!==String(selected.id))];const queue=Array.from({length:10},(_,i)=>ordered[i%ordered.length]);setDrillQueue(queue);setDrillQueueIndex(0);startDrill(queue[0])}function startRepertoireSequence(item){const sequence=[item,...repertoire.filter(x=>String(x.id)!==String(item.id)&&x.colour===item.colour&&x.moves?.trim())];setDrillQueue(sequence);setDrillQueueIndex(0);startDrill(item)}
function startLineShowcase(items,title){
 const sequence=[];
 for(const item of items){
  if(!item?.moves)continue;
  try{
   const game=new Chess();game.loadPgn(item.moves);
   const history=game.history({verbose:true});
   const replay=new Chess();
   for(let i=0;i<history.length;i++){
    const move=history[i];replay.move({from:move.from,to:move.to,promotion:move.promotion||"q"});
    sequence.push({fen:replay.fen(),san:move.san,line:item.name||item.opening||title,moveNumber:Math.floor(i/2)+1,side:i%2===0?"White":"Black",lineStart:i===0});
   }
   sequence.push({fen:replay.fen(),san:"Line complete",line:item.name||item.opening||title,moveNumber:history.length?Math.ceil(history.length/2):0,side:"",lineEnd:true});
  }catch(error){console.warn("Skipped an invalid repertoire line:",item.name||item.opening,error)}
 }
 if(!sequence.length){flash("There are no playable move lines to show yet.");return}
 setLinePlayback({title,sequence});setLinePlaybackIndex(0);setLinePlaybackPlaying(true);
}
function recordOpeningReview(itemId,itemName,quality=4){const previous=reviewSchedule[String(itemId)]||{interval:0,repetitions:0,ease:2.5};const repetitions=previous.repetitions+1;const interval=repetitions===1?1:repetitions===2?3:Math.max(4,Math.round(previous.interval*previous.ease));const ease=Math.max(1.3,previous.ease+(quality>=3?0.1:-0.2));const due=new Date(Date.now()+interval*86400000).toISOString();setReviewSchedule(old=>({...old,[String(itemId)]:{id:String(itemId),name:itemName,interval,repetitions,ease,due,lastReviewed:new Date().toISOString()}}));flash(`Review scheduled in ${interval} day${interval===1?"":"s"}.`)}
function addOpening(){if(!opening.trim())return;setRep(old=>[{id:Date.now(),name:opening.trim(),colour,eco:"—",moves:line.trim()},...old]);setOpening("");setLine("");setAddOpen(false)}
function startDrill(item){try{if(!item.moves.trim())throw Error("Add a move line to this opening before practising it.");const g=new Chess();g.loadPgn(item.moves);const originalMoves=g.history({verbose:true}).map(m=>({uci:m.from+m.to+(m.promotion||""),san:m.san}));if(!originalMoves.length)throw Error("No moves were found in this line.");let startFen=START,idx=0,message="Play the first move in your saved line.";if(item.colour==="Black"&&originalMoves.length){const first=originalMoves[0].uci;const pos=new Chess();pos.move({from:first.slice(0,2),to:first.slice(2,4),promotion:first[4]||"q"});startFen=pos.fen();idx=1;message="White has played the first move. Find your prepared reply."}const preferenceScope=String(item.id).replace(/-practice-.+$/,"");const moves=[...originalMoves.slice(0,idx),...applyOpeningMovePreferences(originalMoves.slice(idx),startFen,preferenceScope,preferredMoves)];setMovePicker(null);setDrill({name:item.name||item.opening||"Opening line",moves,originalMoves,startFen,startIndex:idx,colour:item.colour||"White",repertoireId:item.id,preferenceScope,countForTask:true,lastCorrectMove:null,practiceKey:item.practiceKey||null,returnPage:item.returnPage||"opening-study",sourceStats:item.sourceStats||null});setDrillFen(startFen);setDrillIndex(idx);setDrillHint(false);setDrillMessage(message+(moves.some((move,i)=>move.uci!==originalMoves[i]?.uci)?" Your preferred continuation is active.":""));setDrillLineHadMistake(false)}catch(e){flash(e.message||"Could not read this move line. Use standard PGN notation.")}}
function openPreferredMovePicker(square,legalMoves){
 if(!drill||drillIndex>=drill.moves.length||!legalMoves?.length)return;
 setMovePicker({square,options:legalMoves.map(move=>({uci:move.from+move.to+(move.promotion||""),san:move.san}))});
}
async function choosePreferredMove(uci){
 if(!drill||preferredMoveBusy)return;
 const scope=drill.preferenceScope||String(drill.repertoireId);const key=openingPreferenceKey(scope,drillFen);
 const current=new Chess(drillFen);
 const selected=playExplorerMove(current,uci);
 if(!selected){flash("That alternative is no longer legal in this position.");return}
 setPreferredMoveBusy(true);
 let continuation=[{uci:selected.from+selected.to+(selected.promotion||""),san:selected.san}];
 try{
  continuation=await buildPreferredContinuation(drillFen,uci,async fen=>{
   const params=new URLSearchParams({fen,moves:"12",topGames:"0"});
   const response=await fetch("https://explorer.lichess.ovh/masters?"+params.toString(),{headers:{Accept:"application/json"}});
   if(!response.ok)throw Error("Lichess Opening Explorer is temporarily unavailable.");
   return response.json();
  },4);
 }catch(error){console.warn("Adaptive continuation lookup unavailable; keeping the selected legal move.",error)}
 const prefix=drill.moves.slice(0,drillIndex);
 const nextMoves=[...prefix,...continuation];
 const preference={openingId:scope,fen:drillFen,moves:continuation,updatedAt:Date.now()};
 setPreferredMoves(old=>({...old,[key]:preference}));
 setDrill(old=>old?({...old,moves:nextMoves}):old);
 setMovePicker(null);
 setDrillHint(false);
 setDrillMessage(continuation.length>1?"Preferred move saved. A legal human-game continuation is now active.":"Preferred move saved. The exercise will continue from your selected move.");
 setPreferredMoveBusy(false);
}
function restoreOriginalTheory(){
 if(!drill?.originalMoves)return;
 setDrill(old=>old?({...old,moves:old.originalMoves}):old);
 setDrillFen(drill.startFen||START);
 setDrillIndex(drill.startIndex||0);
 setMovePicker(null);
 setDrillHint(false);
 setDrillMessage("Original theory restored for this exercise. Your saved preference remains the default in future exercises.");
}
function playDrillMove(from,to){if(!drill)return;const updatePracticeReview=correct=>{if(!drill.practiceKey)return;setPracticeLineReviews(current=>{const old=current[drill.practiceKey]||{};const reps=Number(old.repetitions)||0;const lapses=Number(old.lapses)||0;const interval=correct?[1,3,7,14,30][Math.min(reps,4)]:0;const next={...current,[drill.practiceKey]:{attempts:(Number(old.attempts)||0)+1,repetitions:correct?reps+1:0,lapses:correct?lapses:lapses+1,intervalDays:interval,dueAt:Date.now()+(correct?interval*86400000:5*60000),lastResult:correct?"correct":"missed",lastReviewedAt:Date.now()}};storageSet("mw-practice-lines-reviews",JSON.stringify(next));return next})};const expected=drill.moves[drillIndex]?.uci;const promotion=expected&&expected.slice(0,2)===from&&expected.slice(2,4)===to?expected[4]||"q":"q";const g=new Chess(drillFen);const m=g.move({from,to,promotion});if(!m)return;const uci=m.from+m.to+(m.promotion||"");if(uci!==expected){updatePracticeReview(false);if(activeRecallSession){setDrillLineHadMistake(true);const queued=drillQueue[drillQueueIndex];if(queued)setDrillMissedQueue(old=>old.some(item=>item.id===queued.id)?old:[...old,queued]);}recordCoachEvent("openings",false,drill.name);setMistakeMemory(old=>({...old,[String(drill.repertoireId)]:{...(old[String(drill.repertoireId)]||{}),count:(old[String(drill.repertoireId)]?.count||0)+1,attempts:(old[String(drill.repertoireId)]?.attempts||0)+1,moves:{...(old[String(drill.repertoireId)]?.moves||{}),[drill.moves[drillIndex]?.san||"unknown"]:(old[String(drill.repertoireId)]?.moves?.[drill.moves[drillIndex]?.san||"unknown"]||0)+1},lastMove:drill.moves[drillIndex]?.san,lastAt:new Date().toISOString()}}));setDrillHint(false);setDrillMessage("Not quite. Try again — find the move from memory. Your line stays in place.");if(coachVoice)speakCoachText("Not quite. Try to find the move from memory. You can use the hint button if you need help.");return}recordCoachEvent("openings",true,drill.name);setMistakeMemory(old=>({...old,[String(drill.repertoireId)]:{...(old[String(drill.repertoireId)]||{}),attempts:(old[String(drill.repertoireId)]?.attempts||0)+1,correct:(old[String(drill.repertoireId)]?.correct||0)+1}}));let next=g;let idx=drillIndex+1;if(idx<drill.moves.length){const reply=drill.moves[idx].uci;next=new Chess(g.fen());next.move({from:reply.slice(0,2),to:reply.slice(2,4),promotion:reply[4]||"q"});idx++}setDrill(old=>old?({...old,lastCorrectMove:drill.moves[drillIndex]}):old);setDrillFen(next.fen());setDrillIndex(idx);setDrillHint(false);setDrillMessage(idx>=drill.moves.length?"Line completed — well played.":"Correct — your opponent replied automatically. Find your next move.");if(coachVoice)speakCoachText("Correct. "+drill.moves[drillIndex].san+". "+explainMove(drill.moves[drillIndex]));if(idx>=drill.moves.length){if(!drillLineHadMistake)updatePracticeReview(true);setLineCelebration(winCelebration);recordOpeningReview(drill.repertoireId,drill.name,drillLineHadMistake?2:4);markTrainingDay();if(drill.countForTask)setDailyTasks(t=>({...t,drills:Math.min(10,t.drills+1)}))}}
function previewMovePiece(from,to){const game=new Chess(animationPreviewFen);try{game.move({from,to,promotion:"q"});setAnimationPreviewFen(game.fen())}catch{}}
function runAnimationPreview(){const game=new Chess(START);game.move({from:"e2",to:"e4"});setAnimationPreviewFen(game.fen());setAnimationPreviewKey(v=>v+1);window.setTimeout(()=>setAnimationPreviewFen(START),1800)}
function importPgn(file){if(!file)return;file.text().then(t=>{const g=new Chess();g.loadPgn(t);const h=g.getHeaders();setRep(old=>[{id:Date.now(),name:h.Opening||h.Event||"Imported PGN",colour:"Imported",eco:h.ECO||"—",moves:g.history().join(" ")},...old]);flash("PGN imported into your repertoire.")}).catch(()=>flash("That file isn't a valid PGN."))}
function markTrainingDay(){const d=new Date(),key=[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");setActiveDays(v=>v.includes(key)?v:[...v,key].slice(-120))}
function recordCoachEvent(skill,correct,label=""){setCoachLearning(old=>({events:[...(old.events||[]),{skill,correct:!!correct,label:String(label||"").slice(0,100),at:Date.now()}].slice(-250)}))}
function ratePuzzle(correct){if(ratedPuzzle)return;setRatedPuzzle(true);const target=Number(puzzle?.rating)||puzzleRating;const expected=1/(1+Math.pow(10,(target-puzzleRating)/400));const change=Math.round(24*((correct?1:0)-expected));const next=Math.max(400,Math.min(3000,puzzleRating+change));setPuzzleRating(next);if(next>bestPuzzleRating)setBestPuzzleRating(next)}
function rushCorrectMove(){
 const nextCombo=rushCombo+1;
 setRushCombo(nextCombo);
 setRushBestCombo(best=>Math.max(best,nextCombo));
 let bonus=0;
 if(nextCombo===5)bonus=3;
 else if(nextCombo===12)bonus=5;
 else if(nextCombo===20)bonus=7;
 else if(nextCombo===30||(nextCombo>30&&(nextCombo-30)%10===0))bonus=10;
 if(bonus>0){
  rushDeadlineRef.current+=bonus*1000;
  setRushRemaining(Math.max(0,Math.ceil((rushDeadlineRef.current-Date.now())/1000)));
 }
 return bonus;
}
function tryPuzzleMove(from,to){
 if(!puzzle||puzzleDone||busy)return;
 const result=playLichessPuzzleMove(puzzleFen,puzzle.solution,puzzleIndex,from,to);
 if(result.status==="illegal")return;
 if(result.status==="incorrect"){
  if(rushActive){
   // A board can emit duplicate move callbacks during drag/tap interactions.
   // Lock synchronously so one wrong move can consume exactly one attempt.
   if(rushMistakeProcessingRef.current)return;
   rushMistakeProcessingRef.current=true;
   const attemptsUsed=rushMistakesRef.current+1;
   rushMistakesRef.current=attemptsUsed;
   recordCoachEvent("tactics",false,puzzle?.themes?.[0]||puzzleTheme);
   setRushMistakes(attemptsUsed);
   setRushCombo(0);
   rushDeadlineRef.current-=10000;
   const remaining=Math.max(0,Math.ceil((rushDeadlineRef.current-Date.now())/1000));
   setRushRemaining(remaining);
   if(attemptsUsed>=3){
    finishPuzzleRush();
    setPuzzleMessage("Run over — all 3 attempts used. Your score: "+rushScore);
   }else if(rushDeadlineRef.current<=Date.now()){
    finishPuzzleRush();
    setPuzzleMessage("Time is up after the 10-second penalty. Your score: "+rushScore);
   }else{
    setPuzzleMessage("Incorrect — attempt "+attemptsUsed+" of 3 used. 10 seconds removed. Combo reset. Moving to the next puzzle…");
    loadNextRushPuzzle();
   }
  }else{
   recordCoachEvent("tactics",false,puzzle?.themes?.[0]||puzzleTheme);
   setPuzzleMessage("Not quite. Try again — look for checks, captures and threats.");
  }
  return;
 }
 if(result.status==="invalid-line"){
  if(rushActive){
   setPuzzleMessage("Skipping an invalid puzzle from the feed…");
   loadNextRushPuzzle();
  }else{
   setPuzzleMessage("This puzzle line could not be replayed safely. Please load another puzzle.");
   setPuzzle(null);
  }
  return;
 }
 recordCoachEvent("tactics",true,puzzle?.themes?.[0]||puzzleTheme);
 setPuzzleFen(result.fen);
 setPuzzleIndex(result.nextIndex);
 const bonus=rushActive?rushCorrectMove():0;
 if(result.status==="complete"){
  if(!rushActive)ratePuzzle(true);
  markTrainingDay();
  setSolved(v=>v+1);
  setDailyTasks(t=>({...t,puzzles:Math.min(10,t.puzzles+1)}));
  if(rushActive){
   const nextScore=rushScore+1;
   setRushScore(nextScore);
   setPuzzleMessage(bonus?"Puzzle solved — +"+bonus+"s time bonus. Next puzzle…":"Puzzle solved. Loading the next puzzle…");
   setPuzzleDone(true);
   loadNextRushPuzzle(nextScore);
  }else{
   setPuzzleDone(true);
   setPuzzleMessage("Correct — full solution completed. Puzzle Elo updated.");
  }
 }else{
  setPuzzleMessage(bonus?"Correct move — +"+bonus+" seconds for your combo milestone.":"Correct. Your opponent's best reply is shown; find the next move.");
 }
}useEffect(()=>{
 if(!cloudReady||!authorized)return;
 let cancelled=false;
 const syncAccountGames=async()=>{
  const collected=[];
  if(username.trim()){
   try{
    const response=await fetch("https://lichess.org/api/games/user/"+encodeURIComponent(username.trim())+"?max=100&opening=true&moves=true",{headers:{Accept:"application/x-ndjson"}});
    if(response.ok){
     const body=await response.text();
     for(const line of body.split("\n").filter(Boolean)){
      try{const g=JSON.parse(line),account=username.trim().toLowerCase(),whiteId=String(g.players?.white?.user?.id||g.players?.white?.user?.name||"").toLowerCase(),blackId=String(g.players?.black?.user?.id||g.players?.black?.user?.name||"").toLowerCase(),userColor=whiteId===account?"white":blackId===account?"black":"",result=g.winner?(g.winner==="white"?"1-0":"0-1"):"½-½",outcome=result==="½-½"?"draw":userColor?(result==="1-0"?(userColor==="white"?"win":"loss"):(userColor==="black"?"win":"loss")):"unknown";collected.push({id:g.id,white:g.players?.white?.user?.name||"Anonymous",black:g.players?.black?.user?.name||"Anonymous",whiteRating:Number(g.players?.white?.rating)||null,blackRating:Number(g.players?.black?.rating)||null,result,outcome,userColor,opening:g.opening?.name||"Unclassified",eco:g.opening?.eco||"—",date:g.createdAt?new Date(g.createdAt).toLocaleDateString():"—",url:"https://lichess.org/"+g.id,pgn:g.pgn||"",source:"Chess account",timeClass:g.speed||"other",timeControl:g.clock?g.clock.initial+"+"+g.clock.increment:"",timestamp:g.createdAt?Math.floor(g.createdAt/1000):0})}catch{}}
    }
   }catch(error){console.warn("connected chess account stats refresh unavailable",error)}
  }
  if(chessComProfile?.username){
   try{
    const archivesResponse=await fetch("https://api.chess.com/pub/player/"+encodeURIComponent(chessComProfile.username)+"/games/archives");
    if(archivesResponse.ok){
     const archives=(await archivesResponse.json()).archives||[];
     for(const url of archives.slice(-3).reverse()){
      const response=await fetch(url);if(!response.ok)continue;
      const data=await response.json();
      for(const g of (data.games||[]).slice().reverse()){
       const account=chessComProfile.username.toLowerCase(),userIsWhite=String(g.white?.username||"").toLowerCase()===account,userIsBlack=String(g.black?.username||"").toLowerCase()===account,result=g.white?.result==="win"?"1-0":g.black?.result==="win"?"0-1":"½-½",userColor=userIsWhite?"white":userIsBlack?"black":"",outcome=result==="½-½"?"draw":userIsWhite?(result==="1-0"?"win":"loss"):userIsBlack?(result==="0-1"?"win":"loss"):"unknown",eco=g.eco?g.eco.split("/").pop():"—";
       collected.push({id:"chesscom-"+(g.uuid||g.url),white:g.white?.username||"White",black:g.black?.username||"Black",whiteRating:Number(g.white?.rating)||null,blackRating:Number(g.black?.rating)||null,result,outcome,userColor,opening:g.tournament?"Tournament game":(eco!=="—"?"Opening "+eco:"Chess.com game"),eco,date:g.end_time?new Date(g.end_time*1000).toLocaleDateString():"—",url:g.url,pgn:g.pgn||"",source:"Chess.com",timeClass:g.time_class||"other",timeControl:g.time_control||"",timestamp:g.end_time||0});
      }
     }
    }
   }catch(error){console.warn("Chess.com account stats refresh unavailable",error)}
  }
  if(!cancelled&&collected.length){
   setGames(old=>{const byId=new Map(normalizeGameRatings(old).map(g=>[g.id,g]));for(const incoming of collected){const previous=byId.get(incoming.id)||{};const merged={...previous,...incoming,whiteRating:incoming.whiteRating||previous.whiteRating||ratingFromPgn(incoming.pgn||previous.pgn,"white"),blackRating:incoming.blackRating||previous.blackRating||ratingFromPgn(incoming.pgn||previous.pgn,"black")};byId.set(incoming.id,merged)}return normalizeGameRatings([...byId.values()].sort((a,b)=>(b.timestamp||0)-(a.timestamp||0)).slice(0,400))});
  }
 };
 syncAccountGames();
 return()=>{cancelled=true};
},[cloudReady,authorized,username,chessComProfile?.username]);
const coachMetrics=useMemo(()=>{
 const playable=repertoire.filter(x=>x.moves?.trim());
 const due=playable.filter(x=>!reviewSchedule[String(x.id)]||!reviewSchedule[String(x.id)].due||Date.parse(reviewSchedule[String(x.id)].due)<=Date.now());
 const completed=playable.filter(x=>(reviewSchedule[String(x.id)]?.repetitions||0)>0).length;
 const mastered=playable.filter(x=>(reviewSchedule[String(x.id)]?.repetitions||0)>=4).length;
 const weak=[...playable].sort((a,b)=>(mistakeMemory[String(b.id)]?.count||0)-(mistakeMemory[String(a.id)]?.count||0))[0]||null;
 const errors=Object.values(mistakeMemory).reduce((n,x)=>n+(Number(x.count)||0),0);
 const totalDrills=Object.values(reviewSchedule).reduce((n,x)=>n+(Number(x.repetitions)||0),0);
 const events=coachLearning.events||[],skills=["openings","tactics","endgames","middlegame","games"];
 const skillStats=skills.map(skill=>{const all=events.filter(e=>e.skill===skill),recent=all.slice(-10),prior=all.slice(-20,-10),accuracy=a=>a.length?Math.round(a.filter(e=>e.correct).length/a.length*100):null;const current=accuracy(recent),previous=accuracy(prior);return{skill,attempts:all.length,accuracy:accuracy(all),trend:current===null||previous===null?null:current-previous}});
 const weakSkill=skillStats.filter(x=>x.attempts>=3&&x.accuracy!==null).sort((a,b)=>a.accuracy-b.accuracy)[0]||null;
 const weekStart=new Date();weekStart.setHours(0,0,0,0);weekStart.setDate(weekStart.getDate()-((weekStart.getDay()+6)%7));
 const weekReviewCount=Object.entries(gameReviewDays).reduce((n,[key,count])=>n+(new Date(key+"T00:00:00")>=weekStart?Number(count)||0:0),0);
 const xp=solved*10+totalDrills*25+games.length*5+activeDays.length*5+Object.values(gameReviewDays).reduce((n,x)=>n+(Number(x)||0),0)*20+events.length*2;
 const level=Math.floor(xp/500)+1,levelProgress=xp%500;
 const achievements=[{name:"First tactics",detail:"Solve your first puzzle",earned:solved>=1,progress:Math.min(solved,1)+"/1"},{name:"Tactical learner",detail:"Solve 50 puzzles",earned:solved>=50,progress:Math.min(solved,50)+"/50"},{name:"Opening student",detail:"Complete 5 repertoire reviews",earned:totalDrills>=5,progress:Math.min(totalDrills,5)+"/5"},{name:"Opening specialist",detail:"Master 10 repertoire lines",earned:mastered>=10,progress:Math.min(mastered,10)+"/10"},{name:"Consistent",detail:"Train on 7 different days",earned:activeDays.length>=7,progress:Math.min(activeDays.length,7)+"/7"},{name:"Game analyst",detail:"Sync 25 games",earned:games.length>=25,progress:Math.min(games.length,25)+"/25"}];
 let recommendation;
 if(weakSkill?.skill==="openings"||(!weakSkill&&due.length))recommendation={title:"Strengthen your opening recall",body:weak?.name?"Your repertoire mistake log highlights "+weak.name+". Review a due line without hints.":due.length+" saved lines are due for spaced repetition.",action:"Start opening training",go:()=>setPage("opening-study")};
 else if(weakSkill?.skill==="tactics")recommendation={title:"Improve tactical calculation",body:"Your recorded puzzle attempts show tactics are currently your weakest measured area. Calculate forcing moves before choosing.",action:"Start puzzle training",go:()=>setPage("puzzles")};
 else if(weakSkill?.skill==="endgames")recommendation={title:"Build endgame technique",body:"Your endgame exercises show room to improve. Focus on king activity and pawn play.",action:"Train endgames",go:()=>{setPage("endgames");if(!endgamePuzzle)loadEndgamePuzzle()}};
 else if(weakSkill?.skill==="middlegame")recommendation={title:"Improve middlegame decisions",body:"Your game reviews show recurring middlegame inaccuracies. Study pawn breaks and piece activity.",action:"Study middlegame plans",go:()=>setPage("middlegame")};
 else if(due.length)recommendation={title:"Keep your repertoire fresh",body:due.length+" lines are due for review.",action:"Start opening training",go:()=>setPage("opening-study")};
 else if(games.length)recommendation={title:"Review a recent game",body:"Your measured skills look balanced. Review a recent game to discover the next opportunity.",action:"Open game review",go:()=>setPage("games")};
 else recommendation={title:"Build your training baseline",body:"Complete puzzles, opening drills and game reviews. The Coach will use those results to identify your real weaknesses.",action:"Start puzzle training",go:()=>setPage("puzzles")};
 return{playable,due,completed,mastered,weak,errors,totalDrills,weekReviewCount,xp,level,levelProgress,achievements,skillStats,recommendation,eventCount:events.length,recentEvents:events.slice(-8).reverse()};
},[repertoire,reviewSchedule,mistakeMemory,solved,games.length,activeDays,gameReviewDays,coachLearning]);
const advancedStats=useMemo(()=>{
 const rows=games.map(game=>({...game,outcome:getUserGameOutcome(game,username,chessComUsername),timeGroup:getGameTimeClass(game)}));
 const known=rows.filter(g=>["win","draw","loss"].includes(g.outcome));
 const wins=known.filter(g=>g.outcome==="win").length,draws=known.filter(g=>g.outcome==="draw").length,losses=known.filter(g=>g.outcome==="loss").length;
 const pct=n=>known.length?Math.round(n/known.length*100):0;
 const colourOf=g=>{const c=String(g.userColor||"").toLowerCase();if(c==="white"||c==="black")return c;const account=String((g.source==="Chess.com"?chessComUsername:username)||"").toLowerCase();if(account&&String(g.white||"").toLowerCase()===account)return"white";if(account&&String(g.black||"").toLowerCase()===account)return"black";return"unknown"};
 const groups=(key)=>["bullet","blitz","rapid","classical","other"].map(name=>{const list=known.filter(g=>g[key]===name);return{name,games:list.length,wins:list.filter(g=>g.outcome==="win").length,draws:list.filter(g=>g.outcome==="draw").length,losses:list.filter(g=>g.outcome==="loss").length,winRate:list.length?Math.round(list.filter(g=>g.outcome==="win").length/list.length*100):0}}).filter(x=>x.games);
 const openings={};known.forEach(g=>{const name=String(g.opening||"Unknown opening").trim()||"Unknown opening";openings[name]??={name,games:0,wins:0,draws:0,losses:0};openings[name].games++;openings[name][g.outcome+"s"]++});
 const bestOpenings=Object.values(openings).filter(x=>x.games>=2).sort((a,b)=>(b.wins/b.games)-(a.wins/a.games)||b.games-a.games).slice(0,6);
 const colours=["white","black"].map(name=>{const list=known.filter(g=>colourOf(g)===name);return{name,games:list.length,wins:list.filter(g=>g.outcome==="win").length,draws:list.filter(g=>g.outcome==="draw").length,losses:list.filter(g=>g.outcome==="loss").length,winRate:list.length?Math.round(list.filter(g=>g.outcome==="win").length/list.length*100):0}});
 const totalMoves=rows.reduce((n,g)=>{if(!g.pgn)return n;try{const c=new Chess();c.loadPgn(g.pgn);return n+c.history().length}catch{return n}},0);
 return{total:rows.length,known:known.length,wins,draws,losses,winRate:pct(wins),drawRate:pct(draws),lossRate:pct(losses),byTime:groups("timeGroup"),colours,bestOpenings,totalMoves,withPgn:rows.filter(g=>g.pgn).length};
},[games,username,chessComUsername]);
const personalInsights=useMemo(()=>{
 const known=games.map(g=>({...g,outcome:getUserGameOutcome(g,username,chessComUsername),timeGroup:getGameTimeClass(g)})).filter(g=>["win","draw","loss"].includes(g.outcome)).sort((a,b)=>(b.timestamp||0)-(a.timestamp||0));
 const out=[];
 if(known.length>=5){
  const recent=known.slice(0,10),recentWins=recent.filter(g=>g.outcome==="win").length,recentRate=Math.round(recentWins/recent.length*100);
  out.push({icon:"📈",title:"Recent form",value:recentRate+"% win rate",body:"You won "+recentWins+" of your last "+recent.length+" games with a known result.",tip:recentRate>=60?"Your recent results are strong. Keep the same pre-move blunder check.":recentRate<35?"Prioritise steady development and checking your opponent's forcing replies.":"Focus on converting equal positions and reducing avoidable errors."});
 }
 const timeGroups=advancedStats.byTime.filter(x=>x.games>=5).sort((a,b)=>b.winRate-a.winRate);
 if(timeGroups.length>=2){const best=timeGroups[0],weak=timeGroups[timeGroups.length-1];if(best.name!==weak.name)out.push({icon:"⏱️",title:"Your time-control pattern",value:best.name+" is strongest",body:best.winRate+"% wins across "+best.games+" "+best.name+" games, compared with "+weak.winRate+"% in "+weak.name+".",tip:"Use your stronger format for confidence, and practise "+weak.name+" with a deliberate time-management routine."})}
 const white=advancedStats.colours.find(x=>x.name==="white"),black=advancedStats.colours.find(x=>x.name==="black");
 if(white?.games>=5&&black?.games>=5&&Math.abs(white.winRate-black.winRate)>=12){const better=white.winRate>black.winRate?white:black,worse=better.name==="white"?black:white;out.push({icon:"♟️",title:"Colour balance",value:better.name+" performs better",body:better.winRate+"% wins as "+better.name+" versus "+worse.winRate+"% as "+worse.name+".",tip:"Review your opening choices and typical middlegame plans with "+worse.name+" to look for a repeatable difference."})}
 const openingRows=Object.values(known.reduce((acc,g)=>{const n=String(g.opening||"").trim();if(!n||n==="Unclassified"||n==="Unknown opening")return acc;acc[n]??={name:n,games:0,wins:0};acc[n].games++;if(g.outcome==="win")acc[n].wins++;return acc},{})).filter(x=>x.games>=3).sort((a,b)=>b.wins/b.games-a.wins/a.games);
 if(openingRows.length){const top=openingRows[0],bottom=openingRows[openingRows.length-1];out.push({icon:"♜",title:"Opening comfort zone",value:top.name,body:Math.round(top.wins/top.games*100)+"% wins in "+top.games+" games. "+(bottom.name!==top.name?"Your lowest win-rate opening with enough games is "+bottom.name+".":"") ,tip:"Keep this opening in your repertoire, and review the first point where your "+(bottom.name!==top.name?bottom.name:"opening lines")+" games tend to leave preparation."})}
 const lastDate=known.find(g=>g.timestamp)?.timestamp;
 if(lastDate){const days=Math.floor((Date.now()-lastDate*1000)/86400000);if(days>=0)out.push({icon:"🗓️",title:"Account activity",value:days===0?"Played today":days===1?"Last game yesterday":days+" days since last game",body:"Based on the most recent game available from your linked account.",tip:"Short, consistent sessions with a quick review of one critical position can help turn games into learning."})}
 if(!out.length)out.push({icon:"✨",title:"Your insight report is getting ready",value:known.length+" games with known results",body:"More personal patterns become reliable after at least five games, with several games in each category.",tip:"Keep your Chess.com or your other chess account account linked. Insights update as new public games become available."});
 return out;
},[games,username,chessComUsername,advancedStats]);

const personalOpeningRepertoire=useMemo(()=>{
 const groups=new Map();
 for(const game of games){
  if(!game.pgn)continue;
  const side=String(game.userColor||"").toLowerCase();
  if(side!=="white"&&side!=="black")continue;
  try{
   const source=new Chess();source.loadPgn(game.pgn);
   const history=source.history({verbose:true});
   if(history.length<6)continue;
   const lineGame=new Chess();
   for(const move of history.slice(0,14))if(!lineGame.move({from:move.from,to:move.to,promotion:move.promotion||"q"}))break;
   const moves=lineGame.history();
   if(moves.length<6)continue;
   const headers=source.getHeaders();
   let opening=String(headers.Opening||game.opening||"").trim();
   if(!opening||opening==="Unclassified"||opening==="Unknown opening")opening=headers.ECO||game.eco||"Your played opening";
   if(opening.startsWith("Opening ")&&(headers.ECO||game.eco)&&opening==="Opening "+(headers.ECO||game.eco))opening="ECO "+(headers.ECO||game.eco);
   const key=side+"|"+opening;
   const outcome=getUserGameOutcome(game,username,chessComUsername);
   if(!groups.has(key))groups.set(key,{side,opening,eco:headers.ECO||game.eco||"—",games:0,wins:0,draws:0,losses:0,lines:new Map()});
   const row=groups.get(key);row.games++;
   if(outcome==="win")row.wins++;else if(outcome==="draw")row.draws++;else if(outcome==="loss")row.losses++;
   const lineKey=moves.join(" ");
   if(!row.lines.has(lineKey))row.lines.set(lineKey,{id:"personal-line-"+row.lines.size+"-"+lineKey.slice(0,18),name:"Variation "+(row.lines.size+1),moves:lineGame.pgn(),line:lineKey,games:0,wins:0,draws:0,losses:0,colour:side==="white"?"White":"Black",eco:headers.ECO||game.eco||"—"});
   const line=row.lines.get(lineKey);line.games++;
   if(outcome==="win")line.wins++;else if(outcome==="draw")line.draws++;else if(outcome==="loss")line.losses++;
  }catch{}
 }
 return [...groups.values()].map((row,i)=>({ ...row,id:"personal-opening-"+row.side+"-"+i,colour:row.side==="white"?"White":"Black",lines:[...row.lines.values()].sort((a,b)=>b.games-a.games).map((line,index)=>({...line,name:"Variation "+(index+1)})),winRate:row.games?Math.round(row.wins/row.games*100):0}))
  .sort((a,b)=>b.games-a.games||b.winRate-a.winRate)
  .reduce((acc,row)=>{const count=acc.filter(x=>x.colour===row.colour).length;if(count<12)acc.push(row);return acc},[]);
},[games,username,chessComUsername]);

const title=page==="puzzle-solve"?"Unlimited puzzles":page==="game-analysis"?"Game analysis":nav.find(x=>x[0]===page)?.[1]||"Overview";
const importedShownGames=games.filter(g=>(g.opening+" "+g.white+" "+g.black).toLowerCase().includes(query.toLowerCase())&&(timeFilter==="All"||getGameTimeClass(g)===timeFilter)).slice().sort((a,b)=>(b.timestamp||0)-(a.timestamp||0));const siteShownGames=siteGames.filter(g=>(g.opening+" "+g.white+" "+g.black).toLowerCase().includes(query.toLowerCase())&&(timeFilter==="All"||getGameTimeClass(g)===timeFilter)).slice().sort((a,b)=>(b.timestamp||0)-(a.timestamp||0));const shownGames=gameArchiveTab==="site"?siteShownGames:importedShownGames;const recentGames=games.slice().sort((a,b)=>(b.timestamp||0)-(a.timestamp||0)).slice(0,5);
const reviewData=useMemo(()=>{if(!selectedGame?.pgn)return null;try{const replay=new Chess();replay.loadPgn(selectedGame.pgn);const history=replay.history({verbose:true});const positions=history.length?[history[0].before]:[replay.fen()];for(const m of history)positions.push(m.after);return{history,positions,headers:replay.getHeaders(),finalFen:replay.fen()}}catch{return null}},[selectedGame]);
// Close transient dialogs whenever the user navigates to another workspace section.
useEffect(()=>{setAddOpen(false);setLinePlayback(null);setLinePlaybackIndex(0);setLinePlaybackPlaying(false);if(page!=="opening-drill"){setDrill(null);setDrillQueue([]);setDrillQueueIndex(0);setDrillHint(false)}},[page]);
if(!authReady)return <div className="mw-auth-screen"><div className="mw-auth-card"><div className="mw-auth-mark">ZH</div><h1>ZeroHeroChess</h1><p>Getting the chess arena ready…</p></div></div>;
// Public pages stay accessible to signed-out visitors, anonymous guests and regular members. Admin-only controls are gated individually through `authorized`.
async function runBlunderReplay(){
 const linkedSources=[...(chessComProfile?["Chess.com"]:[]),...(username.trim()?["Chess account"]:[])];
 if(!linkedSources.length){flash("Link your Chess.com or your other chess account account in My games first.");return}
 const latest=games.filter(g=>{if(!linkedSources.includes(g.source)||!g.pgn)return false;const account=String(g.source==="Chess.com"?(chessComProfile?.username||chessComUsername):(username)||"").trim().toLowerCase();return !!account&&([g.white,g.black].some(player=>String(player||"").trim().toLowerCase()===account))}).slice().sort((a,b)=>(b.timestamp||0)-(a.timestamp||0)).slice(0,10);
 if(!latest.length){flash("No games are available from your linked account yet. Open My games and sync your public game history.");return}
 const parsed=[];
 for(const game of latest){try{const replay=new Chess();replay.loadPgn(game.pgn);const history=replay.history({verbose:true});if(!history.length)continue;const positions=[START],cursor=new Chess();for(const move of history){cursor.move({from:move.from,to:move.to,promotion:move.promotion||"q"});positions.push(cursor.fen())}parsed.push({game,history,positions})}catch{}}
 if(!parsed.length){flash("The latest linked games did not contain readable PGN moves. Sync the games again from My games.");return}
 const offsets=[];let flatPositions=[];for(const item of parsed){offsets.push(flatPositions.length);flatPositions=flatPositions.concat(item.positions)}
 setBlunderBusy(true);setBlunderReport(null);setBlunderProgress(0);setBlunderExerciseIndex(0);setBlunderSolved(false);setBlunderFeedback("");
 try{
  const result=await runStockfish19Review({positions:flatPositions},done=>setBlunderProgress(done),1200,14);
  const findings=[];
  parsed.forEach((item,gameIndex)=>{const offset=offsets[gameIndex],length=item.history.length;item.history.forEach((move,i)=>{
   const before=result.evaluations[offset+i],after=result.evaluations[offset+i+1];if(!before||!after||before.score===null||after.score===null||!before.bestMove)return;
   const gain=move.color==="w"?after.score-before.score:before.score-after.score,loss=Math.max(0,-gain);
   const kind=loss>=2?"Blunder":loss>=1?"Mistake":loss>=.5?"Inaccuracy":null;if(!kind)return;
   findings.push({id:item.game.id+"-"+(i+1),game:item.game,ply:i+1,move:move.san,color:move.color,kind,loss,bestMove:before.bestMove,bestLine:before.pv||[],fen:item.positions[i],phase:i/Math.max(1,length)<.22?"Opening":i/Math.max(1,length)<.76?"Middlegame":"Endgame"});
  })});
  const counts={Blunder:findings.filter(x=>x.kind==="Blunder").length,Mistake:findings.filter(x=>x.kind==="Mistake").length,Inaccuracy:findings.filter(x=>x.kind==="Inaccuracy").length};
  const phaseCounts={Opening:0,Middlegame:0,Endgame:0};findings.forEach(x=>phaseCounts[x.phase]++);
  const focusPhase=Object.entries(phaseCounts).sort((a,b)=>b[1]-a[1])[0];
  const report={gamesAnalyzed:parsed.length,requestedGames:latest.length,findings:findings.sort((a,b)=>(b.game.timestamp||0)-(a.game.timestamp||0)||a.ply-b.ply),counts,phaseCounts,focusPhase:focusPhase?.[1]?focusPhase[0]:"No clear phase pattern",engine:"Stockfish 19 Lite · depth 14",limited:result.limited,evaluated:result.total};
  setBlunderReport(report);
  if(findings.length){setBlunderExerciseFen(findings[0].fen);setBlunderFeedback("Find the best move in this position. The engine's answer is hidden.");}else setBlunderFeedback("No inaccuracies, mistakes or blunders were detected in the evaluated moves.");
 }catch(error){flash("Blunder Replay analysis failed: "+(error?.message||"Unknown engine error"))}finally{setBlunderBusy(false)}
}
function attemptBlunderMove(from,to){
 const item=blunderReport?.findings?.[blunderExerciseIndex];if(!item||blunderSolved)return;
 const game=new Chess(blunderExerciseFen);let move=null;try{move=game.move({from,to,promotion:"q"})}catch{}
 if(!move){setBlunderFeedback("That move is not legal. Try another move.");return}
 const uci=move.from+move.to+(move.promotion||"");
 if(uci===item.bestMove){setBlunderExerciseFen(game.fen());setBlunderSolved(true);setBlunderFeedback("Correct — you found Stockfish's top move. Compare it with the move played in your game: "+item.move+".");}
 else setBlunderFeedback("Not the strongest move. Try again and check your opponent's forcing replies. The position has not changed.");
}
function loadBlunderExercise(index){
 const item=blunderReport?.findings?.[index];if(!item)return;
 setBlunderExerciseIndex(index);setBlunderExerciseFen(item.fen);setBlunderSolved(false);setBlunderFeedback("Find the best move in this position. The engine's answer is hidden.");
}
async function selectReviewPosition(position,focusMove=position){setReviewPly(Math.max(0,Math.min(reviewData?.history?.length||0,position)));setReviewSelectedMovePly(focusMove||null)}
async function runGameReview(){
 if(!reviewData?.positions?.length)return;
 setReviewBusy(true);setReviewAnalysis(null);setReviewProgress(0);
 try{
  const result=await runLichessCloudReview(reviewData,(done)=>setReviewProgress(done));
  const evaluations=result.evaluations;
  const findings=reviewData.history.map((move,i)=>{
   const before=evaluations[i],after=evaluations[i+1];
   if(!before||!after||before.score===null||after.score===null)return{ply:i+1,move:move.san,kind:"Not evaluated",loss:null,winLoss:null,accuracy:null,bestMove:before?.bestMove||null,bestLine:before?.pv||[],source:before?.source||null};
   const whiteMove=i%2===0,moverSign=whiteMove?1:-1;
   const beforeMover=before.score*moverSign,afterMover=after.score*moverSign;
   const winBefore=lichessWinPercentFromCp(beforeMover*100),winAfter=lichessWinPercentFromCp(afterMover*100);
   const winLoss=Math.max(0,winBefore-winAfter);
   const loss=Math.max(0,beforeMover-afterMover);
   const playedMove=move.from+move.to+(move.promotion||"");
   const kind=winLoss>=30?"Blunder":winLoss>=20?"Mistake":winLoss>=10?"Inaccuracy":playedMove===before.bestMove?"Best move":"Good move";
   return{ply:i+1,move:move.san,kind,loss,winLoss,winBefore,winAfter,accuracy:lichessMoveAccuracy(winLoss),bestMove:before.bestMove,bestLine:before.pv||[],depth:Math.min(before.depth||0,after.depth||0),source:before.source||after.source||"Stockfish"};
  });
  const phaseFor=ply=>{const ratio=ply/Math.max(1,reviewData.history.length);return ratio<.22?"Opening":ratio<.76?"Middlegame":"Endgame"};
  findings.forEach(f=>recordCoachEvent(phaseFor(f.ply)==="Opening"?"openings":phaseFor(f.ply)==="Endgame"?"endgames":"middlegame",false,f.kind+" · "+f.move));
  recordCoachEvent("games",true,selectedGame?.opening||"Game review");
  const accuracy={white:getEstimatedGameAccuracy(findings,"white"),black:getEstimatedGameAccuracy(findings,"black"),method:"Lichess win% model"};
  setGames(old=>old.map(game=>game.id===selectedGame.id?{...game,accuracy}:game));
  setReviewAnalysis({findings,evaluations,evaluated:evaluations.filter(Boolean).length,total:result.total,limited:result.limited,cloudEvaluated:result.cloudEvaluated,localEvaluated:result.localEvaluated,engineError:result.engineError,engine:"Lichess Cloud + Stockfish 19 Lite · Lichess win% judgements"});
  const reviewDate=new Date(),reviewKey=[reviewDate.getFullYear(),String(reviewDate.getMonth()+1).padStart(2,"0"),String(reviewDate.getDate()).padStart(2,"0")].join("-");
  setGameReviewDays(old=>({...old,[reviewKey]:(old[reviewKey]||0)+1}));markTrainingDay();
 }catch(error){flash("Game review failed: "+(error?.message||"Unknown engine error"))}
 finally{setReviewBusy(false)}
}
const stat=[["Imported games",games.length,Activity],["Repertoire lines",repertoire.length,BookOpen],["Puzzles solved",solved,Target],["Training target","2200+",Trophy]];
const dateKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");const todayKey=dateKey(new Date());const weekDates=Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()-((d.getDay()+6)%7)+i);return{key:dateKey(d),label:["M","T","W","T","F","S","S"][i]}});const activeWeekCount=weekDates.filter(d=>activeDays.includes(d.key)).length;let streakCursor=new Date();if(!activeDays.includes(dateKey(streakCursor)))streakCursor.setDate(streakCursor.getDate()-1);let currentStreak=0;while(activeDays.includes(dateKey(streakCursor))&&currentStreak<120){currentStreak++;streakCursor.setDate(streakCursor.getDate()-1)}
const savedLibraryIds=new Set(repertoire.map(item=>item.id));
const filteredPracticeLines=openingVariationLines.filter(line=>openingLineMode==="all"||(openingLineMode==="practical"&&!line.tactical)||(openingLineMode==="attacking"&&line.tactical));
const filteredOpeningLibrary=OPENING_LIBRARY.filter(item=>{
 const matchesCategory=openingCategory==="All"||item.category===openingCategory;
 const matchesSide=openingSide==="All"||item.side===openingSide;
 const matchesSearch=(item.name+" "+item.eco+" "+item.description+" "+item.tag).toLowerCase().includes(openingSearch.trim().toLowerCase());
 const isSaved=repertoire.some(saved=>saved.id==="library-"+item.id||saved.id.startsWith("library-"+item.id+"-"));
 return matchesCategory&&matchesSide&&matchesSearch&&(!openingSavedOnly||isSaved);
}).sort((a,b)=>openingSort==="eco"?a.eco.localeCompare(b.eco)||a.name.localeCompare(b.name):a.name.localeCompare(b.name));
const exerciseOpeningLibrary=OPENING_LIBRARY.filter(item=>repertoire.some(saved=>saved.id==="library-"+item.id||saved.id.startsWith("library-"+item.id+"-"))).filter(item=>(openingSide==="All"||openingSide===item.side)&&(item.name+" "+item.eco+" "+item.description).toLowerCase().includes(openingSearch.trim().toLowerCase())).sort((a,b)=>openingSort==="eco"?a.eco.localeCompare(b.eco)||a.name.localeCompare(b.name):a.name.localeCompare(b.name));
const openingVariationGroups={crushing:[],advantage:[]};openingVariations.forEach((v,i)=>{const evaluation=openingEngineResults[v.key];if(!evaluation||!Number.isFinite(evaluation.score))return;openingVariationGroups[evaluation.score>=2?"crushing":"advantage"].push({v,i,evaluation})});
const boardColors=boardPreset==="custom"?[customLight,customDark,customFrame]:(BOARD_PRESETS[boardPreset]||BOARD_PRESETS.green);
return <div className={"app-shell "+(sidebarCollapsed?"sidebar-collapsed ":"")+(page!=="home"?"non-home-page ":"")+"anime-theme-"+visualTheme+" piece-style-"+pieceStyle+(customBackgroundActive?" custom-background-active":"")+(page==="opening-drill"?" opening-drill-mode":"")} style={{"--board-light":boardColors[0],"--board-dark":boardColors[1],"--board-frame":boardColors[2],"--custom-page-bg":customBackground,"--custom-page-bg-image":customBackgroundImage?`url("${customBackgroundImage}")`:"none"}}><aside className={"sidebar "+(mobile?"sidebar-open":"")}><div className="brand"><div className="brand-mark"><Crown/></div><div><b>ZEROHERO<span>CHESS</span></b><small>PLAY · TRAIN · COMPETE</small></div><button className="mobile-close" onClick={()=>setMobile(false)}><X/></button></div><div className="player-card"><div className="player-avatar"><Crown size={18}/></div><div><b>Your chess workspace</b><small>One place to play and improve</small></div></div><div className="mw-sidebar-groups">{[
["HOME",["home"]],
["COMPETE",["online-play","ranked","world-championship","friends","watch"]],
["COMMUNITY",["community"]],
["STUDY & TRAIN",["openings","repertoire","explorer","opening-study","puzzles","endgames","middlegame","blunder-replay","games"]],
["IMPROVE",["coach-hub","training-calendar","progress"]],
["ACCOUNT",["profile","settings"]]
].map(([group,ids])=>{const items=nav.filter(([id])=>ids.includes(id)&&(!workspaceNavHidden.includes(id)||id==="watch")).sort((a,b)=>{const ai=workspaceNavOrder.indexOf(a[0]),bi=workspaceNavOrder.indexOf(b[0]);return(ai<0?999:ai)-(bi<0?999:bi)});return items.length>0?<section className="mw-sidebar-group" key={group}><small>{group}</small>{items.map(([id,label,Icon])=><button key={id} className={[page===id?"nav-active":"",coachGuideTarget===id&&page!==id?"coach-guide-target":""].filter(Boolean).join(" ")} aria-current={page===id?"page":undefined} onClick={()=>{setCoachGuideTarget("");if(id==="openings")goToOpeningLibrary();else setPage(id);setMobile(false);if(id==="endgames"&&!endgamePuzzle)loadEndgamePuzzle();if(id==="middlegame"&&!middlePlanData)loadMiddlePlan(middlePlanId);}}><Icon size={18}/><span>{label}</span>{coachGuideTarget===id&&page!==id&&<span className="coach-guide-hint">COACH SUGGESTS</span>}{id==="puzzles"&&<span className="nav-tag">DAILY</span>}{id==="community"&&communityNewCount>0&&<span className="nav-tag">{communityNewCount>99?"99+":communityNewCount+" NEW"}</span>}</button>)}</section>:null})}</div><div className="sidebar-bottom"><section className="mw-sidebar-coach"><small><Brain size={12}/> COACH FOCUS</small><b>{coachMetrics.recommendation.title}</b><button onClick={coachMetrics.recommendation.go}>{coachMetrics.recommendation.action}<ArrowRight size={13}/></button></section><div className="source-card"><small>DATA SOURCES</small><p><i/> Lichess public API <b>Available</b></p><p><i className={chessComProfile?"":"muted-dot"}/> Chess.com <b>{chessComProfile?"Connected":"Not connected"}</b></p><button onClick={()=>setPage("games")}>Import your games <ArrowRight size={14}/></button></div>{authSession?.user&&!authSession.user.is_anonymous?<button className="mw-signout" onClick={signOut}>Sign out</button>:<button className="mw-signout mw-account-login-button" onClick={()=>{setAuthMode("signin");setAuthMessage("");setShowAccountModal(true)}}>Log in / Create account</button>}<small className="privacy"><ShieldCheck size={14}/> {authSession?.user?.is_anonymous?"Guest session · Casual games only":authorized?"Administrator session · cloud backup enabled":authSession?.user?"Member session · account features enabled":"Public visitor · local data on this device"}</small></div></aside><main className="main-area"><header className="topbar"><button className="sidebar-toggle" onClick={()=>{setSidebarCollapsed(v=>{storageSet("mw-sidebar-collapsed",String(!v));return !v})}} aria-label={sidebarCollapsed?"Expand navigation":"Collapse navigation"} title={sidebarCollapsed?"Expand navigation":"Collapse navigation"}>{sidebarCollapsed?<PanelLeftOpen size={19}/>:<PanelLeftClose size={19}/>}</button><button className="hamburger" onClick={()=>setMobile(true)}><Menu/></button><div className="breadcrumbs">ZEROHEROCHESS <ChevronRight size={14}/><b>{title}</b></div>{page==="home"&&<nav className="miracle-top-links"><button onClick={()=>setPage("settings")}><SettingsIcon size={17}/>Settings</button><button onClick={()=>setPage("explorer")}><BarChart3 size={17}/>Analysis</button><button onClick={goToOpeningLibrary}><BookOpen size={17}/>Openings</button></nav>}<div className="top-actions"><span className="mw-header-context">YOUR PERSONAL CHESS HQ</span>{accountVerified?<><span className="mw-cloud-status" title="Personal cloud workspace sync">{cloudSyncStatus}</span><button type="button" className="mw-admin-login-icon" aria-label="Sign out" title="Sign out" onClick={signOut}><ShieldCheck size={18}/></button></>:<button type="button" className="mw-admin-login-icon" aria-label="Log in or create account" title="Log in or create account" onClick={()=>{setAuthMode("signin");setAuthMessage("");setShowAccountModal(true)}}><ShieldCheck size={18}/></button>}</div></header><div className={"page-content page-content-"+page}>{notice&&<div className="notice"><ShieldCheck size={17}/>{notice}<button onClick={()=>setNotice("")}><X size={15}/></button></div>}
{page==="home"&&<>{showTourWelcome&&<section className="mw-tour-welcome"><div className="mw-tour-welcome-icon"><Crown size={28}/></div><div className="mw-tour-welcome-copy"><small>WELCOME TO ZEROHEROCHESS</small><h2>Your chess journey starts here.</h2><p>Play, train, explore openings and review your games. Take a quick guided tour of the Workspace to see where everything lives.</p></div><div className="mw-tour-welcome-actions"><button type="button" className="mw-tour-start" onClick={beginWorkspaceTour}>Take a tour <ArrowRight size={16}/></button><button type="button" className="mw-tour-skip" onClick={()=>{setShowTourWelcome(false);storageSet("mw-workspace-tour-welcome-seen","true")}}>I’ll explore myself</button></div></section>}<section className="mw-home-hero">
<div className="mw-home-eyebrow"><span className="mw-home-live"/> ZEROHEROCHESS <span>·</span> COMPETE. CLIMB. MASTER.</div>
<div className="mw-home-content">
<div className="mw-home-copy">
<div className="mw-home-wordmark"><Crown size={30}/><span>ZeroHeroChess</span></div>
<p className="mw-home-kicker">YOUR NEXT LEVEL STARTS HERE</p>
<h1>ELEVATE YOUR GAME.<br/><em>PROVE YOUR PLACE.</em></h1>
<p className="mw-home-description">Play, train, analyse and compete — everything you need to take your chess further, all in one place.</p>
<div className="mw-home-actions"><button className="mw-home-primary" onClick={()=>{setPage("online-play");setMobile(false);window.scrollTo({top:0,behavior:"smooth"})}}>Explore Workspace <ArrowRight size={17}/></button></div>
<div className="mw-home-feature-points"><span><Activity size={15}/> PLAY LIVE</span><span><BookOpen size={15}/> BUILD YOUR REPERTOIRE</span><span><Target size={15}/> TRAIN SMARTER</span></div>
</div>
<div className="mw-home-hero-art" aria-hidden="true"><div className="mw-home-art-orbit"/><div className="mw-home-art-board"><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/></div><div className="mw-home-art-piece">♞</div><div className="mw-home-art-caption">THINK AHEAD <span>·</span> PLAY BOLD</div></div>
</div></section>
<section className="zh-home-topics" id="zh-home-topics" aria-label="All ZeroHeroChess pages">
<div className="zh-home-topics-heading"><div><small>YOUR CHESS WORKSPACE</small><h2>Choose where you want to go.</h2></div><div className="zh-carousel-controls"><p>Swipe or drag to explore all pages.</p><button type="button" aria-label="Scroll pages left" onClick={()=>document.getElementById("zh-topic-carousel")?.scrollBy({left:-380,behavior:"smooth"})}>‹</button><button type="button" aria-label="Scroll pages right" onClick={()=>document.getElementById("zh-topic-carousel")?.scrollBy({left:380,behavior:"smooth"})}>›</button></div></div>
{homepageImageNotice&&authorized&&<div className="zh-home-image-notice" role="status">{homepageImageNotice}<button type="button" onClick={()=>setHomepageImageNotice("")} aria-label="Dismiss">×</button></div>}<div className="zh-topic-carousel" id="zh-topic-carousel" tabIndex="0" aria-label="Swipeable page cards">
{nav.filter(([id])=>id!=="home").map(([id,label,Icon],index)=>{const group=["online-play","ranked","world-championship","friends"].includes(id)?"play":["openings","repertoire","opening-study","puzzles","endgames","middlegame"].includes(id)?"train":["explorer","games","blunder-replay","progress"].includes(id)?"analyse":"connect";const image=homepageImages[id]?.public_url;return <div className={"zh-topic-card-wrap zh-topic-"+group} key={id}><button type="button" className={"zh-topic-card zh-topic-"+group+" zh-topic-page-"+id} onClick={()=>id==="openings"?goToOpeningLibrary():setPage(id)}><span className="zh-topic-card-image" aria-hidden="true" style={image?{backgroundImage:"url("+JSON.stringify(image)+")",backgroundSize:"cover",backgroundPosition:"center"}:undefined}/><span className="zh-topic-card-shade"/><span className="zh-topic-card-icon" aria-hidden="true"><Icon size={31} strokeWidth={1.7}/></span><span className="zh-topic-card-content"><small>{String(index+1).padStart(2,"0")} · {group.toUpperCase()}</small><b>{label}</b><span>{({"online-play":"Find opponents and play live chess.","ranked":"Climb the ladder in every time control.","world-championship":"Join chess competitions and tournaments.","friends":"Connect and challenge other players.","openings":"Discover openings and their variations.","repertoire":"Organise your selected openings and variations.","playing-style":"Explore the openings and lines you play in your own games.","explorer":"Explore opening moves and master games.","opening-study":"Train your repertoire on the board.","puzzles":"Sharpen tactics and calculation.","endgames":"Practise essential endgame positions.","middlegame":"Understand plans and positional ideas.","games":"Browse and review your games.","blunder-replay":"Revisit critical mistakes and learn from them.","coach-hub":"Get guidance from Coach Zero.","training-calendar":"Organise your chess practice.","progress":"Track your training journey.","settings":"Customise your chess workspace.","profile":"View your player profile."})[id]||"Explore this part of your chess workspace."}</span><em>Open {label} <ArrowRight/></em></span></button>{authorized&&<><input id={"zh-home-image-"+id} className="zh-home-image-input" type="file" accept="image/*" onChange={event=>uploadHomepageSectionImage(id,event.target.files?.[0],event.target)}/><label className="zh-home-image-edit" htmlFor={"zh-home-image-"+id} title={"Change "+label+" image"} onClick={event=>event.stopPropagation()}>{homepageImageBusy===id?<RefreshCw size={15} className="zh-home-image-spin"/>:<Plus size={16}/>}<span>{homepageImageBusy===id?"Uploading":"Change image"}</span></label></>}</div>})}
</div><div className="zh-carousel-hint"><span>←</span> DRAG OR SWIPE <span>→</span></div>
</section></>}
{page==="openings"&&<div className="mw-opening-library">
 <Heading eyebrow="ZEROHERO OPENING DATABASE" title="Opening library" description="Discover openings, compare their master-game continuations and build a repertoire you can actually practise."/>
 <div className="opening-library-tools">
  <div className="searchbox"><Search size={16}/><input value={openingSearch} onChange={e=>setOpeningSearch(e.target.value)} placeholder="Search opening, ECO code or idea…"/></div>
  <div className="toolbar">{["All","Open Game","Semi-Open","Closed Game","Indian Defence","Flank Opening"].map(category=><button key={category} className={openingCategory===category?"chip active":"chip"} onClick={()=>setOpeningCategory(category)}>{category}</button>)}</div>
 </div>
 {!selectedOpening&&<>
  <section className="opening-library-controls">
   <div className="opening-library-sides"><span>PLAY AS</span>{["All","White","Black"].map(side=><button key={side} className={openingSide===side?"chip active":"chip"} onClick={()=>setOpeningSide(side)}>{side}</button>)}</div>
   <div className="opening-library-sort"><label htmlFor="opening-sort">SORT BY</label><select id="opening-sort" value={openingSort} onChange={e=>setOpeningSort(e.target.value)}><option value="name">Name A–Z</option><option value="eco">ECO code</option></select></div>
   <button className={openingSavedOnly?"chip active":"chip"} onClick={()=>setOpeningSavedOnly(v=>!v)}><BookOpen size={13}/>{openingSavedOnly?"Showing saved":"Saved openings"}</button>
   <span className="opening-library-count">{filteredOpeningLibrary.length} of {OPENING_LIBRARY.length} openings</span>
  </section>
  {filteredOpeningLibrary.length?<section className="zh-library-carousel-section">
   <div className="zh-library-carousel-head"><div><small>EXPLORE THE DATABASE</small><b>{filteredOpeningLibrary.length} openings to explore</b><span>Choose an opening to open its variations and select the lines you want to practise.</span></div><div className="zh-library-carousel-controls"><span>Swipe or drag</span><button type="button" aria-label="Scroll openings left" onClick={()=>document.getElementById("zh-opening-library-carousel")?.scrollBy({left:-380,behavior:"smooth"})}>‹</button><button type="button" aria-label="Scroll openings right" onClick={()=>document.getElementById("zh-opening-library-carousel")?.scrollBy({left:380,behavior:"smooth"})}>›</button></div></div>
   <div className="zh-library-opening-carousel" id="zh-opening-library-carousel" tabIndex="0" aria-label="Swipeable opening cards">
   {filteredOpeningLibrary.map((item,index)=>{
    const preview=new Chess();preview.loadPgn(item.moves);const hist=preview.history({verbose:true});const board=new Chess();for(let i=0;i<Math.min(4,hist.length);i++)board.move({from:hist[i].from,to:hist[i].to,promotion:hist[i].promotion||"q"});
    const isSaved=repertoire.some(saved=>saved.id==="library-"+item.id||saved.id.startsWith("library-"+item.id+"-"));
    return <button type="button" className="zh-library-opening-card" key={item.id} onClick={()=>openLibraryVariationPage(item)}>
     <span className="zh-library-opening-board"><BoardPreview fen={board.fen()} orientation={item.side}/></span>
     <span className="zh-library-opening-copy"><small>{String(index+1).padStart(2,"0")} · {item.eco} · {item.side.toUpperCase()}</small><b>{item.name}</b><span>{item.category} · {item.tag}</span><p>{item.description}</p><em>{isSaved?"IN YOUR REPERTOIRE · VIEW VARIATIONS":"VIEW VARIATIONS"} <ChevronRight size={14}/></em></span>
    </button>;
   })}
   </div><div className="zh-library-carousel-hint"><span>←</span> DRAG OR SWIPE TO EXPLORE <span>→</span></div>
  </section>:<div className="opening-library-empty"><BookOpen size={25}/><b>No openings match those filters</b><p>Try a different search, side or category.</p><button className="chip" onClick={()=>{setOpeningSearch("");setOpeningCategory("All");setOpeningSide("All");setOpeningSavedOnly(false)}}>Clear filters</button></div>}
 </>}
 {selectedOpening&&<section className="opening-detail-page card">
  <div className="opening-detail-toolbar"><button className="chip" onClick={()=>{setSelectedOpening(null);if(openingDetailReturn){setOpeningDetailReturn(false);setPage("opening-study")}}}>{openingDetailReturn?"← Back to Variation Training":"← Back to library"}</button><h2>{selectedOpening.name}</h2><span className="opening-detail-eco">{selectedOpening.eco} · {selectedOpening.side}</span></div>
  <div className="opening-detail">
   <div className="opening-detail-board"><BoardPreview fen={(()=>{const g=new Chess();g.loadPgn(activeOpeningVariation?.openingId===selectedOpening.id?activeOpeningVariation.moves:selectedOpening.moves);const h=g.history({verbose:true});const p=new Chess();for(let i=0;i<Math.min(4,h.length);i++)p.move({from:h[i].from,to:h[i].to,promotion:h[i].promotion||"q"});return p.fen()})()} orientation={selectedOpening.side}/></div>
   <div className="opening-detail-meta"><span>{selectedOpening.category} · {selectedOpening.tag}</span><p>{selectedOpening.description}</p><b>ZeroHero opening database</b>{openingStatsBusy?<small>Loading master-game statistics and playable variations…</small>:openingStats?.unavailable?<small>Master statistics are temporarily unavailable. The opening's main line can still be saved and practised.</small>:openingStats?<small>{(openingStats.white||0)+(openingStats.draws||0)+(openingStats.black||0)} master games in this position · {openingStats.white||0} White wins · {openingStats.draws||0} draws · {openingStats.black||0} Black wins</small>:<small>Loading master-game statistics…</small>}
    <div className="opening-detail-metrics"><span><b>{openingVariations.length}</b> playable lines loaded</span><span><b>{repertoire.filter(x=>x.id.startsWith("library-"+selectedOpening.id)).length}</b> lines saved</span></div>
   </div>
   <div className="opening-line">
    <div className="opening-line-heading"><div><b>Stockfish-evaluated opening lines</b><p>Stockfish 19 adds an evaluation to each line. Equal and unclear lines are kept so you can study a wider repertoire.</p></div><span className="opening-variation-count">{openingVariations.length}/50</span></div>
    {openingStatsBusy&&!openingVariations.length?<div className="opening-loading"><span className="opening-loading-pulse"/> Loading master-game branches…</div>:openingEngineBusy?<div className="opening-loading"><span className="opening-loading-pulse"/> Stockfish 19 evaluating {openingEngineProgress}/{openingVariations.length} lines…</div>:openingVariations.length?<section className="opening-line-group"><div className="opening-line-group-head"><b>Playable master-game lines</b><span>{openingVariations.length} / 50 lines</span></div><p>All verified legal continuations are shown. Stockfish scores are supporting information, not a filter.</p><div className="opening-variation-list">{openingVariations.map((v,i)=>{const game=new Chess();let plyCount=0,previewFen=START;try{game.loadPgn(v.moves);plyCount=game.history().length;const preview=new Chess();const history=game.history({verbose:true});for(const move of history.slice(0,Math.min(8,history.length)))preview.move({from:move.from,to:move.to,promotion:move.promotion||"q"});previewFen=preview.fen()}catch{}const evaluation=openingEngineResults[v.key];const selected=activeOpeningVariation?.key===String(i)&&activeOpeningVariation?.openingId===selectedOpening.id;const savedId="library-"+selectedOpening.id+"-"+v.key;const isSaved=repertoire.some(saved=>saved.id===savedId);const addVariation=()=>{setActiveOpeningVariation({...v,key:String(v.key??i),openingId:selectedOpening.id});if(!isSaved){setRep(old=>[{id:savedId,name:selectedOpening.name+" · "+v.name,colour:selectedOpening.side,eco:selectedOpening.eco,moves:v.moves,description:v.description},...old]);flash(v.name+" added to your repertoire.")}else flash("Already in your repertoire.")};return <article key={v.key||i} className={"zh-opening-line-card"+(selected?" selected":"")}><div className="zh-opening-line-board-wrap"><button type="button" className="zh-opening-line-preview" onClick={()=>setActiveOpeningVariation({...v,key:String(v.key??i),openingId:selectedOpening.id})}><BoardPreview fen={previewFen} orientation={selectedOpening.side}/></button>{isSaved&&<div className="zh-opening-board-added" aria-label="Added to your repertoire"><Check size={24}/><b>ADDED</b></div>}</div><button type="button" className="zh-opening-line-copy" onClick={()=>setActiveOpeningVariation({...v,key:String(v.key??i),openingId:selectedOpening.id})}><strong>{i+1}. {v.name}</strong><small>{plyCount} half-moves · {evaluation?("Stockfish "+(evaluation.score>=0?"+":"")+evaluation.score.toFixed(2)+" · depth "+evaluation.depth):"Master continuation"}</small><span>{v.moves}</span></button><button type="button" className={"zh-opening-line-add"+(isSaved?" added":"")} onClick={addVariation} aria-label={isSaved?"Already added to repertoire":"Add variation to repertoire"}>{isSaved?<Check size={26}/>:<Plus size={24}/>}<b>{isSaved?"Added":"Add"}</b></button></article>})}</div></section>:<div className="opening-library-empty compact"><b>No playable lines returned</b><p>The opening database did not return verified master-game continuations for this position. Try again later.</p></div>}<div className="opening-selected-line"><small>SELECTED LINE</small><p>{activeOpeningVariation?.openingId===selectedOpening.id?activeOpeningVariation.moves:selectedOpening.moves}</p></div>
   </div>
   <div className="opening-detail-actions">
    <button className="chip" onClick={()=>saveLibraryOpening(selectedOpening)}><BookOpen size={14}/> Add selected line to Repertoire</button>
    <button className="chip" disabled={!openingVariations.length} onClick={()=>saveAllLibraryVariations(selectedOpening)}><Check size={14}/> Add all {openingVariations.length} lines to Repertoire</button>
   </div>
   <small className="micro">verified master-game continuations are checked for legal moves before they are shown. The library displays the number actually returned; it does not invent missing lines.</small>
  </div>
 </section>}
</div>}
{page==="repertoire-line-picker"&&selectedOpening&&selectedOpeningVariation&&<section className="zh-opening-variations-page">
 <div className="zh-opening-variations-top"><button className="chip" onClick={()=>{setPage("opening-variations");setRepertoireLineSelection([])}}><ArrowRight size={14} style={{transform:"rotate(180deg)"}}/> Back to {selectedOpening.name} variations</button><span>{selectedOpening.eco} · REPERTOIRE SELECTION</span></div>
 <Heading eyebrow="BUILD YOUR REPERTOIRE" title={selectedOpeningVariation.name} description="Select only the continuations you want to keep. These selected lines will be available in your Variation Trainer."/>
 {openingVariationLinesBusy?<div className="card zh-opening-variations-loading"><span className="opening-loading-pulse"/><b>Loading available lines</b><p>Preparing the legal continuations for this variation…</p></div>:openingVariationLinesError?<div className="card zh-opening-variations-error"><b>Lines are temporarily unavailable</b><p>{openingVariationLinesError}</p><button className="primary" onClick={()=>loadOpeningVariationLines(selectedOpeningVariation,true)}>Try again</button></div>:<><div className="card zh-opening-lines-summary"><b>{openingVariationLines.length} available lines</b><span>{repertoireLineSelection.length} selected · {openingVariationLines.filter(line=>savedLibraryIds.has("library-"+selectedOpening.id+"-variation-"+selectedOpeningVariation.key+"-practice-"+line.id)).length} already in your repertoire</span><p>Choose the lines you want to add. Existing repertoire lines will be kept and won't be duplicated.</p></div>
 <div className="zh-repertoire-line-picker-tools" style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:14,flexWrap:"wrap",marginTop:18,marginBottom:14,padding:"15px 16px",border:"1px solid #8b75c7",borderRadius:12,background:"linear-gradient(120deg,#29213f,#1d2636)",boxShadow:"0 6px 20px #0003"}}><span style={{fontSize:14,fontWeight:800,color:"#f3edff"}}>{repertoireLineSelection.length} of {openingVariationLines.length} lines selected</span><button type="button" className="primary" style={{minHeight:42,padding:"11px 18px",fontSize:13,fontWeight:800,background:"#b8e08b",border:"1px solid #d0f0aa",color:"#172315",boxShadow:"0 3px 12px #0004"}} onClick={()=>setRepertoireLineSelection(old=>old.length===openingVariationLines.length?[]:openingVariationLines.map(line=>String(line.id)))}>{repertoireLineSelection.length===openingVariationLines.length?"✓ Deselect all lines":"☑ Select all lines"}</button></div><div className="zh-repertoire-line-picker-list" style={{display:"grid",gap:12,marginTop:16}}>
 {openingVariationLines.map((line,index)=>{const id="library-"+selectedOpening.id+"-variation-"+selectedOpeningVariation.key+"-practice-"+line.id;const alreadySaved=savedLibraryIds.has(id);const checked=repertoireLineSelection.includes(String(line.id));return <label key={line.id||index} className="card" style={{display:"flex",alignItems:"flex-start",gap:14,padding:16,cursor:"pointer",opacity:alreadySaved?.9:1}}>
  <input type="checkbox" checked={checked} onChange={event=>setRepertoireLineSelection(old=>event.target.checked?[...old,String(line.id)]:old.filter(value=>value!==String(line.id)))} style={{width:18,height:18,marginTop:3,accentColor:"var(--accent,#8b5cf6)",flexShrink:0}}/>
  <span style={{display:"grid",gap:6,minWidth:0,flex:1}}><b>Line {index+1}{alreadySaved?" · Already in repertoire":""}</b><span style={{fontSize:13,opacity:.8,lineHeight:1.55}}>{line.moveText||line.moves||"Move sequence unavailable"}</span><small style={{opacity:.7}}>{Number(line.games||0).toLocaleString()} human games{line.averageRating?" · average rating "+Math.round(line.averageRating):""}</small></span>
 </label>})}
 </div><div className="zh-opening-variation-actions" style={{position:"sticky",bottom:12,zIndex:2,marginTop:18,padding:12,background:"var(--panel,rgba(20,20,30,.96))",borderRadius:14,justifyContent:"space-between"}}><span>{repertoireLineSelection.length} selected</span><button className="primary" disabled={!repertoireLineSelection.length||openingVariationLinesBusy} onClick={saveSelectedRepertoireLines}><Check size={14}/> Save selected lines</button></div></>}
 </section>}
{page==="opening-variation-lines"&&selectedOpening&&selectedOpeningVariation&&<section className="zh-opening-variations-page">
  <div className="zh-opening-variations-top"><button className="chip" onClick={()=>{setPage("opening-variations");setSelectedOpeningVariation(null)}}><ArrowRight size={14} style={{transform:"rotate(180deg)"}}/> Back to {selectedOpening.name} variations</button><span>{selectedOpening.eco} · LICHESS GAMES · ALL RATING LEVELS</span></div>
  <Heading eyebrow="LINE LIBRARY" title={selectedOpeningVariation.name} description={selectedOpening.id==="petrov"?(selectedOpeningVariation.key==="kholmov-gambit"?"Practise 20 curated Kholmov Gambit exercises from real human games, including popular continuations, common mistakes and tactical traps. Every exercise is playable and legally validated.":"Practise 20 curated exercises for this Three Knights branch, selected from human-game continuations and checked for legal moves."):"Train practical continuations for this exact variation, sampled from shared Lichess games across all rating levels."}/>
  {openingVariationLinesBusy?<div className="card zh-opening-variations-loading"><span className="opening-loading-pulse"/><b>{selectedOpening.id==="petrov"?(selectedOpeningVariation.key==="kholmov-gambit"?"Loading 20 curated Kholmov exercises":"Loading 20 prepared exercises"):"Building practical continuations"}</b><p>{selectedOpening.id==="petrov"?(selectedOpeningVariation.key==="kholmov-gambit"?"Opening the shared, prevalidated 20-exercise Kholmov Gambit set.":"Opening the shared, prevalidated 20-exercise Three Knights branch."):"Expanding common human replies from shared Lichess games across all rating levels."}</p></div>:openingVariationLinesError?<div className="card zh-opening-variations-error"><b>Practice lines are temporarily unavailable</b><p>{openingVariationLinesError}</p><button className="primary" onClick={()=>loadOpeningVariationLines(selectedOpeningVariation)}>Try again</button></div>:<><div className="card zh-opening-lines-summary"><b>{openingVariationLines.length} verified lines found</b><span>{selectedOpening.id==="petrov"?(selectedOpeningVariation.key==="kholmov-gambit"?"20 curated playable exercises · popular continuations · human mistakes · tactical traps · legal moves validated":"20 curated playable exercises · common replies · human mistakes · tactical opportunities · legal moves validated"):"Shared Lichess games across all rating levels, ranked by frequency and results"}</span><p>Popular human moves can differ from an engine’s top choice. Human popularity and engine strength are separate signals; engine alternatives are shown when analysis is available.</p></div><div className="zh-opening-lines-filter"><div><b>Choose your training style</b><span>Practical replies or tactical/attacking ideas from the same variation.</span></div><div className="toolbar"><button className={openingLineMode==="all"?"chip active":"chip"} onClick={()=>{setOpeningLineMode("all");setOpeningVariationLinePage(0)}}>All lines</button><button className={openingLineMode==="practical"?"chip active":"chip"} onClick={()=>{setOpeningLineMode("practical");setOpeningVariationLinePage(0)}}>Practical</button><button className={openingLineMode==="attacking"?"chip active":"chip"} onClick={()=>{setOpeningLineMode("attacking");setOpeningVariationLinePage(0)}}>Tactical ideas</button></div></div><div className="zh-opening-master-lines-grid">{filteredPracticeLines.slice(openingVariationLinePage*20,(openingVariationLinePage+1)*20).map((masterLine,index)=>{
   const lineIndex=openingVariationLinePage*20+index;
   const savedId="library-"+selectedOpening.id+"-variation-"+selectedOpeningVariation.key+"-practice-"+masterLine.id;
   const isSaved=repertoire.some(entry=>entry.id===savedId);
   const prepared={...masterLine,key:selectedOpeningVariation.key+"-master-"+lineIndex,name:selectedOpening.name+" · "+selectedOpeningVariation.name+" · Line "+(lineIndex+1)};const engineCounter=masterLine.engineBestMove?(()=>{try{const game=new Chess();game.loadPgn(masterLine.moves);const uci=masterLine.engineBestMove;return game.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]||"q"})?.san||uci}catch{return masterLine.engineBestMove}})():null;
   return <article className="card zh-opening-master-line" key={masterLine.id||masterLine.key}>
    <div className="zh-opening-master-line-head"><div className="zh-opening-master-line-number"><b>LINE {String(lineIndex+1).padStart(2,"0")}</b><small>CONTINUATION {lineIndex+1} OF {filteredPracticeLines.length}</small></div><div className="zh-opening-master-line-tags"><span>{masterLine.review?.dueAt&&Number(masterLine.review.dueAt)<=Date.now()?"DUE FOR REVIEW":masterLine.review?.repetitions?"REVIEW "+masterLine.review.repetitions:"NEW LINE"}</span>{masterLine.practiceType==="punish-mistake"&&<span>PUNISH THE MISTAKE</span>}{masterLine.practiceType==="common-reply"&&<span>COMMON HUMAN REPLY</span>}{masterLine.practiceType==="human-sideline"&&<span>HUMAN SIDELINE</span>}{masterLine.tactical&&<span>TACTICAL IDEA</span>}</div></div>
    <div className="zh-opening-master-line-board"><BoardPreview fen={masterLine.previewFen} orientation={selectedOpening.side}/></div>
    <div className="zh-opening-variation-moves"><small>HUMAN DATABASE STATISTICS</small><p>{(masterLine.games||0).toLocaleString()} games{masterLine.averageRating?" · average player performance "+Math.round(masterLine.averageRating):""}{masterLine.humanWinRate!=null?" · moving-side score "+Math.round(masterLine.humanWinRate*100)+"%":""}{masterLine.personalGames?" · found in "+masterLine.personalGames+" of your imported games":""}</p><p>{masterLine.moveText}</p><p>{masterLine.engineScore!=null?"Stockfish 19: "+(masterLine.engineScore>=0?"+":"")+masterLine.engineScore.toFixed(2)+" from your side · depth "+masterLine.engineDepth+(engineCounter?" · best continuation "+engineCounter:""):"Human-stat continuation · not individually engine-checked"}</p>{masterLine.engineGuidance&&<div className="zh-practice-engine-guidance"><b>ENGINE &amp; AI GUIDANCE</b><p>{masterLine.engineGuidance}</p>{masterLine.engineAlternatives?.length>1&&<ul>{masterLine.engineAlternatives.map((alternative,alternativeIndex)=><li key={alternativeIndex}><span>{alternativeIndex===0?"Top engine line":"Alternative "+alternativeIndex}</span> · {alternative.moves||"Continuation"} ({alternative.score>=0?"+":""}{alternative.score.toFixed(2)})</li>)}</ul>}</div>}</div>
    <div className="zh-opening-variation-actions"><button className={isSaved?"chip active":"chip"} onClick={()=>savePracticeDatabaseLine(masterLine,lineIndex)}>{isSaved?<Check size={14}/>:<Plus size={14}/>} {isSaved?"Added":"Save line"}</button><button className="primary" onClick={()=>startPracticeDatabaseLine(masterLine,lineIndex)}><Target size={14}/> Practise line</button><button className="chip" onClick={()=>reportOpeningVariationLine(prepared)}><Flag size={14}/> Report line</button></div>
   </article>;
  })}</div><div className="zh-opening-lines-pagination"><span>Page {openingVariationLinePage+1} of {Math.max(1,Math.ceil(filteredPracticeLines.length/20))}</span><div><button className="chip" disabled={openingVariationLinePage===0} onClick={()=>setOpeningVariationLinePage(page=>Math.max(0,page-1))}>Previous</button><button className="primary" disabled={(openingVariationLinePage+1)*20>=filteredPracticeLines.length} onClick={()=>setOpeningVariationLinePage(page=>page+1)}>Next lines</button></div></div></>}
 </section>}
{page==="opening-variations"&&selectedOpening&&<section className="zh-opening-variations-page">
 <div className="zh-opening-variations-top"><button className="chip" onClick={()=>{setPage(openingVariationReturnPage);setSelectedOpening(null)}}><ArrowRight size={14} style={{transform:"rotate(180deg)"}}/> Back to {openingVariationReturnPage==="repertoire"?"Repertoire":openingVariationReturnPage==="opening-study"?"Variation Training":"Opening Library"}</button><div className="zh-opening-variations-top-actions"><span>{selectedOpening.eco} · PLAY AS {selectedOpening.side.toUpperCase()}</span></div></div>
 <Heading eyebrow="OPENING VARIATIONS" title={selectedOpening.name} description="Browse the variations and add the ones you want to keep in your Repertoire. Training is available from Repertoire." />
 {openingVariationPageBusy?<div className="card zh-opening-variations-loading"><span className="opening-loading-pulse"/><b>Finding popular variations</b><p>Checking legal move sequences and master-game data…</p></div>:openingVariationPageError?<div className="card zh-opening-variations-error"><b>Variations are temporarily unavailable</b><p>{openingVariationPageError}</p><button className="primary" onClick={()=>openLibraryVariationPage(selectedOpening)}>Try again</button></div>:<div className="zh-opening-variation-grid">{openingVariationCards.map((variation,index)=>{
  const savedId="library-"+selectedOpening.id+"-variation-"+variation.key;
  const isSaved=repertoire.some(entry=>entry.id===savedId);
  return <article className="card zh-opening-variation-card" key={variation.key}>
   <div className="zh-opening-variation-card-head"><span>VARIATION {index+1}</span><b>{variation.name}</b><small>{variation.games?variation.games.toLocaleString()+" games in the source sample":"Verified move sequence"} · {variation.practiceLines||50} practice lines</small></div>
   <div className="zh-opening-variation-board"><BoardPreview fen={variation.previewFen} orientation={selectedOpening.side}/></div>
   <div className="zh-opening-variation-moves"><small>MOVE SEQUENCE</small><p>{variation.moveText}</p></div>
   <p className="zh-opening-variation-description">{variation.description}</p>
   <div className="zh-opening-variation-actions">{openingVariationReturnPage==="repertoire"?<><button className="primary" onClick={()=>startSelectedRepertoireVariationTrainer(variation)}><Target size={14}/> Opening Trainer</button><button className="chip" onClick={()=>loadOpeningVariationLines(variation,true)}><Library size={14}/> Select lines</button></>:openingVariationReturnPage==="opening-study"?<button className="primary" onClick={()=>startVariationTraining(variation)}><Target size={14}/> Practice lines</button>:<button className={isSaved?"chip active":"primary"} disabled={isSaved} onClick={()=>saveOpeningVariationCard(variation)}>{isSaved?<><Check size={14}/> Added to Repertoire</>:<><Plus size={14}/> Add to Repertoire</>}</button>}</div>
  </article>
 })}</div>}
</section>}
{page==="repertoire"&&(()=>{const groups=Object.values(repertoire.filter(x=>filter==="All"||x.colour===filter||x.colour==="Imported").reduce((acc,item)=>{const info=getRepertoireGroupInfo(item);if(!acc[info.key])acc[info.key]={...info,items:[],representative:item};acc[info.key].items.push(item);return acc;},{}));return <><Heading eyebrow="YOUR OPENING KNOWLEDGE" title="Repertoire" description="Your selected openings, ready to explore and practise." action="Add opening" onAction={goToOpeningLibrary}/><PersonalRepertoire openings={OPENING_LIBRARY} repertoire={repertoire} preferences={personalRepertoirePrefs} onPreferencesChange={setPersonalRepertoirePrefs} games={games} chessComUsername={chessComUsername} chessComProfile={chessComProfile} onAdd={opening=>{const prepared={id:"library-"+opening.id,name:opening.name,colour:opening.side,eco:opening.eco,moves:opening.moves,description:opening.description};if(repertoire.some(item=>String(item.id)===prepared.id)){flash(opening.name+" is already in your repertoire.");return}setRep(old=>[prepared,...old]);flash(opening.name+" added to your personal repertoire.");}}/><section className="mw-repertoire-section mw-repertoire-selected"><div className="mw-repertoire-section-head"><div><span className="mw-repertoire-kicker">YOUR PREPARATION</span><h2>My selected openings</h2><p>Slide through your openings. Select one to open its variations and choose the lines you want to train.</p></div><div className="mw-repertoire-head-actions"><span className="mw-repertoire-count">{groups.length} {groups.length===1?"opening":"openings"}</span><button className="primary" onClick={goToOpeningLibrary}><Plus size={14}/> Add opening</button></div></div><div className="mw-repertoire-filterbar"><div className="toolbar"><button className={filter==="All"?"chip active":"chip"} onClick={()=>setFilter("All")}>All</button><button className={filter==="White"?"chip active":"chip"} onClick={()=>setFilter("White")}>White</button><button className={filter==="Black"?"chip active":"chip"} onClick={()=>setFilter("Black")}>Black</button></div><div className="zh-repertoire-carousel-controls"><span>Swipe or use the arrows</span><button type="button" aria-label="Scroll openings left" onClick={()=>document.getElementById("zh-repertoire-carousel")?.scrollBy({left:-340,behavior:"smooth"})}>‹</button><button type="button" aria-label="Scroll openings right" onClick={()=>document.getElementById("zh-repertoire-carousel")?.scrollBy({left:340,behavior:"smooth"})}>›</button></div></div>{groups.length===0?<div className="mw-repertoire-empty"><Library size={28}/><b>{repertoire.length?"No openings in this filter":"No selected openings yet"}</b><p>{repertoire.length?"Choose another side to see your saved openings.":"Open the Opening Library, choose an opening and add the variations you want to study."}</p><button className="primary" onClick={()=>setPage("openings")}><Plus size={14}/> Explore Opening Library</button></div>:<div className="zh-repertoire-carousel" id="zh-repertoire-carousel" tabIndex="0" aria-label="Your saved openings">{groups.map((group,index)=>{const item=group.representative;const preview=new Chess();try{const source=new Chess();source.loadPgn(item.moves||"");const history=source.history({verbose:true});for(let moveIndex=0;moveIndex<Math.min(4,history.length);moveIndex++){const move=history[moveIndex];preview.move({from:move.from,to:move.to,promotion:move.promotion||"q"})}}catch{preview.reset()}const openGroup=()=>{if(group.library)openLibraryVariationPage(group.library,"repertoire");else{setSelectedRepertoireOpening(item);setPage("repertoire-opening")}};return <div role="group" aria-label={(group.library?.name||group.label||item.name||"Saved opening")+" repertoire card"} className="zh-repertoire-card-wrap" key={group.key}><div role="button" tabIndex={0} aria-label={"Open "+(group.library?.name||group.label||item.name||"saved opening")} className="zh-repertoire-opening-card" onClick={openGroup} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();openGroup()}}}><div className="zh-repertoire-opening-board" aria-hidden="true"><BoardPreview fen={preview.fen()} orientation={item.colour==="Black"?"Black":"White"}/></div><div className="zh-repertoire-opening-copy"><small>OPENING {String(index+1).padStart(2,"0")} · {group.library?.eco||item.eco||"CUSTOM"}</small><b>{group.library?.name||group.label||item.name}</b><em>View opening <ChevronRight size={15}/></em></div></div><button type="button" className="zh-repertoire-remove" aria-label={"Remove "+(group.library?.name||group.label||item.name)+" from repertoire"} onClick={()=>removeRepertoireOpening(group.key)}><Trash2 size={13}/> Remove</button></div>})}</div>}<div className="zh-repertoire-carousel-hint"><span>←</span> DRAG OR SWIPE TO EXPLORE <span>→</span></div></section></>})()}{page==="playing-style"&&<><Heading eyebrow="OPENINGS FROM YOUR GAMES" title="Playing style" description="The openings and variations you actually play in your synced games."/><section className="mw-repertoire-section mw-repertoire-insights"><div className="mw-repertoire-section-head"><div><span className="mw-repertoire-kicker">YOUR PLAYING PATTERNS</span><h2>My openings</h2><p>Choose an opening to explore the variations you have played.</p></div><span className="mw-repertoire-count">{personalOpeningRepertoire.length} openings</span></div>{personalOpeningRepertoire.length===0?<div className="mw-repertoire-empty"><b>No playing patterns detected yet</b><p>Connect and sync your Chess.com or your other chess account games to see your openings here.</p></div>:<div className="zh-opening-name-list">{personalOpeningRepertoire.map(item=><button type="button" className="zh-opening-name-row" key={item.id} onClick={()=>{setSelectedPersonalOpening(item);setPage("playing-style-opening")}}><span><b>{item.opening}</b><small>{item.colour} · {item.eco} · {item.lines.length} variations</small></span><ChevronRight size={17}/></button>)}</div>}</section></>}
{page==="repertoire-opening"&&selectedRepertoireOpening&&(()=>{const chosen=selectedRepertoireOpening;const groupInfo=getRepertoireGroupInfo(chosen);const libraryItem=groupInfo.library;const groupKey=groupInfo.key;const lines=repertoire.filter(item=>getRepertoireGroupInfo(item).key===groupKey);const preview=new Chess();try{preview.loadPgn(chosen.moves||"")}catch{}return <section className="card zh-repertoire-detail"><div className="zh-repertoire-detail-head"><button className="chip" onClick={()=>{setSelectedRepertoireOpening(null);setPage("repertoire")}}>← Back to my openings</button><span>{chosen.eco||"Custom"} · {chosen.colour||"Imported"}</span><button type="button" className="chip danger" onClick={()=>removeRepertoireOpening(groupKey)}><Trash2 size={14}/> Remove opening</button></div><div className="zh-repertoire-detail-hero"><div className="zh-repertoire-detail-board"><BoardPreview fen={preview.fen()} orientation={chosen.colour==="Black"?"Black":"White"}/></div><div><small className="eyebrow">YOUR OPENING</small><h2>{libraryItem?.name||chosen.name}</h2><p>{chosen.description||libraryItem?.description||"Your saved opening preparation. Choose a line below to review its moves or practise it on the board."}</p><div className="zh-repertoire-detail-stats"><b>{lines.length} <small>saved lines</small></b><b>{lines.filter(item=>item.moves?.trim()).length} <small>playable</small></b></div></div></div><div className="zh-repertoire-detail-lines"><div><small className="eyebrow">PLAYABLE PREPARATION</small><h3>Opening lines</h3><p>Your move sequences are kept on this separate page, not in the opening overview.</p></div>{lines.map((item,index)=>{const lineBoard=new Chess();try{lineBoard.loadPgn(item.moves||"")}catch{}return <article className="zh-repertoire-line-card" key={item.id||index}><div className="zh-repertoire-line-board"><Board fen={lineBoard.fen()} disabled orientation={item.colour==="Black"?"Black":"White"}/></div><div className="zh-repertoire-line-copy"><b>{item.name||"Saved variation "+(index+1)}</b><small>{item.eco||chosen.eco||"Custom"} · {item.colour||chosen.colour||"Imported"}</small><p>{item.moves||"No move sequence has been added yet."}</p><button className="practice-btn" disabled={!item.moves?.trim()} onClick={()=>startDrill(item)}><Target size={14}/> Practise this line</button></div></article>})}</div></section>})()}
{page==="playing-style-opening"&&selectedPersonalOpening&&(()=>{const chosen=selectedPersonalOpening;return <section className="card zh-repertoire-detail"><div className="zh-repertoire-detail-head"><button className="chip" onClick={()=>{setSelectedPersonalOpening(null);setPage("playing-style")}}>← Back to openings</button><span>{chosen.colour} · {chosen.eco} · FROM YOUR GAMES</span></div><div className="zh-repertoire-detail-hero"><div className="zh-repertoire-detail-board"><BoardPreview fen={(()=>{const g=new Chess();try{g.loadPgn(chosen.lines[0]?.moves||"")}catch{}return g.fen()})()} orientation={chosen.colour}/></div><div><small className="eyebrow">YOUR PLAYING STYLE</small><h2>{chosen.opening}</h2><p>These are the variations you have actually played in your synced games. Select a line to review or practise it.</p><div className="zh-repertoire-detail-stats"><b>{chosen.games} <small>games</small></b><b>{chosen.lines.length} <small>variations</small></b><b>{chosen.winRate}% <small>win rate</small></b></div></div></div><div className="zh-repertoire-detail-lines"><div><small className="eyebrow">YOUR PLAYED VARIATIONS</small><h3>Lines for this opening</h3></div>{chosen.lines.map((item,index)=>{const lineBoard=new Chess();try{lineBoard.loadPgn(item.moves||"")}catch{}return <article className="zh-repertoire-line-card" key={item.id||index}><div className="zh-repertoire-line-board"><Board fen={lineBoard.fen()} disabled orientation={chosen.colour}/></div><div className="zh-repertoire-line-copy"><b>{item.name}</b><small>{item.games} games · {item.wins}W · {item.draws}D · {item.losses}L</small><p>{item.line}</p><button className="practice-btn" disabled={!item.moves?.trim()} onClick={()=>startDrill({...item,colour:chosen.colour,eco:chosen.eco})}><Target size={14}/> Practise this line</button></div></article>})}</div></section>})()}
{page==="explorer"&&<><Heading eyebrow="MASTER GAME DATABASE" title="Opening explorer" description="Explore classical over-the-board master games (2200+ FIDE) from any chess position." action="Starting position" onAction={()=>{setFen(START);fetchOpening(START)}}/><div className="explorer-grid"><section className="card board-card"><div className="card-head"><b>Current position</b><button className="text-btn" onClick={()=>{setFen(START);fetchOpening(START)}}><RefreshCw size={14}/> Reset</button></div><Board fen={fen} onMove={(from,to)=>{const g=new Chess(fen);g.move({from,to,promotion:"q"});setFen(g.fen());fetchOpening(g.fen())}}/><p className="micro">Tap a piece, then tap a highlighted square to make a move.</p><button className="primary full" disabled={busy} onClick={()=>fetchOpening(fen)}>{busy?"Loading…":"Explore this position"}</button></section><section className="card"><CardTitle eyebrow="MASTER GAME DATABASE" title="Moves in this position"/>{!explorer?<Empty icon={Search} title="No explorer data loaded" text="Load the starting position or make a move on the board."/>:<><div className="explorer-summary"><b>{explorer.white||0}</b><span>White wins</span><b>{explorer.draws||0}</b><span>Draws</span><b>{explorer.black||0}</b><span>Black wins</span></div>{(explorer.moves||[]).slice(0,12).map(m=><button className="move-row" key={m.uci} onClick={()=>{const g=new Chess(fen);g.move({from:m.uci.slice(0,2),to:m.uci.slice(2,4),promotion:m.uci[4]||"q"});setFen(g.fen());fetchOpening(g.fen())}}><b>{m.san}</b><span>{m.white+m.draws+m.black} games</span><small>{m.white} / {m.draws} / {m.black}</small><ChevronRight size={15}/></button>)}</>}</section></div></>}
{page==="blunder-replay"&&<>
<Heading eyebrow="LEARN FROM YOUR OWN GAMES" title="Blunder replay" description="Your 10 most recent games from your linked account, reviewed by Stockfish. Then fix the critical positions yourself." action={blunderReport?"Analyse again":"Analyse my last 10 games"} onAction={runBlunderReplay}/>
<section className="card mw-blunder-intro">
 <div className="mw-blunder-summary-top"><div><b>Linked account review</b><p>{chessComProfile?"Chess.com · @"+chessComProfile.username:username.trim()?"Chess account · "+username:"No linked account detected"}</p></div><span className="mw-blunder-engine-tag">Stockfish 19</span></div>
 {!blunderReport&&!blunderBusy&&<p>Analyse your 10 latest saved games. ZeroHeroChess will count your blunders, mistakes and inaccuracies, show which game phases need attention, and turn each critical position into a move you must solve on the board.</p>}
 {blunderBusy&&<div className="review-progress"><div style={{width:Math.min(100,blunderProgress/600*100)+"%"}}/><small>Analysing positions from your latest games · {blunderProgress} evaluated. This can take a while for 10 full games.</small></div>}
 {blunderReport&&<div><div className="mw-blunder-stats"><div><b>{blunderReport.gamesAnalyzed}</b><small>Games reviewed</small></div><div><b>{blunderReport.counts.Blunder}</b><small>Blunders</small></div><div><b>{blunderReport.counts.Mistake}</b><small>Mistakes</small></div><div><b>{blunderReport.counts.Inaccuracy}</b><small>Inaccuracies</small></div></div><div className="mw-blunder-summary-top"><div><small>MOST ERROR-PRONE PHASE</small><b>{blunderReport.focusPhase}</b></div><small>{blunderReport.evaluated} positions evaluated{blunderReport.limited?" · analysis limit reached":""}</small></div></div>}
</section>
{blunderReport&&<div className="mw-blunder-results">
 <div className="mw-blunder-workspace">
  <section className="card mw-blunder-list"><CardTitle eyebrow="CRITICAL MOMENTS" title="Your mistakes"/>
   {blunderReport.findings.length===0&&<Empty icon={Check} title="No critical mistakes found" text="The evaluated positions did not contain blunders, mistakes or inaccuracies."/>}
   {blunderReport.findings.map((item,index)=><button key={item.id} className={"mw-blunder-item"+(blunderExerciseIndex===index?" active":"")} onClick={()=>loadBlunderExercise(index)}><span><b>{item.kind}</b><small>{item.game.white} vs {item.game.black} · {item.game.date}</small><small>Move {Math.ceil(item.ply/2)} · {item.phase} · {Math.round(item.loss*100)} cp lost</small></span><strong>{item.move}</strong></button>)}
  </section>
  <section className="card mw-blunder-board-card">
   <div className="mw-blunder-board-heading"><div><small>YOUR TURN · FIX THE MOVE</small><h3>{blunderReport.findings[blunderExerciseIndex]?.game?.white} vs {blunderReport.findings[blunderExerciseIndex]?.game?.black}</h3><p>{blunderReport.findings[blunderExerciseIndex]?"Move "+Math.ceil(blunderReport.findings[blunderExerciseIndex].ply/2)+" · "+blunderReport.findings[blunderExerciseIndex].phase:"Choose a critical moment"}</p></div><span>{blunderReport.findings.length?blunderExerciseIndex+1+" / "+blunderReport.findings.length:"0 / 0"}</span></div>
   {blunderReport.findings[blunderExerciseIndex]&&(()=>{const activeFinding=blunderReport.findings[blunderExerciseIndex];const replay=new Chess();let moves=[];try{if(activeFinding.game.pgn)replay.loadPgn(activeFinding.game.pgn);moves=replay.history({verbose:true});}catch{moves=[];}const movePairs=Array.from({length:Math.ceil(moves.length/2)},(_,i)=>({number:i+1,white:moves[i*2],black:moves[i*2+1]}));return <div className="mw-blunder-board-and-moves"><div className="mw-blunder-board-stage"><Board key={activeFinding.id+"-"+blunderSolved} fen={blunderExerciseFen} onMove={attemptBlunderMove} orientation={activeFinding.color==="b"?"Black":"White"}/></div><aside className="mw-blunder-move-panel"><div className="mw-blunder-move-panel-head"><div><small>GAME SCORE</small><b>Full move list</b></div><span>{moves.length} plies</span></div><div className="mw-blunder-move-scroll">{movePairs.length?movePairs.map(pair=><div className="mw-blunder-move-row" key={pair.number}><span className="mw-blunder-move-number">{pair.number}.</span><span className={activeFinding.ply===pair.number*2-1?"current":""}>{pair.white?.san||"—"}</span><span className={activeFinding.ply===pair.number*2?"current":""}>{pair.black?.san||""}</span></div>):<p className="mw-blunder-move-empty">The original move list is unavailable for this game.</p>}</div><div className="mw-blunder-move-legend"><i/> Highlighted move is the position being reviewed.</div></aside></div>})()}
   {blunderFeedback&&<p className={"mw-blunder-feedback"+(blunderSolved?" solved":"")}>{blunderFeedback}</p>}
   {blunderSolved&&<div className="mw-blunder-answer"><small>THE GAME'S MOVE</small><b>{blunderReport.findings[blunderExerciseIndex]?.move}</b><small>ENGINE'S TOP MOVE</small><b>{blunderReport.findings[blunderExerciseIndex]?.bestMove}</b></div>}
   <div className="mw-blunder-controls"><button className="chip" disabled={blunderExerciseIndex===0||!blunderReport.findings.length} onClick={()=>loadBlunderExercise(blunderExerciseIndex-1)}>Previous</button><button className="primary" disabled={!blunderSolved||blunderExerciseIndex>=blunderReport.findings.length-1} onClick={()=>loadBlunderExercise(blunderExerciseIndex+1)}>Next mistake <ArrowRight size={14}/></button></div>
  </section>
 </div>
 <section className="card"><CardTitle eyebrow="YOUR TRAINING PATTERNS" title="Where mistakes happened"/><div className="mw-blunder-phase-grid">{Object.entries(blunderReport.phaseCounts).map(([phase,count])=><div key={phase}><b>{count}</b><small>{phase}</small></div>)}</div></section>
</div>}
</>}

{page==="game-analysis"&&selectedGame&&<section className="mw-game-analysis-page zh-analysis-redesign">
  {reviewData?<div className="zh-analysis-shell">
    <header className="zh-analysis-header">
      <button className="chip" onClick={()=>setPage("games")}><ArrowRight size={14} style={{transform:"rotate(180deg)"}}/> My games</button>
      <div className="zh-analysis-match"><b>{selectedGame.white} <span>vs</span> {selectedGame.black}</b><small>{selectedGame.opening||"Game analysis"} · {selectedGame.date} · {selectedGame.timeClass||"Game"} · {selectedGame.result}</small></div>
      <button className="chip" onClick={()=>{setReviewPly(0);setReviewSelectedMovePly(null)}}>Starting position</button>
    </header>
    <div className="zh-analysis-workspace">
      <main className="zh-analysis-board-column">
        <div className="zh-analysis-board-card">
          <div className="zh-analysis-evalbar">
            <div className="zh-analysis-eval-score"><small>ENGINE</small><b>{reviewAnalysis?.evaluations?.[reviewPly]?.mate!=null?(reviewAnalysis.evaluations[reviewPly].mate>0?"M"+reviewAnalysis.evaluations[reviewPly].mate:"-M"+Math.abs(reviewAnalysis.evaluations[reviewPly].mate)):reviewAnalysis?.evaluations?.[reviewPly]?.score==null?"—":(reviewAnalysis.evaluations[reviewPly].score>0?"+":"")+reviewAnalysis.evaluations[reviewPly].score.toFixed(2)}</b></div>
            <div className="zh-analysis-eval-track"><i style={{left:lichessWinPercentFromCp((reviewAnalysis?.evaluations?.[reviewPly]?.score||0)*100)+"%"}}/></div>
            <span>{reviewAnalysis?.evaluations?.[reviewPly]?.depth?"Depth "+reviewAnalysis.evaluations[reviewPly].depth:"Stockfish analysis"}</span>
          </div>
          <div className="zh-analysis-board-wrap">
            <Board key={reviewData.positions[reviewPly]} fen={reviewData.positions[reviewPly]} disabled orientation="White" arrows={(()=>{const a=[];const selected=reviewSelectedMovePly?reviewData.history[reviewSelectedMovePly-1]:null;if(selected)a.push({from:selected.from,to:selected.to,kind:"selected"});const best=reviewAnalysis?.evaluations?.[reviewPly]?.bestMove;if(best)a.push({from:best.slice(0,2),to:best.slice(2,4),kind:"best"});return a})()}/>
          </div>
          <div className="zh-analysis-nav">
            <button className="chip" disabled={reviewPly===0} onClick={()=>{setReviewPly(0);setReviewSelectedMovePly(null)}} title="First position">⏮</button>
            <button className="chip" disabled={reviewPly===0} onClick={()=>{setReviewPly(p=>Math.max(0,p-1));setReviewSelectedMovePly(null)}}>← Previous</button>
            <span>{reviewPly===0?"Starting position":(Math.ceil(reviewPly/2)+(reviewPly%2?". White to move":". Black to move"))}<small>{reviewPly} / {reviewData.history.length} plies</small></span>
            <button className="primary" disabled={reviewPly>=reviewData.history.length} onClick={()=>{setReviewPly(p=>Math.min(reviewData.history.length,p+1));setReviewSelectedMovePly(null)}}>Next →</button>
            <button className="chip" disabled={reviewPly>=reviewData.history.length} onClick={()=>{setReviewPly(reviewData.history.length);setReviewSelectedMovePly(null)}} title="Last position">⏭</button>
          </div>
        </div>
        {reviewAnalysis?.evaluations?.length>1&&<section className="zh-analysis-chart">
          <div><b>Evaluation graph</b><small>Tap any point to jump to that position</small></div>
          <svg viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="Game evaluation graph">
            <line x1="0" y1="20" x2="100" y2="20" stroke="currentColor" opacity=".25" strokeDasharray="2 2"/>
            <polyline fill="none" stroke="#9bc77c" strokeWidth="1.25" strokeLinejoin="round" strokeLinecap="round" points={reviewAnalysis.evaluations.map((entry,index)=>entry&&entry.score!==null?((index/Math.max(1,reviewAnalysis.evaluations.length-1))*100).toFixed(2)+","+(20-Math.max(-4,Math.min(4,entry.score))*4.3).toFixed(2):null).filter(Boolean).join(" ")}/>
            {reviewAnalysis.evaluations.map((entry,index)=>entry&&entry.score!==null?<circle key={index} cx={(index/Math.max(1,reviewAnalysis.evaluations.length-1))*100} cy={20-Math.max(-4,Math.min(4,entry.score))*4.3} r={index===reviewPly?1.7:0.65} fill={index===reviewPly?"#f0c46a":"#9bc77c"} onClick={()=>{setReviewPly(index);setReviewSelectedMovePly(null)}} style={{cursor:"pointer"}}/>:null)}
          </svg>
          <div className="zh-analysis-chart-axis"><span>Start</span><span>End</span></div>
        </section>}
        <section className="zh-analysis-engine-panel">
          <div className="zh-analysis-engine-head"><div><small>COMPUTER ANALYSIS</small><b>{reviewAnalysis?"Game review results":"Analyse this game"}</b></div><button className="primary" disabled={reviewBusy} onClick={runGameReview}>{reviewBusy?"Analysing "+reviewProgress+"/"+Math.min(reviewData.positions.length,121):reviewAnalysis?"Analyse again":"Analyse game"}</button></div>
          {reviewBusy?<div className="review-progress"><div style={{width:(reviewProgress/Math.min(reviewData.positions.length,121)*100)+"%"}}/><small>Checking Lichess Cloud evaluations first, then using local Stockfish for positions without stored analysis.</small></div>:reviewAnalysis?<><div className="zh-analysis-counts"><div><b>{reviewAnalysis.findings.filter(x=>x.kind==="Blunder").length}</b><small>Blunders</small></div><div><b>{reviewAnalysis.findings.filter(x=>x.kind==="Mistake").length}</b><small>Mistakes</small></div><div><b>{reviewAnalysis.findings.filter(x=>x.kind==="Inaccuracy").length}</b><small>Inaccuracies</small></div><div><b>{reviewAnalysis.evaluated}</b><small>Evaluated</small></div></div><div className="zh-analysis-findings">{reviewAnalysis.findings.filter(x=>["Blunder","Mistake","Inaccuracy"].includes(x.kind)).map(item=><button key={item.ply} onClick={()=>selectReviewPosition(item.ply-1,item.ply)} className={"zh-analysis-finding "+item.kind.toLowerCase()}><span>{Math.ceil(item.ply/2)}{item.ply%2?".":"…"} {item.move}</span><b>{item.kind}</b><small>{item.loss===null?"—":(item.loss*100).toFixed(0)+" cp"}</small></button>)}</div><p className="micro">Judgements use Lichess’s winning-chance thresholds. {reviewAnalysis.cloudEvaluated} positions came from Lichess Cloud and {reviewAnalysis.localEvaluated} from local Stockfish.{reviewAnalysis.engineError?" Some positions could not be completed: "+reviewAnalysis.engineError:""}</p></>:<p className="micro">Check Lichess Cloud first, then use Stockfish for positions that are not in its cloud database. Move judgements and accuracy follow Lichess’s winning-chance method.</p>}
        </section>
      </main>
      <aside className="zh-analysis-side">
        <section className="zh-analysis-moves">
          <div className="zh-analysis-section-head"><div><small>GAME SCORE</small><b>Moves</b></div><span>{reviewData.history.length} plies</span></div>
          <div className="zh-analysis-move-scroll">
            <button className={"zh-analysis-start "+(reviewPly===0?"active":"")} onClick={()=>{setReviewPly(0);setReviewSelectedMovePly(null)}}>Starting position</button>
            {Array.from({length:Math.ceil(reviewData.history.length/2)},(_,i)=>({number:i+1,white:reviewData.history[i*2],black:reviewData.history[i*2+1]})).map(pair=><div className="zh-analysis-move-row" key={pair.number}><span>{pair.number}.</span>{pair.white&&<button className={reviewSelectedMovePly===pair.number*2-1?"active":""} onClick={()=>selectReviewPosition(pair.number*2-2,pair.number*2-1)}>{pair.white.san}{reviewAnalysis?.findings?.find(f=>f.ply===pair.number*2-1)?.kind&&<i className={reviewAnalysis.findings.find(f=>f.ply===pair.number*2-1).kind.toLowerCase()} title={reviewAnalysis.findings.find(f=>f.ply===pair.number*2-1).kind}/>}</button>}{pair.black&&<button className={reviewSelectedMovePly===pair.number*2?"active":""} onClick={()=>selectReviewPosition(pair.number*2-1,pair.number*2)}>{pair.black.san}{reviewAnalysis?.findings?.find(f=>f.ply===pair.number*2)?.kind&&<i className={reviewAnalysis.findings.find(f=>f.ply===pair.number*2).kind.toLowerCase()} title={reviewAnalysis.findings.find(f=>f.ply===pair.number*2).kind}/>}</button>}</div>)}
          </div>
          <div className="zh-analysis-annotation-key"><span><i className="blunder"/> Blunder</span><span><i className="mistake"/> Mistake</span><span><i className="inaccuracy"/> Inaccuracy</span></div>
        </section>
        <section className="zh-analysis-coach">
          {(()=>{const coach=buildMoveSupercoach(reviewData,reviewAnalysis,reviewSelectedMovePly??reviewPly);if(!coach)return <><small>MOVE INSIGHT</small><b>Select a move</b><p>Choose any move in the score to see its position and coaching explanation here.</p></>;const spoken=[coach.title,coach.why,coach.engine,coach.alternative,coach.evalText,coach.lesson].filter(Boolean).join(". ");return <><div className="zh-analysis-section-head"><div><small>MOVE INSIGHT</small><b>{coach.title}</b></div>{coachVoice&&<button className="chip" disabled={coachVoiceBusy} onClick={()=>speakCoachText(spoken)}>{coachVoiceBusy?"…":"▶ Listen"}</button>}</div><span className="mw-coach-judgement">{coach.judgement}</span><div><small>WHY</small><p>{coach.why}</p></div><div><small>ENGINE</small><p>{coach.engine} {coach.evalText}</p></div><div><small>BETTER CONTINUATION</small><p>{coach.alternative}</p></div><div><small>TAKEAWAY</small><p>{coach.lesson}</p></div></>})()}
        </section>
        <section className="zh-analysis-game-info"><small>GAME DETAILS</small><b>{selectedGame.white} vs {selectedGame.black}</b><span>{selectedGame.opening||"Opening unavailable"}</span><span>{selectedGame.timeControl||selectedGame.timeClass||"Time control unavailable"}</span><strong>{selectedGame.result}</strong></section>
      </aside>
    </div>
  </div>:<Empty icon={Activity} title="This game has no readable move data" text="Re-import the game to retrieve its PGN move history."/>}
</section>}
{page==="games"&&<><Heading eyebrow="YOUR ZEROHEROCHESS ARCHIVE" title="My games" description="Your Casual and Competitive matches live here. Imported Chess.com and your other chess account games stay separate as training data."/><div className="game-filters"><button className={gameArchiveTab==="site"?"chip active":"chip"} onClick={()=>setGameArchiveTab("site")}>ZeroHeroChess games</button><button className={gameArchiveTab==="imported"?"chip active":"chip"} onClick={()=>setGameArchiveTab("imported")}>Imported training data</button></div>{gameArchiveTab==="imported"&&<><section className="card import-card"><div><b>Import from Lichess</b><small>Public game archive · No token required</small></div><div className="import-controls"><input value={username} onChange={e=>setUsername(e.target.value)} placeholder="chess account username"/><button className="primary" disabled={busy} onClick={importGames}><CloudDownload size={15}/>{busy?"Importing":"Import games"}</button></div></section><section className="card import-card chesscom-connect"><div className="chesscom-brand"><b>Connect Chess.com</b><small>{chessComProfile?"Public profile connected":"Link your public profile to import recent games"}</small>{chessComProfile&&<a href={chessComProfile.url} target="_blank" rel="noreferrer">View @{chessComProfile.username} <ExternalLink size={12}/></a>}</div><div className="import-controls"><input value={chessComUsername} onChange={e=>setChessComUsername(e.target.value)} placeholder="Chess.com username" aria-label="Chess.com username"/><button className="primary" disabled={busy} onClick={connectChessCom}><CloudDownload size={15}/>{busy?"Connecting…":chessComProfile?"Load latest 50 games":"Connect & import last 50"}</button></div><p className="micro">Uses Chess.com’s public, read-only API. No password or token required. ZeroHeroChess is independent and not affiliated with Chess.com.</p></section></>}{gameArchiveTab==="site"&&siteGamesError&&<div className="mw-online-feedback is-error">{siteGamesError}</div>}<div className="game-filters"><span>TIME CONTROL</span>{["All","bullet","blitz","rapid","classical","other"].map(t=><button key={t} className={timeFilter===t?"chip active":"chip"} onClick={()=>setTimeFilter(t)}>{t==="All"?"All games":t==="other"?"Other / daily":t[0].toUpperCase()+t.slice(1)}</button>)}</div><div className="searchbox"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search players or openings"/></div><section className="card mw-my-games-card">{siteGamesBusy&&gameArchiveTab==="site"?<Empty icon={Activity} title="Loading your ZeroHeroChess archive…" text="Fetching your completed Casual and Competitive matches."/>:shownGames.length===0?<Empty icon={Activity} title={gameArchiveTab==="site"?(siteGames.length===0?"No ZeroHeroChess games yet":"No games in this filter"):(games.length===0?"No imported games yet":"No games in this filter")} text={gameArchiveTab==="site"?(siteGames.length===0?"Your completed Casual and Competitive games will automatically appear here.":"Try another time control or choose All games."):(games.length===0?"Import your public Chess.com or your other chess account games in Imported training data.":"Try another time control or choose All games.")}/>:<><div className="mw-games-table-head"><span>TIME CONTROL</span><span>PLAYERS</span><span>ACCURACY</span><span>MOVES</span><span>DATE</span><span>RESULT</span><span></span></div><div className="mw-games-list">{shownGames.map(g=>{const time=getGameTimeMeta(g),moveCount=getGameMoveCount(g),accuracy=g.accuracy;return <article className="mw-game-list-row" key={g.id}><div className="mw-game-time"><span className="mw-game-time-emoji" aria-hidden="true">{time.emoji}</span><span><b>{time.label}</b><small>{g.timeControl||time.control}</small></span></div><div className="mw-game-players"><div><span className="mw-player-piece white">♔</span><b>{g.white}</b><small className="mw-player-rating">{g.whiteRating?g.whiteRating.toLocaleString()+" Elo":"Rating unavailable"}</small>{g.userColor==="white"&&<em>YOU</em>}</div><div><span className="mw-player-piece black">♚</span><b>{g.black}</b><small className="mw-player-rating">{g.blackRating?g.blackRating.toLocaleString()+" Elo":"Rating unavailable"}</small>{g.userColor==="black"&&<em>YOU</em>}</div><small>{g.opening||"Unclassified"}{g.eco&&g.eco!=="—"?" · "+g.eco:""} · {g.gameType||g.source||"Imported"}</small></div><div className="mw-game-accuracy"><div><span>W</span><b>{Number.isFinite(accuracy?.white)?accuracy.white+"%":"—"}</b></div><div><span>B</span><b>{Number.isFinite(accuracy?.black)?accuracy.black+"%":"—"}</b></div>{accuracy?.method&&<small>Engine est.</small>}</div><div className="mw-game-moves">{moveCount===null?"—":moveCount}<small>moves</small></div><div className="mw-game-date">{g.date||"—"}</div><div className={"mw-game-result "+(g.outcome||"")}>{g.result||"—"}<small>{g.outcome==="win"?"Win":g.outcome==="loss"?"Loss":g.outcome==="draw"?"Draw":""}</small></div><button className="mw-game-analyse-btn" disabled={!g.pgn} title={g.pgn?"Open full game analysis":"This game has no PGN move data"} onClick={()=>{setSelectedGame(g);setReviewPly(0);setReviewSelectedMovePly(null);setReviewAnalysis(null);setReviewProgress(0);setReviewBusy(false);setPage("game-analysis")}}><Activity size={14}/> Analyse</button></article>})}</div><div className="mw-games-footnote">Accuracy appears after Stockfish review and is an estimate, not the official Chess.com or your other chess account accuracy score.</div></>}</section></>}
{page==="puzzle-solve"&&<section className="mw-unlimited-page">
 <div className="mw-unlimited-toolbar">
  {puzzleMode==="rush"&&rushMode>0&&<div className="mw-rush-status"><div className="mw-rush-status-title"><small>ZEROHEROCHESS · PUZZLE RUSH</small><b>{rushMode}-MINUTE RUN</b></div><div className="mw-rush-status-stat"><small>SCORE</small><b>{rushScore}</b></div><div className="mw-rush-status-stat"><small>PERSONAL BEST</small><b>{rushBest}</b></div><div className="mw-rush-status-stat"><small>ATTEMPTS LEFT</small><b>{3-rushMistakes} / 3</b></div><button className="chip" onClick={()=>{if(rushActive)finishPuzzleRush();setRushMode(0);setPage("puzzles")}}>Exit</button></div>}
  <button className="chip" onClick={()=>{if(rushActive)finishPuzzleRush();setPage("puzzles")}}><ArrowRight size={15} style={{transform:"rotate(180deg)"}}/> Puzzle library</button>
  <div><small>{puzzleMode==="rush"?"PUZZLE RUSH":puzzleMode==="daily"?"DAILY CHALLENGE":puzzleMode==="classic"?"CLASSIC TRAINING":"TACTICAL THEME"}</small><b>{PUZZLE_THEMES.find(x=>x[0]===puzzleTheme)?.[1]||"Mixed tactics"}</b></div>
  <label>THEME<select value={puzzleTheme==="daily"?"mix":puzzleTheme} onChange={e=>startUnlimitedPuzzle(e.target.value)} disabled={busy}><option value="mix">Mixed tactics</option>{PUZZLE_THEMES.filter(([v])=>v!=="daily"&&v!=="mix").map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
 </div>
 <div className={"mw-unlimited-heading"+(puzzleMode==="rush"&&rushMode>0?" mw-rush-heading":"")}><small>{puzzleMode==="rush"?"PUZZLE RUSH · "+rushMode+" MINUTES":puzzleMode==="daily"?"DAILY CHALLENGE":"PUZZLE ELO · "+puzzleRating}</small><h1>{puzzleDone?(puzzleMode==="rush"?"Run complete":"Position solved"):puzzle?"Find the best move":"Your next puzzle"}</h1><p>{puzzleDone?(puzzleMode==="rush"?"Run finished. Review your score and restart whenever you're ready.":"Great calculation. Load another position whenever you're ready."):puzzleMode==="rush"?"Solve the position. Correct moves advance automatically; each mistake uses one attempt.":"Take your time. Look for checks, captures and threats."}</p></div>
 <div className="mw-unlimited-layout">
  <section className="mw-unlimited-board-card">
   <div className="mw-unlimited-board-head"><b>{puzzleDone?"Solved":puzzle?"Your move":"Preparing board"}</b><span>RATING {puzzle?.rating??"—"}</span></div>
   {puzzle?<><div className="mw-unlimited-board"><Board key={puzzleFen} fen={puzzleFen} onMove={tryPuzzleMove} orientation={puzzleOrientation} disabled={puzzleDone||busy}/></div><div className="mw-unlimited-board-foot"><span>{puzzleDone?"Solution completed":(puzzleFen.split(" ")[1]==="w"?"White":"Black")+" to move"}</span><span>{Math.min(puzzleIndex,puzzle.solution.length)} / {puzzle.solution.length} plies</span></div><div className="puzzle-stat-track"><span style={{width:Math.min(100,puzzleIndex/Math.max(1,puzzle.solution.length)*100)+"%"}}/></div></>:<Empty icon={Puzzle} title={busy?"Loading a verified puzzle…":"Puzzle unavailable"} text={puzzleMessage||"Try loading another position."}/>}
  </section>
  <aside className="mw-unlimited-coach">
   {puzzleMode==="rush"&&rushMode>0?<div className="mw-rush-dedicated-panel">
    <div className="mw-rush-side-panel">
     <div className="mw-rush-side-clock"><small>TIME REMAINING</small><b className={rushRemaining<=30?"urgent":""}>{Math.floor(rushRemaining/60)}:{String(rushRemaining%60).padStart(2,"0")}</b></div>
     <div className="mw-rush-side-mistakes"><small>ATTEMPTS</small><div className="mw-rush-attempts" aria-label={rushMistakes+" of 3 attempts used"}>{[0,1,2].map(index=><i key={index} className={index<rushMistakes?"used":""} aria-label={index<rushMistakes?"Attempt used":"Attempt available"}>×</i>)}</div><span className="mw-rush-attempt-count">{3-rushMistakes} remaining</span></div>
      <div className="mw-rush-combo-readout"><small>COMBO</small><div><b>{rushCombo}</b><span>BEST {rushBestCombo}</span></div></div>
    </div>
    <div className="mw-rush-side-score"><small>PUZZLES SOLVED</small><strong>{rushScore}</strong></div>
    <p>{rushActive?"Solve each puzzle to move straight to the next one. Three mistakes end the run.":"Your Puzzle Rush result is ready."}</p>
    {puzzleMessage&&<div className={"feedback mw-rush-feedback "+(puzzleDone?"good":"")}>{puzzleMessage}</div>}
    <div className="mw-rush-panel-actions">
     <button className="primary full" disabled={busy} onClick={()=>startPuzzleRush(rushMode)}><RefreshCw size={15}/>{busy?"Loading fresh run…":"Restart run"}</button>
     <button className="chip full" onClick={()=>{setRushMode(0);setPage("puzzles")}}>Back to puzzle modes</button>
    </div>
   </div>:<>
   <div className="puzzle-coach-icon"><Brain size={20}/></div><small className="eyebrow">CALCULATION COACH</small><h3>{puzzleDone?"Pattern recognised. Well done.":puzzle?"Pause. Calculate. Then move.":"Get ready to calculate."}</h3>
   <p>Before moving, scan for forcing moves in this order. Then calculate your opponent’s best reply.</p>
   <div className="puzzle-thinking-list"><div><b>01</b><span><strong>Checks</strong><small>Can you force the king to react?</small></span></div><div><b>02</b><span><strong>Captures</strong><small>Is a valuable piece loose?</small></span></div><div><b>03</b><span><strong>Threats</strong><small>What is the opponent missing?</small></span></div></div>
   {puzzleMessage&&<div className={puzzleDone?"feedback good":"feedback"}>{puzzleMessage}</div>}
   <button className="primary full" disabled={busy} onClick={()=>startUnlimitedPuzzle(puzzleTheme==="daily"?"mix":puzzleTheme)}><RefreshCw size={15}/>{busy?"Loading…":puzzleTheme==="daily"?"Next puzzle · classic":"Next puzzle"}</button>
   <div className="mw-unlimited-stats"><span><small>SOLVED TODAY</small><b>{dailyTasks.puzzles}</b></span><span><small>TOTAL SOLVED</small><b>{solved}</b></span><span><small>PUZZLE ELO</small><b>{puzzleRating}</b></span></div>
   </>}
  </aside>
 </div>
</section>}
{page==="puzzles"&&<><section className="puzzle-hub-hero">
  <div className="puzzle-hub-copy"><small><Target size={13}/> ZEROHEROCHESS · TACTICAL TRAINING</small><h1>Sharpen your <em>chess instincts.</em></h1><p>Find forcing moves, recognise tactical patterns and build calculation habits with positions from real games.</p><div className="puzzle-hub-actions"><button className="puzzle-hero-primary" disabled={busy} onClick={()=>startUnlimitedPuzzle("mix")}><Puzzle size={16}/>{busy?"Loading…":"Start a puzzle"}</button><span><ShieldCheck size={14}/> Lichess puzzle database</span></div></div>
  <div className="puzzle-hub-art"><span>♞</span><b>THINK DEEPER.</b><small>SEE THE WHOLE BOARD.</small></div>
</section>
<section className="mw-puzzle-elo-panel"><div><small>PERSONAL PUZZLE RATING</small><strong>{puzzleRating} <span>ELO</span></strong><p>Your rating tracks completed puzzle practice. Choose a level below to make the next session easier or harder.</p></div><div className="mw-elo-meter"><span style={{width:Math.max(0,Math.min(100,(puzzleRating-400)/26))+"%"}}/></div><div className="mw-leaderboard"><div><small>COMMUNITY RANKING</small><b>Top solvers</b></div>{leaderboard.length?leaderboard.map((player,i)=><div className="mw-leader-row" key={player.user_id}><span>{i+1}</span><b>{player.display_name||"Player"}</b><strong>{player.puzzle_elo} <small>ELO</small></strong></div>):<p>{leaderboardStatus}</p>}</div></section>
<section className="puzzle-mode-grid">
  <button className="puzzle-mode-card mode-classic" onClick={()=>startUnlimitedPuzzle("mix")} disabled={busy}><span className="puzzle-mode-icon"><Puzzle/></span><small>UNLIMITED PRACTICE</small><b>Classic puzzles</b><p>Train with mixed tactical positions and keep building your pattern recognition.</p><strong>Start solving <ArrowRight size={15}/></strong></button>
  <button className="puzzle-mode-card mode-daily" onClick={()=>startUnlimitedPuzzle("daily")} disabled={busy}><span className="puzzle-mode-icon"><Trophy/></span><small>DAILY CHALLENGE</small><b>Today's puzzle</b><p>Take on the daily position and add a focused session to your routine.</p><strong>Play daily puzzle <ArrowRight size={15}/></strong></button>
  <button className="puzzle-mode-card mode-rush-3" onClick={()=>startPuzzleRush(3)} disabled={busy||rushActive}><span className="puzzle-mode-icon"><Trophy/></span><small>ARCADE CHALLENGE</small><b>Puzzle Rush · 3 min</b><p>Solve as many ZeroHero puzzles as you can. You have three attempts; each mistake costs 10 seconds and resets your combo. The puzzle set rises in difficulty.</p><strong>Start 3-minute rush <ArrowRight size={15}/></strong></button>
  <button className="puzzle-mode-card mode-rush-5" onClick={()=>startPuzzleRush(5)} disabled={busy||rushActive}><span className="puzzle-mode-icon"><Target/></span><small>ENDURANCE CHALLENGE</small><b>Puzzle Rush · 5 min</b><p>A longer ZeroHero challenge with three attempts, rising difficulty, combo bonuses and a 10-second penalty per mistake.</p><strong>Start 5-minute rush <ArrowRight size={15}/></strong></button>
  <button className="puzzle-mode-card mode-themes" onClick={()=>document.getElementById("mw-puzzle-themes")?.scrollIntoView({behavior:"smooth",block:"start"})}><span className="puzzle-mode-icon"><Brain/></span><small>TRAIN A WEAKNESS</small><b>Tactical themes</b><p>Choose forks, pins, endgames, mating patterns and other skills to practise.</p><strong>Explore themes <ArrowRight size={15}/></strong></button>
</section>
<div className="puzzle-stats-row">
  <div className="puzzle-stat"><span className="puzzle-stat-icon"><Check size={16}/></span><div><small>SOLVED TODAY</small><b>{dailyTasks.puzzles}<i>/10</i></b><div className="puzzle-stat-track"><span style={{width:Math.min(100,dailyTasks.puzzles*10)+"%"}}/></div></div></div>
  <div className="puzzle-stat"><span className="puzzle-stat-icon"><Trophy size={16}/></span><div><small>TOTAL SOLVED</small><b>{solved}</b><em>All-time practice</em></div></div>
  <div className="puzzle-stat"><span className="puzzle-stat-icon"><Target size={16}/></span><div><small>YOUR PUZZLE ELO</small><b>{puzzleRating}</b><em>Adaptive difficulty</em></div></div>
  <div className="puzzle-stat"><span className="puzzle-stat-icon"><Brain size={16}/></span><div><small>FOCUS SKILL</small><b className="puzzle-focus-value">{PUZZLE_THEMES.find(x=>x[0]===puzzleTheme)?.[1]||"Mixed tactics"}</b><em>Selected theme</em></div></div>
</div>
<section className="mw-puzzle-milestones"><div className="puzzle-block-heading"><div><small className="eyebrow">YOUR PROGRESS</small><h2>🏆 Puzzle milestones</h2><p>Badges unlock automatically as you solve puzzles. Your progress is saved to your ZeroHeroChess account.</p></div></div><div className="mw-puzzle-milestone-grid">{[{icon:"🧩",label:"First solve",target:1},{icon:"🎯",label:"10 puzzles",target:10},{icon:"🔥",label:"50 puzzles",target:50},{icon:"🏅",label:"100 puzzles",target:100},{icon:"👑",label:"250 puzzles",target:250}].map(m=>{const unlocked=solved>=m.target;return <article className={"mw-puzzle-milestone "+(unlocked?"unlocked":"")} key={m.target}><span>{m.icon}</span><b>{m.label}</b><small>{unlocked?"Unlocked":Math.min(solved,m.target)+" / "+m.target}</small><div><i style={{width:Math.min(100,solved/m.target*100)+"%"}}/></div></article>})}</div></section>
<section className="puzzle-library-block" id="mw-puzzle-themes"><div className="puzzle-block-heading"><div><small className="eyebrow">CHOOSE YOUR TRAINING</small><h2>Explore puzzle themes</h2><p>Pick a skill to sharpen. Start with the fundamentals or challenge yourself with deeper combinations.</p></div><label className="puzzle-difficulty-control">ADAPTIVE LEVEL<select value={puzzleDifficulty} disabled={busy} onChange={e=>setPuzzleDifficulty(e.target.value)}><option value="easiest">Beginner</option><option value="easier">Easy</option><option value="normal">Standard</option><option value="harder">Advanced</option><option value="hardest">Expert</option></select></label></div>
<div className="puzzle-theme-search"><Search size={16}/><input aria-label="Search puzzle themes" value={puzzleThemeSearch} onChange={e=>setPuzzleThemeSearch(e.target.value)} placeholder="Search all puzzle themes — fork, pin, endgame, mate…"/><span>{PUZZLE_THEMES.filter(([value,label])=>(value+" "+label).toLowerCase().includes(puzzleThemeSearch.toLowerCase())).length} themes</span></div><div className="puzzle-category-grid">{PUZZLE_SECTIONS.map((section,index)=>{const Icons=[Trophy,BookOpen,Target,Brain,Crown,ShieldCheck,Activity,BarChart3,Library,ArrowRight];const Icon=Icons[index]||Puzzle;const themes=section.themes.filter(theme=>{const item=PUZZLE_THEMES.find(x=>x[0]===theme);return item&&(theme+" "+item[1]).toLowerCase().includes(puzzleThemeSearch.toLowerCase())});if(puzzleThemeSearch&&!themes.length)return null;return <article className={"puzzle-category-card puzzle-category-"+index} key={section.title}><button type="button" className="puzzle-category-top puzzle-category-toggle" aria-expanded={expandedPuzzleSections.has(section.title)||!!puzzleThemeSearch} onClick={()=>setExpandedPuzzleSections(previous=>{const next=new Set(previous);next.has(section.title)?next.delete(section.title):next.add(section.title);return next})}><span><Icon size={17}/></span><b>{section.title}</b><small>{themes.length} themes</small><ChevronRight size={15} className={(expandedPuzzleSections.has(section.title)||!!puzzleThemeSearch)?"expanded":""}/></button><p>{section.note}</p>{(expandedPuzzleSections.has(section.title)||!!puzzleThemeSearch)&&<div className="puzzle-category-chips">{themes.map(theme=>{const item=PUZZLE_THEMES.find(x=>x[0]===theme);return item?<button type="button" key={theme} className={puzzleTheme===theme?"puzzle-theme active":"puzzle-theme"} disabled={busy} onClick={()=>startUnlimitedPuzzle(theme)}>{item[1]}</button>:null})}</div>}</article>})}</div>
<div className="puzzle-all-themes"><label>SELECTED TRAINING THEME<select value={puzzleTheme} onChange={e=>startUnlimitedPuzzle(e.target.value)}>{PUZZLE_THEMES.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label><button className="chip" disabled={busy} onClick={()=>startUnlimitedPuzzle(puzzleTheme==="daily"?"mix":puzzleTheme)}><RefreshCw size={14}/> Load another position</button></div>
</section>
<div className="puzzle-session-heading"><div><small className="eyebrow">YOUR TRAINING SESSION</small><h2>{puzzleTheme==="daily"?"Daily puzzle":PUZZLE_THEMES.find(x=>x[0]===puzzleTheme)?.[1]||"Mixed tactics"}</h2></div><span className="puzzle-live-source"><span/> ZEROHERO PUZZLE FEED</span></div>
<div className="puzzle-grid puzzle-session-grid"><section className="card puzzle-board-card"><div className="card-head"><b>{puzzleDone?"Position solved":puzzle?"Find the strongest continuation":"Your next position"}</b><span className="pill">RATING {puzzle?.rating??"—"}</span></div>{puzzle?<><Board key={puzzleFen} fen={puzzleFen} onMove={tryPuzzleMove} orientation={puzzleOrientation} disabled={puzzleDone||busy}/><div className="board-caption">{puzzleDone?"Solved — excellent calculation": "Find the best move · "+(puzzleFen.split(" ")[1]==="w"?"White":"Black")+" to move"}</div><div className="puzzle-solution-progress"><div><span>COMBINATION PROGRESS</span><b>{Math.min(puzzleIndex,puzzle.solution.length)} / {puzzle.solution.length} plies</b></div><div className="puzzle-stat-track"><span style={{width:Math.min(100,puzzleIndex/Math.max(1,puzzle.solution.length)*100)+"%"}}/></div></div><div className="puzzle-tags">{(puzzle.themes||[]).slice(0,8).map(tag=><span key={tag}>{tag.replace(/([A-Z])/g," $1").toLowerCase()}</span>)}</div></>:<Empty icon={Puzzle} title={busy?"Loading a verified puzzle…":"Puzzle unavailable"} text={puzzleMessage||"Try another theme or load a new position."}/>}</section>
<section className="card puzzle-info"><div className="puzzle-coach-icon"><Brain size={19}/></div><small className="eyebrow">CALCULATION COACH</small><h3>{puzzleDone?"Pattern recognised. Well done.":puzzle?"Pause. Calculate. Then move.":"Ready for a challenge?"}</h3><p className="muted">Before moving, scan for forcing moves in this order: checks, captures and threats. Then calculate your opponent’s best reply.</p>{puzzleMessage&&<div className={puzzleDone?"feedback good":"feedback"}>{puzzleMessage}</div>}<div className="puzzle-thinking-list"><div><b>01</b><span><strong>Checks</strong><small>Can you force the king to react?</small></span></div><div><b>02</b><span><strong>Captures</strong><small>Is a valuable piece loose or defended?</small></span></div><div><b>03</b><span><strong>Threats</strong><small>What is the opponent missing?</small></span></div></div><div className="puzzle-actions"><button className="primary full" disabled={busy} onClick={()=>startUnlimitedPuzzle(puzzleTheme==="daily"?"mix":puzzleTheme)}><RefreshCw size={15}/> {busy?"Loading…":"Next puzzle"}</button><button className="chip full" disabled={busy} onClick={()=>startUnlimitedPuzzle("daily")}> <Trophy size={14}/> Today's daily challenge</button></div><a className="source-link" href="https://lichess.org/training/themes" target="_blank" rel="noreferrer">Explore Lichess training themes <ExternalLink size={13}/></a><small className="micro">Puzzle positions, ratings, themes and solutions are provided by Lichess. Every played move is checked against the puzzle solution.</small></section></div></>}{page==="endgames"&&<><Heading eyebrow="LICHESS ENDGAME TRAINING" title="Endgame study" description="Practise practical endgame positions with exercises from the Lichess puzzle database. Choose the ending you want to master."/><section className="card endgame-study-card"><div className="endgame-controls"><label>ENDGAME TYPE<select value={endgameTheme} onChange={e=>{setEndgameTheme(e.target.value);loadEndgamePuzzle(e.target.value)}}>{[["rookEndgame","Rook endings"],["pawnEndgame","Pawn endings"],["bishopEndgame","Bishop endings"],["knightEndgame","Knight endings"],["queenEndgame","Queen endings"],["queenRookEndgame","Queen and rook endings"],["oppositeBishops","Opposite-coloured bishops"],["sameBishops","Same-coloured bishops"]].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><button className="primary" disabled={endgameBusy} onClick={()=>loadEndgamePuzzle()}><RefreshCw size={15}/>{endgameBusy?"Loading…":"New endgame exercise"}</button></div><div className="endgame-layout"><div><Board key={endgameFen} fen={endgameFen} onMove={tryEndgameMove} orientation={endgameFen.split(" ")[1]==="b"?"Black":"White"}/><div className="board-caption">{endgameDone?"Exercise completed":endgamePuzzle?"Find the best move · "+(endgameFen.split(" ")[1]==="w"?"White":"Black")+" to move":"Load an exercise to begin"}</div></div><div className="endgame-explanation"><small className="eyebrow">ENDGAME WORKOUT · LICHESS</small><h3>{endgameDone?"Position solved":endgamePuzzle?"Your move":"Build your technique"}</h3><p>{endgameMessage}</p>{endgamePuzzle&&<><div className="endgame-meta"><span>Rating <b>{endgamePuzzle.rating||"—"}</b></span><span>Theme <b>{(endgamePuzzle.themes||[]).slice(0,3).join(", ")}</b></span></div><div className="task-progress"><span style={{width:(endgameIndex/Math.max(1,endgamePuzzle.solution.length)*100)+"%"}}/></div></>}<button className="primary full" disabled={endgameBusy} onClick={()=>loadEndgamePuzzle()}><RefreshCw size={15}/> Next endgame position</button><a className="source-link" href="https://lichess.org/training/themes" target="_blank" rel="noreferrer">Lichess endgame puzzle themes <ExternalLink size={13}/></a></div></div></section><div className="card endgame-principles"><h3>What to calculate in every endgame</h3><div className="principle-grid"><div><b>King activity</b><p>Bring your king toward the centre and active targets.</p></div><div><b>Passed pawns</b><p>Calculate pawn races and know when to create or stop a passer.</p></div><div><b>Rook activity</b><p>Place rooks behind passed pawns and seek active checks.</p></div><div><b>Opposition</b><p>In king-and-pawn endings, calculate opposition and key squares.</p></div></div></div></>}
{page==="middlegame"&&<><Heading eyebrow="YOUR OPENING → YOUR MIDDLEGAME" title="Middlegame plans" description="Choose an opening from your own repertoire or the opening library. Study the position that follows your line, compare opening database continuations and explore the plans from there."/><section className="card middle-opening-picker"><label>CHOOSE THE OPENING YOU WANT TO STUDY<select value={middlePlanId} onChange={e=>loadMiddlePlan(e.target.value)}><option value="">Select an opening…</option><optgroup label="My repertoire">{repertoire.filter(x=>x.moves?.trim()).map(x=><option key={"rep:"+x.id} value={"rep:"+x.id}>{x.name} · {x.colour}</option>)}</optgroup><optgroup label="Opening library">{OPENING_LIBRARY.map(x=><option key={"lib:"+x.id} value={"lib:"+x.id}>{x.name} · {x.eco}</option>)}</optgroup></select></label><p>Your middlegame study now starts from the moves in the selected opening, not from an unrelated preset.</p></section>{middlePlanData&&<section className="card middlegame-study"><div className="middlegame-position"><BoardPreview fen={middlePlanData.fen||START} orientation={middlePlanData.fen?.split(" ")[1]==="b"?"Black":"White"}/><div className="middle-board-actions"><button className="chip" disabled={!middlePlanData.baseFen||middlePlanData.fen===middlePlanData.baseFen} onClick={()=>loadMiddlePlan(middlePlanId)}>Back to opening position</button></div></div><div className="middlegame-content"><small className="eyebrow">YOUR SELECTED OPENING</small><h3>{middlePlanData.openingName}</h3><p>{middlePlanData.openingDescription}</p><h3>The middlegame plan</h3><p>{middlePlanData.plan}</p><section className="zh-middle-plan-explainer"><div><small>WHY THIS PLAN WORKS</small><p>{middlePlanData.planWhy||"The plan connects your pawn structure to a concrete target. A well-timed pawn break opens lines for your better-placed pieces, while improving your least active piece keeps the position coordinated."}</p></div><div><small>IDEAS TO LOOK FOR</small><ul><li>Identify the pawn break that challenges the opponent’s centre.</li><li>Improve your least active piece before starting a pawn attack.</li><li>Use open or half-open files and keep your king safe.</li><li>Compare the master continuations and ask what each move threatens.</li></ul></div><div><small>COACH CHECKLIST</small><p>Before choosing a move, check forcing replies, loose pieces, king safety and whether the pawn structure is about to change.</p></div></section>{middlePlanBusy&&<small>Loading opening database continuations…</small>}{middlePlanData.unavailable&&<small>Lichess Masters statistics are temporarily unavailable. The position and plan guide remain available.</small>}{middlePlanData.stats&&<><div className="master-stat-strip"><span><b>{(middlePlanData.stats.white||0)+(middlePlanData.stats.draws||0)+(middlePlanData.stats.black||0)}</b> master games</span><span><b>{middlePlanData.stats.moves?.length||0}</b> candidate moves</span></div><div className="master-moves"><b>Explore master continuations from this position</b>{(middlePlanData.stats.moves||[]).slice(0,6).map(m=><button type="button" className="middle-master-move" key={m.uci} onClick={()=>exploreMiddleMove(m.uci)}><strong>{m.san}</strong><small>{m.white+m.draws+m.black} games · {m.white}W / {m.draws}D / {m.black}B</small><span>Explore</span></button>)}</div></>}{middlePlanData.planPrompt&&<div className="plan-quiz"><b>{middlePlanData.planPrompt}</b>{middlePlanData.planOptions.map(o=><button key={o} className={middlePlanAnswer===o?"plan-answer chosen":"plan-answer"} onClick={()=>{setMiddlePlanAnswer(o);setMiddlePlanFeedback(o===middlePlanData.planAnswer?middlePlanData.planWhy:"Not quite. Revisit the pawn structure and the main point of the position.")}}>{o}</button>)}{middlePlanFeedback&&<p className={middlePlanAnswer===middlePlanData.planAnswer?"plan-feedback correct":"plan-feedback"}>{middlePlanFeedback}</p>}</div>}</div></section>}{!middlePlanData&&<section className="card middle-empty"><Brain size={28}/><b>Select an opening to build your middlegame study</b><p>Choose one of your saved repertoire lines or any opening from the library above.</p></section>}</>}{page==="opening-study"&&(()=>{const chessComLines=getSavedChessComPersonalRepertoireLines(repertoire,openingStudySide);const groups=Object.values(repertoire.filter(item=>item.moves?.trim()&&(openingStudySide==="All"||item.colour===openingStudySide)).reduce((acc,item)=>{const info=getRepertoireGroupInfo(item);if(!acc[info.key])acc[info.key]={...info,items:[],representative:item};acc[info.key].items.push(item);return acc;},{}));return <><Heading eyebrow="ACTIVE RECALL · OPENING TRAINING" title="Variation Training" description="Choose an opening, select a variation and practise its prepared lines in sequence. Correct moves trigger automatic opponent replies." action="Opening Library" onAction={()=>setPage("openings")}/><section className="mw-practice-lines-hub"><section className="card zh-chesscom-trainer-pack"><div className="zh-chesscom-trainer-pack-head"><div><small>YOUR PERSONAL CHESS.COM REPERTOIRE</small><h2>Train all selected lines together</h2><p>Every Chess.com line you added in Repertoire is combined into one continuous Variation Trainer session. The trainer moves to the next line automatically and reviews mistakes at the end.</p></div><div className="zh-chesscom-trainer-pack-count"><b>{chessComLines.length}</b><span>selected lines</span></div></div><div className="zh-chesscom-trainer-pack-foot"><span>{chessComLines.filter(item=>item.colour==="White").length} White · {chessComLines.filter(item=>item.colour==="Black").length} Black</span><button type="button" className="primary" disabled={!chessComLines.length} onClick={()=>startChessComPersonalTrainer(chessComLines)}><Target size={15}/> Train all {chessComLines.length} lines</button></div>{!chessComLines.length&&<small className="zh-chesscom-trainer-pack-empty">Add lines from Repertoire → My Chess.com repertoire to build this combined session.</small>}</section><div className="opening-library-sides mw-opening-trainer-sides"><span>PRACTISE AS</span>{["All","White","Black"].map(side=><button type="button" key={side} className={openingStudySide===side?"chip active":"chip"} onClick={()=>setOpeningStudySide(side)}>{side}</button>)}</div><div className="mw-practice-lines-hub-head"><div><small>YOUR SELECTED OPENINGS</small><h2>Choose an opening to train</h2><p>Select one of your saved openings to open its own page, explore variations and practise the lines.</p></div><span>{groups.length} {groups.length===1?"opening":"openings"}</span></div>{groups.length===0?<div className="mw-practice-lines-empty"><BookOpen size={28}/><b>No selected openings yet</b><p>Open the Opening Library, choose an opening and add at least one variation to your repertoire. It will appear here as a card.</p><button className="primary" onClick={()=>setPage("openings")}>Explore Opening Library <ArrowRight size={14}/></button></div>:<><div className="mw-practice-lines-opening-carousel zh-repertoire-carousel" id="zh-practice-lines-carousel" tabIndex="0" aria-label="Your selected openings for practice">{groups.map((group,index)=>{const item=group.representative;const preview=new Chess();try{preview.loadPgn(item.moves||"")}catch{}const history=preview.history({verbose:true});const board=new Chess();for(const move of history.slice(0,Math.min(6,history.length)))board.move({from:move.from,to:move.to,promotion:move.promotion||"q"});return <button type="button" className="zh-repertoire-opening-card" key={group.key} onClick={()=>{if(group.library)openLibraryVariationPage(group.library,"opening-study");else{setSelectedRepertoireOpening(item);setPage("repertoire-opening")}}}><div className="zh-repertoire-opening-board"><Board fen={board.fen()} disabled orientation={item.colour==="Black"?"Black":"White"}/></div><div className="zh-repertoire-opening-copy"><small>{String(index+1).padStart(2,"0")} · {group.library?.eco||item.eco||"CUSTOM"} · {(item.colour||"Imported").toUpperCase()}</small><b>{group.library?.name||item.name}</b><span>{group.items.length} saved {group.items.length===1?"line":"lines"} · {group.items.filter(line=>line.moves?.trim()).length} playable</span><em>Open variations &amp; practice lines <ChevronRight size={15}/></em></div></button>})}</div><div className="zh-repertoire-carousel-hint"><span>←</span> SWIPE OR DRAG TO EXPLORE <span>→</span></div></>}</section></>})()}{page==="opening-drill"&&<section className="mw-opening-drill-page">
  <div className="mw-opening-drill-top">
    <button className="mw-opening-drill-back" onClick={()=>{setDrill(null);setDrillQueue([]);setDrillQueueIndex(0);setDrillMissedQueue([]);setDrillQueuePhase("main");setActiveRecallSession(false);setPage(drill?.returnPage||"opening-study")}}>← Back to Practice Lines</button>
    <div><small>ACTIVE RECALL · REPERTOIRE TRAINING</small><b>{drillQueue.length?("LINE "+(drillQueueIndex+1)+" / "+drillQueue.length+(activeRecallSession?(drillQueuePhase==="review"?" · MISTAKE REVIEW":" · FIRST PASS"):"")):"SAVED REPERTOIRE"}</b></div>
    <span>{drill?drill.colour+" repertoire":"Training"}</span>
  </div>
  {drill?<><div className="mw-opening-drill-title"><small>YOUR NEXT MOVE IS HIDDEN</small><h1>{blindfoldMode?"Hidden opening":drill.name}</h1><p>{blindfoldMode?"Blindfold test: recall the position without opening-name cues. ":""}Play the line from memory. Correct moves trigger the opponent’s prepared reply automatically.</p></div>
  <div className="mw-opening-drill-layout">
    <section className="mw-opening-drill-board-panel">
      <div className="mw-opening-drill-board-head"><span>{drillIndex>=drill.moves.length?"LINE COMPLETED":"YOUR TURN"}</span><b>{Math.min(drillIndex+1,drill.moves.length)} / {drill.moves.length} half-moves</b></div>
      <div className="mw-opening-drill-board"><Board key={drillFen} fen={drillFen} onMove={playDrillMove} orientation={drill.colour} onDoubleClickSquare={openPreferredMovePicker} arrows={drillHint&&drill.moves[drillIndex]?[{from:drill.moves[drillIndex].uci.slice(0,2),to:drill.moves[drillIndex].uci.slice(2,4)}]:[]}/>
      {movePicker&&<div className="mw-preferred-move-panel"><div><b>Choose your preferred move</b><small>Double-click a piece to compare its legal moves.</small></div><div className="mw-preferred-move-options">{movePicker.options.map(option=><button type="button" key={option.uci} disabled={preferredMoveBusy} className={drill.moves[drillIndex]?.uci===option.uci?"selected":""} onClick={()=>choosePreferredMove(option.uci)}>{option.san}</button>)}</div>{preferredMoveBusy&&<small>Building a legal continuation from the opening database…</small>}<button type="button" className="mw-preferred-original" onClick={restoreOriginalTheory}>Use Original theory for this exercise</button></div>}
      <p className="mw-preferred-move-help">Double-click a piece’s square to choose a different legal move and adapt this line to your style.</p></div>
      <div className="mw-drill-eval" aria-live="polite" aria-label="Live position evaluation">
       <div className="mw-drill-eval-label"><span>LIVE EVALUATION</span><b>{drillEvaluation?.mate!==null&&drillEvaluation?.mate!==undefined?"M"+Math.abs(drillEvaluation.mate):drillEvaluation?.score!==null&&drillEvaluation?.score!==undefined?(drillEvaluation.score>0?"+":"")+drillEvaluation.score.toFixed(2):drillEvaluationBusy?"Analysing…":"—"}</b></div>
       <div className="mw-drill-eval-track" role="img" aria-label={drillEvaluation?"White winning chance "+Math.round(evaluationWhiteChance(drillEvaluation))+" percent":"Evaluation pending"}>
        <span className="mw-drill-eval-white" style={{width:evaluationWhiteChance(drillEvaluation)+"%"}}/>
        <span className="mw-drill-eval-black" style={{width:(100-evaluationWhiteChance(drillEvaluation))+"%"}}/>
       </div>
       <div className="mw-drill-eval-foot"><span>WHITE {Math.round(evaluationWhiteChance(drillEvaluation))}%</span><span>{drillEvaluation?.source|| (drillEvaluationBusy?"Checking cloud & Stockfish":"Waiting for analysis")}</span><span>BLACK {100-Math.round(evaluationWhiteChance(drillEvaluation))}%</span></div>
      </div>
      <div className="mw-opening-drill-progress"><span style={{width:Math.min(100,drillIndex/drill.moves.length*100)+"%"}}/></div>
      <div className="mw-opening-drill-status"><span className={drillIndex>=drill.moves.length?"complete":""}>{drillMessage}</span><small>{drillIndex>=drill.moves.length?"All prepared moves completed":drillHint?"Hint is visible on the board":"No future moves are shown"}</small></div>
    </section>
    <aside className="mw-opening-drill-coach">
      {lineCelebration!=="none"&&<div className={"mw-line-celebration mw-celebration-"+lineCelebration} role="status"><b>{lineCelebration==="fireworks"?"✦ ✧ ✦":"🎉"}</b><span>Line completed!</span></div>}<div className="mw-opening-drill-coach-icon" aria-hidden="true"><Brain size={28} strokeWidth={2.2}/></div>
      <small>ZEROHEROCHESS COACH</small>
      <h2>{drillIndex>=drill.moves.length?"Excellent work!":drill.lastCorrectMove?"Good move.":"Find the move."}</h2>
      <p>{drillIndex>=drill.moves.length?"You completed this repertoire line. The opponent’s replies were played automatically.":drill.lastCorrectMove?explainMove(drill.lastCorrectMove):"Recall your saved line and play the next move. The answer stays hidden until you choose to reveal a hint."}</p>
      {<button className="mw-opening-drill-hint" onClick={()=>setBlindfoldMode(v=>!v)}>{blindfoldMode?"Turn off blindfold":"Blindfold mode"}</button>}{drill.moves[drillIndex]&&!drillHint&&!blindfoldMode&&<button className="mw-opening-drill-hint" onClick={()=>setDrillHint(true)}>Show move hint</button>}
      {drill.moves[drillIndex]&&drillHint&&<div className="mw-opening-drill-hint-note">Hint displayed on the board. Try to remember it before moving.</div>}
      <div className="mw-opening-drill-meta"><span>Opening</span><b>{blindfoldMode?"Hidden":drill.name}</b><span>Side</span><b>{drill.colour}</b><span>Queue</span><b>{drillQueueIndex+1} of {Math.max(1,drillQueue.length)} selected lines</b></div>
      {drillIndex>=drill.moves.length&&(activeRecallSession||drill.returnPage==="opening-variation-lines"?<div className="mw-opening-drill-auto-next" role="status"><b>{drillLineHadMistake?"Saved for another attempt":"Line remembered"}</b><span>{drillQueueIndex+1<drillQueue.length?"Loading your next selected line…":drillQueuePhase==="main"&&drillMissedQueue.length?"First pass complete · preparing mistake review…":drillQueuePhase==="review"&&drillMissedQueue.length?"Repeating remaining mistakes…":"Session complete · returning to Variation Training…"}</span></div>:drillQueue.length>1?<button className="mw-opening-drill-next" onClick={nextQueuedDrill}>{drillQueueIndex+1<drillQueue.length?"Next repertoire line →":"Finish session"}</button>:<button className="mw-opening-drill-next" onClick={()=>{setDrill(null);setDrillQueue([]);setDrillQueueIndex(0);setPage(drill?.returnPage||"opening-study");flash("Variation training completed — excellent work.")}}>Finish session</button>)}
    </aside>
  </div></>:<div className="mw-opening-drill-empty"><h2>Preparing your repertoire drill…</h2><p>If this stays here, return to Practice Lines and start again.</p></div>}
</section>}

{page==="coach-hub"&&(()=>{const events=coachLearning.events||[];const recent=events.slice(-30);const skills=["tactics","endgames","openings","middlegame"];const labels={tactics:"Tactics",endgames:"Endgames",openings:"Openings",middlegame:"Middlegame"};const stats=skills.map(skill=>{const rows=recent.filter(e=>e.skill===skill);const wins=rows.filter(e=>e.correct).length;return{skill,total:rows.length,wins,accuracy:rows.length?Math.round(wins/rows.length*100):null}});const weakest=[...stats].filter(x=>x.total).sort((a,b)=>(a.accuracy??100)-(b.accuracy??100))[0];const total=recent.length;const wins=recent.filter(e=>e.correct).length;return <><Heading eyebrow="YOUR PERSONAL CHESS ASSISTANT" title="Coach" description="A clear training dashboard that turns your recent practice into your next useful step."/><section className="card zh-coach-hero"><div><small>ZEROHEROCHESS · TRAINING INTELLIGENCE</small><h2>Make every session count.</h2><p>Coach uses your recorded training attempts to suggest what to practise next. It never invents game analysis.</p></div><div className="zh-coach-portrait-wrap">{coachCustomAvatar?<img className="zh-coach-custom-portrait" src={coachCustomAvatar} alt="Your Coach profile picture"/>:<CoachAvatar mood="calm" size="104"/>}<button type="button" className="zh-coach-edit-avatar" onClick={()=>document.getElementById("mw-coach-avatar-upload")?.click()}>✎ Edit picture</button></div></section><section className="card zh-coach-chat"><div className="zh-coach-chat-head"><div className="zh-coach-chat-portrait">{coachCustomAvatar?<img className="zh-coach-custom-portrait" src={coachCustomAvatar} alt="Coach profile picture"/>:<CoachAvatar mood="talk" size="66"/>}</div><div><small>YOUR CHESS COACH</small><h3>Coach Zero</h3><span>Here to explain the ideas behind the moves.</span></div><span className="zh-coach-online">READY</span></div><div className="zh-coach-speech"><b>Coach Zero says</b><p>{coachReply}</p></div><div className="zh-coach-quick-prompts"><button type="button" onClick={()=>askCoach("How do I find a middlegame plan?")}>Find a middlegame plan</button><button type="button" onClick={()=>askCoach("How do I spot tactics and avoid blunders?")}>Spot tactics</button><button type="button" onClick={()=>askCoach("How should I improve my training?")}>Improve my training</button></div><form className="zh-coach-ask" onSubmit={e=>{e.preventDefault();askCoach();}}><input value={coachPrompt} onChange={e=>setCoachPrompt(e.target.value)} placeholder="Ask Coach about openings, plans or tactics…"/><button className="primary" type="submit" disabled={!coachPrompt.trim()}>Ask <ArrowRight size={14}/></button></form><small className="zh-coach-chat-note">These are guided starter explanations. Position-specific engine explanations will appear when a game or board is connected.</small></section><div className="zh-coach-stat-grid"><article className="card"><small>RECENT ATTEMPTS</small><b>{total}</b><span>Last 30 recorded attempts</span></article><article className="card"><small>SUCCESS RATE</small><b>{total?Math.round(wins/total*100)+"%":"—"}</b><span>{wins} successful attempts</span></article><article className="card"><small>GAMES IMPORTED</small><b>{games.length}</b><span>Available in My Games</span></article></div><section className="card zh-coach-focus"><div><small className="eyebrow">YOUR NEXT TRAINING FOCUS</small><h3>{weakest?labels[weakest.skill]:"Start with a balanced session"}</h3><p>{weakest?"Your recent "+labels[weakest.skill].toLowerCase()+" attempts have the most room to improve ("+weakest.accuracy+"% successful). Slow down and review the explanation after each attempt.":"Complete a few puzzles and endgame exercises. Coach will use those results to suggest a focused session."}</p></div><div className="zh-coach-focus-actions"><button className="primary" onClick={()=>setPage(weakest?.skill==="endgames"?"endgames":weakest?.skill==="openings"?"opening-study":"puzzles")}>Start recommended practice <ArrowRight size={15}/></button><button className="chip" onClick={()=>setPage("games")}>Review my games</button></div></section><section className="card zh-coach-skills"><div className="card-head"><div><small className="eyebrow">TRAINING BREAKDOWN</small><h3>Skills snapshot</h3></div><span className="pill">Recent 30</span></div><div className="zh-coach-skill-list">{stats.map(item=><div className="zh-coach-skill" key={item.skill}><div><b>{labels[item.skill]}</b><span>{item.total?item.accuracy+"% success · "+item.total+" attempts":"No attempts yet"}</span></div><div className="zh-coach-track"><i style={{width:(item.accuracy??0)+"%"}}/></div></div>)}</div></section><section className="card zh-coach-next"><small className="eyebrow">COACH TRAINING ROUTINE</small><h3>A simple 20-minute session</h3><div className="zh-coach-routine"><button onClick={()=>setPage("puzzles")}><span>01</span><b>Calculation</b><small>5 minutes · solve carefully</small><ArrowRight size={15}/></button><button onClick={()=>setPage("middlegame")}><span>02</span><b>Position understanding</b><small>7 minutes · study a plan</small><ArrowRight size={15}/></button><button onClick={()=>setPage("endgames")}><span>03</span><b>Endgame technique</b><small>5 minutes · complete an exercise</small><ArrowRight size={15}/></button><button onClick={()=>setPage("games")}><span>04</span><b>Game review</b><small>3 minutes · revisit a key moment</small><ArrowRight size={15}/></button></div></section><section className="card zh-coach-recent"><div className="card-head"><h3>Recent practice</h3><span className="pill">{events.length} recorded</span></div>{events.length?<div className="zh-coach-event-list">{events.slice(-8).reverse().map((event,index)=><div key={event.at||index}><span className={event.correct?"good":"needs-work"}>{event.correct?"✓":"↻"}</span><b>{labels[event.skill]||event.skill}</b><small>{event.label||"Practice attempt"}</small><time>{event.at?new Date(event.at).toLocaleDateString():""}</time></div>)}</div>:<p className="micro">Your training history will appear here after you complete puzzles, endgame exercises or opening practice.</p>}</section></>})()}{page==="profile"&&<><Heading eyebrow="YOUR ZEROHEROCHESS PLAYER CARD" title="Profile" description="Your chess identity, connected accounts, milestones and personal bests."/>
<section className="card mw-profile-panel mw-player-card"><div className="mw-player-card-top"><div className="mw-player-avatar">{profileAvatar}</div><div><small>PLAYER PROFILE</small><h2>{profileDisplayName||"Chess player"}</h2><span>@{profileHandle||"your_username"}</span>{profileBio&&<p>{profileBio}</p>}{favouriteOpening&&<small>♟ Favourite opening: {favouriteOpening}</small>}<small>🎯 Goal: {trainingGoal}</small></div></div>
<div className="mw-player-card-stats"><div><b>{games.length}</b><small>Games imported</small></div><div><b>{solved}</b><small>Puzzles solved</small></div><div><b>{repertoire.length}</b><small>Opening lines</small></div></div></section>
<section className="card mw-profile-panel"><div className="anime-settings-heading"><span>♙</span><div><b>Player identity</b><small>Customise how other players see you.</small></div></div>
<div className="mw-profile-avatar-picker"><span>Choose your avatar</span>{["♟","♞","♝","♜","♛","♚","⭐","🔥","🐉","🦊"].map(icon=><button type="button" key={icon} className={profileAvatar===icon?"selected":""} onClick={()=>setProfileAvatar(icon)}>{icon}</button>)}</div>
{profileLoading?<p>Loading your profile…</p>:<><label className="mw-profile-field">In-game display name<input maxLength={32} value={profileDisplayName} onChange={e=>setProfileDisplayName(e.target.value)} placeholder="Your name in games"/></label><label className="mw-profile-field">ZeroHeroChess username<input maxLength={20} value={profileHandle} onChange={e=>setProfileHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g,""))} placeholder="your_username"/></label><label className="mw-profile-field">Short bio<textarea maxLength={160} value={profileBio} onChange={e=>setProfileBio(e.target.value)} placeholder="A little about your chess journey…"/></label><label className="mw-profile-field">Favourite opening<select value={favouriteOpening} onChange={e=>setFavouriteOpening(e.target.value)}><option value="">Choose an opening</option>{OPENING_LIBRARY.map(item=><option key={item.id} value={item.name}>{item.name}</option>)}</select></label><label className="mw-profile-field">Training goal<select value={trainingGoal} onChange={e=>setTrainingGoal(e.target.value)}><option>Improve my openings</option><option>Get better at tactics</option><option>Improve my calculation</option><option>Prepare for tournaments</option><option>Build a consistent training habit</option></select></label><small className="micro">Your display name and username appear on your ZeroHeroChess player card. Your email address is never shown to other players.</small><button className="primary" disabled={profileSaving||profileLoading} onClick={saveProfileSettings}>Save player profile</button></>}</section>
<section className="card mw-profile-panel"><div className="anime-settings-heading"><span>♟</span><div><b>Chess account ratings</b><small>Connected public accounts and imported activity.</small></div></div><div className="mw-profile-connect-row"><div><b>♞ Chess account</b><small>{username.trim()?"Connected · @"+username:"Not connected yet"}</small></div><strong>{username.trim()?"Linked":"—"}</strong></div><div className="mw-profile-rating-grid">{["bullet","blitz","rapid","classical"].map(mode=><div key={"l-"+mode}><small>Lichess {mode}</small><b>{platformRatings.lichess?.[mode]||"—"}</b></div>)}</div><div className="mw-profile-connect-row"><div><b>♟ Chess.com</b><small>{chessComProfile?"Connected · @"+chessComProfile.username:"Not connected yet"}</small></div><strong>{chessComProfile?"Linked":"—"}</strong></div><div className="mw-profile-rating-grid">{["bullet","blitz","rapid","classical"].map(mode=><div key={"c-"+mode}><small>Chess.com {mode}</small><b>{platformRatings.chesscom?.[mode]||"—"}</b></div>)}</div><p className="micro">Live platform ratings will appear here when the connected account's public rating data is available. ZeroHeroChess does not invent or estimate external ratings.</p><div className="mw-profile-connect-row"><div><b>Connect Lichess</b><small>{username.trim()?"Username saved":"Use your public username"}</small></div><input value={username} onChange={e=>setUsername(e.target.value)} placeholder="chess account username"/><button className="primary" disabled={profileSaving} onClick={connectLichessProfile}>Verify</button></div><div className="mw-profile-connect-row"><div><b>Connect Chess.com</b><small>{chessComProfile?"Verified":"Use your public username"}</small></div><input value={chessComUsername} onChange={e=>setChessComUsername(e.target.value)} placeholder="Chess.com username"/><button className="primary" disabled={busy||profileSaving} onClick={()=>connectChessCom(false)}>{busy?"Connecting…":"Connect & import"}</button></div><p className="micro">Only public profile and game data are used. Never enter your Chess.com or your other chess account password here.</p></section>
<section className="card mw-profile-panel"><div className="anime-settings-heading"><span>🏆</span><div><b>Achievements & milestones</b><small>These unlock from real training activity.</small></div></div><div className="mw-achievement-grid">{[{icon:"🧩",name:"First puzzle",target:1,value:solved,desc:"Solve your first puzzle"},{icon:"🎯",name:"Tactical learner",target:10,value:solved,desc:"Solve 10 puzzles"},{icon:"🔥",name:"Puzzle streak",target:50,value:solved,desc:"Solve 50 puzzles"},{icon:"🏅",name:"Puzzle master",target:100,value:solved,desc:"Solve 100 puzzles"},{icon:"♟",name:"Opening student",target:1,value:Object.values(reviewSchedule).reduce((n,x)=>n+(Number(x.repetitions)||0),0),desc:"Complete an opening review"},{icon:"👑",name:"Opening expert",target:5,value:Object.values(reviewSchedule).filter(x=>(Number(x.repetitions)||0)>=5).length,desc:"Master 5 opening lines"}].map(item=>{const unlocked=item.value>=item.target;return <article className={"mw-achievement "+(unlocked?"unlocked":"locked")} key={item.name}><span>{item.icon}</span><b>{item.name}</b><small>{item.desc}</small><div className="mw-achievement-progress"><i style={{width:Math.min(100,item.value/item.target*100)+"%"}}/></div><em>{unlocked?"Unlocked":Math.min(item.value,item.target)+" / "+item.target}</em></article>})}</div></section>
<section className="card mw-profile-panel"><div className="anime-settings-heading"><span>🏆</span><div><b>Personal bests</b><small>Your real records from training.</small></div></div><div className="mw-player-card-stats"><div><b>{bestPuzzleRating}</b><small>Peak puzzle rating</small></div><div><b>{rushBest}</b><small>Best Puzzle Rush score</small></div><div><b>{Object.values(reviewSchedule).filter(x=>(Number(x.repetitions)||0)>=5).length}</b><small>Mastered opening lines</small></div></div></section>
{profileNotice&&<div className="notice" role="status">{profileNotice}</div>}</>}

{page==="settings"&&<><Heading eyebrow="MAKE ZEROHEROCHESS YOURS" title="Customisation Centre" description="Choose what appears on your dashboard, organise the Workspace, set your training style and tune the live-game layout. Your preferences save automatically."/>
<section className="card mw-customisation-card"><div className="anime-settings-heading"><span>⌂</span><div><b>Home dashboard</b><small>Show only the cards you want on your home page.</small></div></div><div className="mw-custom-grid">{[{id:"online",label:"Online play"},{id:"today",label:"Today's plan"},{id:"twitch",label:"Live broadcast"},{id:"activity",label:"Weekly activity"},{id:"puzzles",label:"Puzzle progress"},{id:"training",label:"Training desk"},{id:"games",label:"Recent games"}].map(item=><label className="mw-custom-toggle" key={item.id}><span>{item.label}</span><input type="checkbox" checked={homeWidgets[item.id]!==false} onChange={e=>setHomeWidgets(old=>({...old,[item.id]:e.target.checked}))}/></label>)}</div><button className="chip" onClick={()=>setHomeWidgets({online:true,today:true,twitch:true,activity:true,puzzles:true,training:true,games:true})}>Show all dashboard cards</button></section>
<section className="card mw-customisation-card"><div className="anime-settings-heading"><span>☷</span><div><b>Workspace navigation</b><small>Hide sections you do not use, or move your favourites higher in the sidebar.</small></div></div><div className="mw-nav-custom-list">{[...nav].sort((a,b)=>{const ai=workspaceNavOrder.indexOf(a[0]),bi=workspaceNavOrder.indexOf(b[0]);return(ai<0?999:ai)-(bi<0?999:bi)}).map(([id,label])=>({id,label})).map((item,index)=><div className="mw-nav-custom-row" key={item.id}><label><input type="checkbox" checked={!workspaceNavHidden.includes(item.id)} disabled={item.id==="settings"} onChange={e=>setWorkspaceNavHidden(old=>e.target.checked?old.filter(x=>x!==item.id):[...old,item.id])}/><span>{item.label}</span></label><div><button type="button" className="chip" aria-label={"Move "+item.label+" up"} disabled={index===0} onClick={()=>setWorkspaceNavOrder(old=>{const base=[...nav.map(x=>x[0])].sort((a,b)=>{const ai=old.indexOf(a),bi=old.indexOf(b);return(ai<0?999:ai)-(bi<0?999:bi)});const pos=base.indexOf(item.id);if(pos<=0)return old;[base[pos-1],base[pos]]=[base[pos],base[pos-1]];return base})}>↑</button><button type="button" className="chip" aria-label={"Move "+item.label+" down"} disabled={index===nav.length-1} onClick={()=>setWorkspaceNavOrder(old=>{const base=[...nav.map(x=>x[0])].sort((a,b)=>{const ai=old.indexOf(a),bi=old.indexOf(b);return(ai<0?999:ai)-(bi<0?999:bi)});const pos=base.indexOf(item.id);if(pos<0||pos>=base.length-1)return old;[base[pos+1],base[pos]]=[base[pos],base[pos+1]];return base})}>↓</button></div></div>)}</div><button className="chip" onClick={()=>{setWorkspaceNavHidden([]);setWorkspaceNavOrder([])}}>Restore default Workspace</button></section>
<section className="card mw-customisation-card"><div className="anime-settings-heading"><span>♟</span><div><b>Training presets</b><small>Set the difficulty, target length and area you want to focus on.</small></div></div><div className="mw-training-preset-grid"><label>TRAINING INTENSITY<select value={trainingIntensity} onChange={e=>setTrainingIntensity(e.target.value)}><option value="casual">Casual · easier practice</option><option value="balanced">Balanced · adaptive to my rating</option><option value="challenging">Challenging · harder puzzles</option><option value="master">Master · expert puzzles</option></select></label><label>SESSION TARGET<select value={trainingMinutes} onChange={e=>setTrainingMinutes(e.target.value)}>{["5","10","20","30","60"].map(v=><option key={v} value={v}>{v} minutes</option>)}</select></label><label>MAIN FOCUS<select value={trainingFocus} onChange={e=>setTrainingFocus(e.target.value)}><option value="balanced">Balanced chess practice</option><option value="puzzles">Tactics & puzzles</option><option value="openings">Opening repertoire</option><option value="endgames">Endgames</option><option value="games">Game review</option></select></label></div><p className="micro">Your intensity is applied to puzzle difficulty when you start a training session. The session target is a suggested practice length, not a forced time limit.</p><button className="primary" onClick={startTrainingPreset}>Start my training preset <ArrowRight size={15}/></button></section>
<section className="card mw-customisation-card"><div className="anime-settings-heading"><span>▣</span><div><b>Live game interface</b><small>Choose the layout used when you play an online challenge.</small></div></div><div className="mw-game-layout-options">{[{id:"classic",label:"Classic",description:"Board with the full side panel."},{id:"wide",label:"Wide board",description:"Give the chessboard more room."},{id:"focus",label:"Focus",description:"Hide optional panels and keep the board central."}].map(item=><button type="button" key={item.id} className={gameInterface.layout===item.id?"selected":""} onClick={()=>setGameInterface(old=>({...old,layout:item.id}))}><b>{item.label}</b><small>{item.description}</small></button>)}</div><div className="mw-custom-grid"><label className="mw-custom-toggle"><span>Show move list</span><input type="checkbox" checked={gameInterface.showMoves!==false} onChange={e=>setGameInterface(old=>({...old,showMoves:e.target.checked}))}/></label><label className="mw-custom-toggle"><span>Show voice chat panel</span><input type="checkbox" checked={gameInterface.showVoice!==false} onChange={e=>setGameInterface(old=>({...old,showVoice:e.target.checked}))}/></label></div></section>
<section className="card mw-customisation-card mw-accessibility-card"><div className="anime-settings-heading"><span>◉</span><div><b>Accessibility & offline study</b><small>Make the interface easier to read and more comfortable to use.</small></div></div><div className="mw-training-preset-grid"><label>TEXT SIZE<select value={accessibility.textScale} onChange={e=>setAccessibility(old=>({...old,textScale:e.target.value}))}><option value="normal">Standard</option><option value="large">Large</option><option value="xlarge">Extra large</option></select></label></div><div className="mw-custom-grid"><label className="mw-custom-toggle"><span>High contrast interface</span><input type="checkbox" checked={accessibility.highContrast} onChange={e=>setAccessibility(old=>({...old,highContrast:e.target.checked}))}/></label><label className="mw-custom-toggle"><span>Reduce animations</span><input type="checkbox" checked={accessibility.reduceMotion} onChange={e=>setAccessibility(old=>({...old,reduceMotion:e.target.checked}))}/></label></div><div className="mw-offline-study-preview"><div><b>Offline Study</b><small>Study saved opening lines without an internet connection.</small></div><span>PLANNED · PAID VERSION</span></div></section></>}
{page==="settings"&&<><Heading eyebrow="ACCOUNT & PRIVACY" title="Privacy & Security" description="Manage your ZeroHeroChess sign-in details and learn where your social privacy controls live."/><section className="card mw-profile-panel"><div className="anime-settings-heading"><span>🔐</span><div><b>Website sign-in details</b><small>Your ZeroHeroChess account is separate from Chess.com and your other chess account.</small></div></div><label className="mw-profile-field">Account email<input type="email" value={accountEmail} onChange={e=>setAccountEmail(e.target.value)} placeholder="you@example.com"/></label><label className="mw-profile-field">New password<input type="password" autoComplete="new-password" value={accountPassword} onChange={e=>setAccountPassword(e.target.value)} placeholder="Leave empty to keep your current password"/></label><button className="primary" disabled={profileSaving} onClick={saveAccountChanges}>Update email / password</button><small className="micro">Email changes may require confirmation from your inbox. Password updates apply to this website only.</small></section><section className="card mw-profile-panel"><div className="anime-settings-heading"><span>🛡️</span><div><b>Social privacy & safety</b><small>Friend requests, messages, blocks and mutes are managed in Friends & Social.</small></div></div><p className="micro">Open Friends & Social → Requests to accept or decline incoming requests and review requests you have sent. Use Friends to manage blocked and muted players. Your email address is not shown in the community directory.</p><button className="primary" onClick={()=>setPage("friends")}>Open Friends & Social</button></section></>}{page==="settings"&&<><Heading eyebrow="YOUR PERSONAL CHESS ASSISTANT" title="Coach" description="Choose when ZeroHeroChess Coach appears and which coaching features are enabled."/><section className="card mw-coach-settings"><div className="anime-settings-heading"><span>✦</span><div><b>Coach preferences</b><small>Personalise coaching prompts and feedback.</small></div></div><div className="mw-effect-toggle-list"><label className="mw-effect-toggle"><span><b>Enable Coach</b><small>Coach appears after games. Disabling this will not remove Coach from Game Review or Play Coach.</small></span><input type="checkbox" checked={coachEnabled} onChange={e=>setCoachEnabled(e.target.checked)}/></label><label className="mw-effect-toggle"><span><b>Reminders</b><small>Show in-app reminders to practise and review games.</small></span><input type="checkbox" checked={coachReminders} onChange={e=>setCoachReminders(e.target.checked)}/></label><label className="mw-effect-toggle"><span><b>Voice</b><small>Speak coaching feedback aloud using your browser’s available voice.</small></span><input type="checkbox" checked={coachVoice} onChange={e=>setCoachVoice(e.target.checked)}/></label><label className="mw-effect-toggle"><span><b>Skills</b><small>Highlight strengths and areas to improve in your game reports.</small></span><input type="checkbox" checked={coachSkills} onChange={e=>setCoachSkills(e.target.checked)}/></label><label className="mw-effect-toggle"><span><b>Auto-Save Coach Games</b><small>Save completed Coach games to your game history automatically.</small></span><input type="checkbox" checked={autoSaveCoachGames} onChange={e=>setAutoSaveCoachGames(e.target.checked)}/></label></div>{coachVoice&&<div className="mw-coach-voice-panel"><div><b>AI voice engine</b><small>{coachVoiceStatus}</small><small>Kokoro runs locally on supported WebGPU computers. Its model downloads once and is then cached. Without WebGPU, Coach uses your browser voice.</small></div><div className="mw-coach-voice-actions"><label>AI voice<select value={coachVoiceName} onChange={e=>{setCoachVoiceName(e.target.value);coachTtsRef.current?.dispose?.();coachTtsRef.current=null;setCoachVoiceType("Not loaded");setCoachVoiceStatus("Voice choice changed. Load the voice to apply it.")}}><option value="af_heart">Heart · warm</option><option value="af_bella">Bella · clear</option><option value="af_nicole">Nicole · gentle</option><option value="af_sarah">Sarah · bright</option><option value="am_adam">Adam · relaxed</option><option value="am_michael">Michael · steady</option></select></label><label>Speaking speed<select value={coachVoiceSpeed} onChange={e=>{setCoachVoiceSpeed(e.target.value);coachTtsRef.current?.dispose?.();coachTtsRef.current=null;setCoachVoiceType("Not loaded");setCoachVoiceStatus("Speed changed. Load the voice to apply it.")}}><option value="0.85">Slow</option><option value="1">Normal</option><option value="1.15">Fast</option></select></label><button className="primary" onClick={loadCoachVoice} disabled={coachVoiceLoading}>{coachVoiceLoading?"Loading voice…":coachTtsRef.current?"Reload voice":"Load voice"}</button><button className="chip" onClick={()=>speakCoachText("Welcome to ZeroHeroChess. I am your chess coach. Let us review your position and find the strongest move.")} disabled={coachVoiceLoading||coachVoiceBusy}>Test voice</button><span>{coachVoiceType}</span></div>{coachVoiceLoading&&<div className="mw-coach-voice-progress"><span style={{width:coachVoiceProgress+"%"}}/></div>}</div>}<div className="mw-coach-avatar-settings"><div><b>Floating Coach avatar</b><small>Choose the character that appears in the corner of your workspace.</small></div><div className="mw-coach-avatar-options">{[{id:"zero",label:"Coach Zero",face:"♟"},{id:"knight",label:"Knight",face:"♞"},{id:"owl",label:"Wise Owl",face:"🦉"},{id:"fox",label:"Fox",face:"🦊"},{id:"robot",label:"Robot",face:"🤖"},{id:"dragon",label:"Dragon",face:"🐉"}].map(a=><button type="button" key={a.id} className={coachAvatarChoice===a.id?"selected":""} onClick={()=>{setCoachAvatarChoice(a.id);storageSet("mw-coach-avatar",a.id)}}><span>{a.face}</span><b>{a.label}</b>{coachAvatarChoice===a.id&&<small>Selected</small>}</button>)}</div><div className="mw-coach-avatar-upload-actions"><button type="button" className="primary" onClick={()=>document.getElementById("mw-coach-avatar-upload")?.click()}>✎ Edit Coach picture</button>{coachCustomAvatar&&<button type="button" className="chip" onClick={clearCoachCustomAvatar}>Restore default</button>}<small>Choose a photo from your device. It is automatically centre-cropped into a square and resized.</small></div><div className="mw-effect-toggle-list"><label className="mw-effect-toggle"><span><b>Show floating Coach</b><small>Keep the coach available in the bottom-right corner.</small></span><input type="checkbox" checked={coachFloatingOpen} onChange={e=>{setCoachFloatingOpen(e.target.checked);storageSet("mw-coach-floating-open",String(e.target.checked))}}/></label><label className="mw-effect-toggle"><span><b>Speak new explanations automatically</b><small>Read Coach replies aloud when Voice is enabled. Text remains visible either way.</small></span><input type="checkbox" checked={coachAutoSpeak} onChange={e=>{setCoachAutoSpeak(e.target.checked);storageSet("mw-coach-auto-speak",String(e.target.checked))}}/></label></div></div><p className="micro anime-settings-note">When Voice is enabled, Coach can read opening-drill feedback and Game Review explanations aloud. Load the AI voice here; the model stays cached on this device.</p></section></>}{page==="settings"&&<><Heading eyebrow="PERSONALISE YOUR CHESS SET" title="Board & Pieces" description="One appearance studio for every board, piece set and page background. Your choices apply throughout ZeroHeroChess."/>
<section className="card mw-movement-settings"><div className="anime-settings-heading"><span>↗</span><div><b>Piece movement</b><small>Choose how you interact with every board.</small></div></div><div className="mw-move-method-options">{[{id:"both",title:"Drag or click",description:"Drag pieces + click squares",detail:"Use either method on any interactive board."},{id:"drag",title:"Drag pieces",description:"Drag and drop only",detail:"Pick up a piece and drop it on a legal square."},{id:"click",title:"Click squares",description:"Select and move",detail:"Select a piece, then select its destination."}].map(option=><button type="button" key={option.id} className={"mw-move-method-option "+(moveMethod===option.id?"selected":"")} onClick={()=>setMoveMethod(option.id)}><span className="mw-move-method-radio">{moveMethod===option.id?"✓":""}</span><span><b>{option.title}</b><strong>{option.description}</strong><small>{option.detail}</small></span></button>)}</div></section>
<section className="card board-studio-card"><div className="anime-settings-heading"><span>▦</span><div><b>Board styles</b><small>Choose square colours and frame. The selection updates every board.</small></div></div><div className="board-style-grid">{[{id:"green",name:"Classic Green"},{id:"blue",name:"Tournament Blue"},{id:"walnut",name:"Walnut"},{id:"purple",name:"Royal Purple"},{id:"ice",name:"Arctic Ice"},{id:"mono",name:"Monochrome"},{id:"coral",name:"Coral"},{id:"gold",name:"Championship Gold"},{id:"slate",name:"Slate"},{id:"ocean",name:"Ocean"},{id:"midnight",name:"Midnight"},{id:"lavender",name:"Lavender"},{id:"rose",name:"Rose"},{id:"sand",name:"Sandstone"},{id:"forest",name:"Forest"},{id:"mint",name:"Mint"},{id:"cherry",name:"Cherry"},{id:"copper",name:"Copper"},{id:"amethyst",name:"Amethyst"},{id:"iceberg",name:"Iceberg"},{id:"desert",name:"Desert"},{id:"neon",name:"Neon"},{id:"parchment",name:"Parchment"},{id:"ember",name:"Ember"},{id:"royal",name:"Royal"},{id:"custom",name:"Custom colours"}].map(p=>{const colors=BOARD_PRESETS[p.id]||[customLight,customDark,customFrame];return <button key={p.id} className={"board-style-option "+(boardPreset===p.id?"selected":"")} onClick={()=>setBoardPreset(p.id)}><span className="board-swatch"><i style={{background:colors[0]}}/><i style={{background:colors[1]}}/><i style={{background:colors[1]}}/><i style={{background:colors[0]}}/></span><b>{p.name}</b>{boardPreset===p.id&&<small>Selected</small>}</button>})}</div>{boardPreset==="custom"&&<div className="custom-board-colors"><label>Light squares <input type="color" value={customLight} onChange={e=>setCustomLight(e.target.value)}/></label><label>Dark squares <input type="color" value={customDark} onChange={e=>setCustomDark(e.target.value)}/></label><label>Board frame <input type="color" value={customFrame} onChange={e=>setCustomFrame(e.target.value)}/></label></div>}<div className="board-live-preview"><div><b>Live preview</b><small>Every piece uses your selected set.</small></div><BoardPreview fen={START}/></div></section>
<section className="card anime-settings-card mw-piece-library"><div className="anime-settings-heading"><span>♟</span><div><b>Piece sets</b><small>Choose from all 44 piece sets. These are real SVG piece designs, not generated substitutes.</small></div></div><div className="piece-style-options mw-piece-theme-grid">{PIECE_THEMES.map(id=><button type="button" key={id} className={"piece-style-option "+(pieceStyle===id?"selected":"")} onClick={()=>setPieceStyle(id)}><span className="mw-piece-theme-preview">{["wK","wQ","wR","wB","wN","wP"].map(code=><img key={code} src={`https://lichess1.org/assets/piece/${id}/${code}.svg`} alt="" loading="lazy"/>)}</span><b>{PIECE_THEME_NAMES[id]||id}</b>{pieceStyle===id&&<small>Selected</small>}</button>)}</div><div className="board-live-preview"><div><b>Selected piece set</b><small>{PIECE_THEME_NAMES[pieceStyle]||pieceStyle} · White and Black</small></div><BoardPreview fen={START}/></div><p className="micro">Piece artwork is served from the Lichess piece-set library. Each set retains its original artist attribution and design.</p></section>
<section className="card board-studio-card"><div className="anime-settings-heading"><span>◈</span><div><b>Page background</b><small>One background library. Pick one atmosphere for the whole workspace.</small></div></div><div className="background-style-grid">{[{id:"eclipse",name:"Hidden Village",color:"#30203b"},{id:"arena",name:"Crimson Arena",color:"#35151f"},{id:"midnight",name:"Ronin Night",color:"#101827"},{id:"sakura",name:"Grand Line",color:"#102f42"},{id:"cyber",name:"Cursed Neon",color:"#101c2c"},{id:"jade",name:"Jade Palace",color:"#1e4438"}].map(t=><button key={t.id} className={"background-style-option "+(visualTheme===t.id&&!customBackgroundActive?"selected":"")} onClick={()=>{setVisualTheme(t.id);setCustomBackgroundActive(false)}}><i style={{background:t.color}}/><b>{t.name}</b>{visualTheme===t.id&&!customBackgroundActive&&<small>Selected</small>}</button>)}</div><label className="custom-background-picker">Custom page background colour <input type="color" value={customBackground} onChange={e=>{setCustomBackground(e.target.value);setCustomBackgroundActive(true);setCustomBackgroundImage("");setCustomBackgroundImageName("");storageSet("mw-background-image-name","");deleteBackgroundBlob().catch(error=>console.warn("Could not clear custom background:",error))}}/></label><div className="mw-custom-bg-upload"><div><b>Use a picture from your files</b><small>{customBackgroundImageName?("Selected: "+customBackgroundImageName):"Choose an image from your computer or tablet. Your image is saved in this browser and stays after refresh."}</small></div><label className="mw-bg-upload-button"><FileUp size={15}/> Choose image<input type="file" accept="image/*" onChange={async e=>{const file=e.target.files?.[0];if(!file)return;if(!file.type.startsWith("image/")){flash("Please choose an image file.");e.target.value="";return}if(file.size>25*1024*1024){flash("Please choose an image smaller than 25 MB.");e.target.value="";return}try{const blob=await prepareBackgroundBlob(file);await saveBackgroundBlob(blob,file.name);const url=URL.createObjectURL(blob);setCustomBackgroundImage(previous=>{if(previous&&previous.startsWith("blob:"))URL.revokeObjectURL(previous);return url});setCustomBackgroundImageName(file.name);setCustomBackgroundActive(true);storageSet("mw-background-image-name",file.name);storageSet("mw-background-image","");if(authorized&&authSession?.user?.id){try{await uploadBackgroundToCloud(authSession.user.id,blob);flash("Background saved and synced to your account. It will appear on your other devices.")}catch(syncError){console.error("Background cloud upload failed:",syncError);flash("Background saved on this device, but cloud sync failed: "+(syncError?.message||"Please try again."))}}else flash("Background saved on this device. Sign in to sync it across devices.")}catch(error){console.error("Background import failed:",error);flash(error?.message||"Could not import that image. Try another image.")}finally{e.target.value=""}}}/></label>{customBackgroundImage&&<button type="button" className="mw-bg-remove-button" onClick={async()=>{try{if(authorized&&authSession?.user?.id){const{error}=await supabase.storage.from(BACKGROUND_BUCKET).remove([backgroundObjectPath(authSession.user.id)]);if(error)throw error}await deleteBackgroundBlob();if(customBackgroundImage.startsWith("blob:"))URL.revokeObjectURL(customBackgroundImage);setCustomBackgroundImage("");setCustomBackgroundImageName("");storageSet("mw-background-image-name","");storageSet("mw-background-image","");setCustomBackgroundActive(false);flash("Custom background removed from this device and your account.")}catch(error){flash("Could not remove the saved image: "+(error?.message||"Please try again."))}}}>Remove image</button>}</div>{customBackgroundImage&&<div className="mw-custom-bg-preview" style={{backgroundImage:"url(\""+customBackgroundImage+"\")"}}><span>YOUR CUSTOM BACKGROUND</span></div>}</section>
<section className="card mw-board-effects-card"><div className="anime-settings-heading"><span>✧</span><div><b>Board effects</b><small>Sound, movement and line-completion celebrations.</small></div></div>
<div className="mw-effect-toggle-list"><label className="mw-effect-toggle"><span><b>Move sounds</b><small>Play a sound for moves, captures and check.</small></span><input type="checkbox" checked={boardSounds} onChange={e=>setBoardSounds(e.target.checked)}/></label></div>
<div className="mw-effect-control"><div><b>Line completion celebration</b><small>Play this effect when you correctly complete an opening line test.</small></div><div className="mw-effect-choice-row">{[{id:"none",label:"None"},{id:"confetti",label:"Confetti"},{id:"fireworks",label:"Fireworks"}].map(o=><button type="button" className={winCelebration===o.id?"selected":""} onClick={()=>setWinCelebration(o.id)} key={o.id}>{o.label}</button>)}</div></div>
<div className="mw-effect-control"><div><b>Piece animation speed</b><small>Choose how quickly pieces animate when moved.</small></div><div className="mw-effect-choice-row">{[{id:"slow",label:"Slow"},{id:"medium",label:"Medium"},{id:"fast",label:"Fast"}].map(o=><button type="button" className={pieceAnimationSpeed===o.id?"selected":""} onClick={()=>setPieceAnimationSpeed(o.id)} key={o.id}>{o.label}</button>)}</div></div>
<div className="mw-effect-control"><div><b>Animation style</b><small>Choose the movement effect used across boards.</small></div><div className="mw-effect-choice-row">{[{id:"natural",label:"Natural"},{id:"arcade",label:"Arcade"},{id:"dynamic",label:"Dynamic"}].map(o=><button type="button" className={pieceAnimationStyle===o.id?"selected":""} onClick={()=>setPieceAnimationStyle(o.id)} key={o.id}>{o.label}</button>)}</div></div>
<div className="mw-effect-preview"><div><span>Live movement preview</span><small>Press the button to animate a real legal move using the selected speed and style.</small></div><Board key={animationPreviewKey} fen={animationPreviewFen} onMove={previewMovePiece} orientation="White"/></div><button type="button" className="mw-animation-test-button" onClick={runAnimationPreview}>▶ Test piece animation</button>
</section>
<p className="micro anime-settings-note">Board, piece and background preferences are saved to your workspace and applied across the app. Only the Coach settings remain in the Coach section.</p></>}
{page==="world-championship"&&<WorldChampionship user={authSession?.user}/>}
{page==="watch"&&<WatchHub user={authSession?.user}/>}
{(page==="online-play"||page==="ranked")&&<OnlinePlay initialView={page==="ranked"?"ranked":"play"} user={authSession?.user} lichessUsername={username} chessComUsername={chessComUsername} gameInterface={gameInterface} onBack={()=>setPage("home")}/>}
{page==="friends"&&<SocialHub user={authSession?.user}/>}
{page==="community"&&<CommunityHub user={authSession?.user}/>}
{page==="training-calendar"&&(()=>{const month=new Date(calendarSelectedDate+"T12:00:00");const first=new Date(month.getFullYear(),month.getMonth(),1);const offset=(first.getDay()+6)%7;const gridStart=new Date(first);gridStart.setDate(first.getDate()-offset);const monthDays=Array.from({length:42},(_,i)=>{const d=new Date(gridStart);d.setDate(gridStart.getDate()+i);return{key:dateKey(d),day:d.getDate(),inMonth:d.getMonth()===month.getMonth(),today:dateKey(d)===todayKey}});const weekStart=new Date(calendarSelectedDate+"T12:00:00");weekStart.setDate(weekStart.getDate()-((weekStart.getDay()+6)%7));const weekDays=Array.from({length:7},(_,i)=>{const d=new Date(weekStart);d.setDate(weekStart.getDate()+i);return{key:dateKey(d),date:d}});const visibleDays=calendarView==="day"?weekDays.filter(d=>d.key===calendarSelectedDate):weekDays;const selectedTasks=calendarTasks.filter(t=>t.date===calendarSelectedDate).sort((a,b)=>(a.time||"").localeCompare(b.time||""));const upcoming=calendarTasks.filter(t=>!t.completed&&t.date>=todayKey).sort((a,b)=>(a.date+" "+a.time).localeCompare(b.date+" "+b.time)).slice(0,5);const types=[{id:"puzzles",label:"Practise puzzles",color:"#5b9bea",icon:"♟"},{id:"openings",label:"Review openings",color:"#9b7be8",icon:"♜"},{id:"games",label:"Review games",color:"#e5a34c",icon:"♞"},{id:"personal",label:"Personal / other",color:"#87919e",icon:"＋"}];const addTask=()=>{const type=types.find(x=>x.id===calendarTaskType)||types[3];const title=calendarTaskTitle.trim()||type.label;setCalendarTasks(old=>[...old,{id:"task-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),type:calendarTaskType,title,date:calendarSelectedDate,time:calendarTaskTime,notes:calendarTaskNotes.trim(),completed:false,notified:false}]);setCalendarTaskTitle("");setCalendarTaskNotes("")};const goTask=t=>{if(t.type==="puzzles")setPage("puzzles");else if(t.type==="openings")setPage("opening-study");else if(t.type==="games")setPage("games")};const shiftDate=delta=>{const d=new Date(calendarSelectedDate+"T12:00:00");if(calendarView==="month")d.setMonth(d.getMonth()+delta);else d.setDate(d.getDate()+delta*(calendarView==="week"?7:1));setCalendarSelectedDate(dateKey(d))};const heading=calendarView==="month"?month.toLocaleDateString(undefined,{month:"long",year:"numeric"}):calendarView==="day"?month.toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric"}):weekDays[0].date.toLocaleDateString(undefined,{month:"short",day:"numeric"})+" – "+weekDays[6].date.toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"});const taskColor=t=>types.find(x=>x.id===t.type)?.color||types[3].color;return <><Heading eyebrow="YOUR PERSONAL PLANNER" title="Calendar" description="Plan chess training, appointments, homework, reminders and anything else you need to get done."/><section className="card mw-calendar-summary"><div><small>CURRENT STREAK</small><strong>{currentStreak} days</strong></div><div><small>ACTIVE THIS WEEK</small><strong>{activeWeekCount}/7 days</strong></div><div><small>UPCOMING TASKS</small><strong>{calendarTasks.filter(t=>!t.completed).length}</strong></div></section><div className="mw-calendar-toolbar"><div className="mw-calendar-nav"><button className="chip" onClick={()=>shiftDate(-1)}>‹</button><button className="chip" onClick={()=>setCalendarSelectedDate(todayKey)}>Today</button><button className="chip" onClick={()=>shiftDate(1)}>›</button><h2>{heading}</h2></div><div className="mw-calendar-views">{["day","week","month"].map(v=><button key={v} className={calendarView===v?"selected":""} onClick={()=>setCalendarView(v)}>{v[0].toUpperCase()+v.slice(1)}</button>)}</div></div><section className="card mw-calendar-card mw-planner-calendar"><div className="mw-calendar-legend">{types.map(t=><span key={t.id}><i style={{background:t.color}}/>{t.label}</span>)}</div>{calendarView==="month"?<div className="mw-calendar-grid mw-planner-grid">{["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map((x,i)=><b key={i}>{x}</b>)}{monthDays.map(d=>{const events=calendarTasks.filter(t=>t.date===d.key);return <button key={d.key} type="button" className={"mw-planner-day "+(!d.inMonth?"outside ":"")+(d.today?"today ":"")+(d.key===calendarSelectedDate?"selected":"")} onClick={()=>setCalendarSelectedDate(d.key)}><span>{d.day}</span><i className="mw-planner-dots">{types.map(t=>events.some(e=>e.type===t.id)&&<em key={t.id} style={{background:t.color}}/>)}</i>{events.slice(0,2).map(t=><small className="mw-month-event" key={t.id} style={{background:taskColor(t)}}>{t.time} {t.title}</small>)}{events.length>2&&<small>+{events.length-2} more</small>}</button>})}</div>:<div className={"mw-calendar-timegrid "+(calendarView==="day"?"single-day":"")}>{visibleDays.map(d=>{const events=calendarTasks.filter(t=>t.date===d.key).sort((a,b)=>(a.time||"").localeCompare(b.time||""));return <section className="mw-calendar-day-column" key={d.key}><button className={"mw-calendar-day-heading "+(d.key===todayKey?"today":"")} onClick={()=>setCalendarSelectedDate(d.key)}><small>{d.date.toLocaleDateString(undefined,{weekday:"short"})}</small><b>{d.date.getDate()}</b></button>{events.length?events.map(t=><article className={"mw-calendar-event "+(t.completed?"completed":"")} key={t.id} style={{borderLeftColor:taskColor(t),background:taskColor(t)+"20"}} onClick={()=>setCalendarSelectedDate(d.key)}><small>{t.time}</small><b>{t.title}</b>{t.notes&&<span>{t.notes}</span>}</article>):<button className="mw-calendar-empty-slot" onClick={()=>{setCalendarSelectedDate(d.key);setCalendarTaskType("personal");setCalendarTaskTitle("")}}>+ Add task</button>}</section>})}</div>}<p className="micro">Select a day to see its tasks. Use Day, Week or Month to change the calendar layout.</p></section><div className="mw-planner-layout"><section className="card mw-planner-editor"><div className="mw-planner-section-head"><div><small>ADD TO YOUR CALENDAR</small><h2>{new Date(calendarSelectedDate+"T12:00:00").toLocaleDateString(undefined,{weekday:"long",month:"short",day:"numeric"})}</h2></div></div><div className="mw-planner-type-list">{types.map(t=><button type="button" key={t.id} className={calendarTaskType===t.id?"selected":""} onClick={()=>{setCalendarTaskType(t.id);if(t.id!=="personal")setCalendarTaskTitle("")}}><i style={{background:t.color}}/><span>{t.label}</span>{calendarTaskType===t.id&&<Check size={15}/>}</button>)}</div><label className="mw-planner-field">What do you need to do?<input value={calendarTaskTitle} onChange={e=>setCalendarTaskTitle(e.target.value)} placeholder={calendarTaskType==="personal"?"e.g. Homework, shopping, appointment":types.find(t=>t.id===calendarTaskType)?.label}/></label><label className="mw-planner-field">Notes (optional)<textarea value={calendarTaskNotes} onChange={e=>setCalendarTaskNotes(e.target.value)} placeholder="Add details, links or anything you need to remember…"/></label><label className="mw-planner-field">Time<input type="time" value={calendarTaskTime} onChange={e=>setCalendarTaskTime(e.target.value)}/></label><button className="primary full" onClick={addTask} disabled={!calendarTaskTitle.trim()&&calendarTaskType==="personal"}><Plus size={16}/> Add to calendar</button><div className="mw-planner-divider"/><div className="mw-planner-section-head"><div><small>SELECTED DAY</small><h3>Your tasks</h3></div><span>{selectedTasks.length} planned</span></div>{selectedTasks.length?selectedTasks.map(t=>{const type=types.find(x=>x.id===t.type)||types[3];return <article className={"mw-planner-task "+(t.completed?"completed":"")} key={t.id}><i style={{background:type.color}}/><div><b>{t.title}</b><small>{type.label} · {t.time}</small>{t.notes&&<small>{t.notes}</small>}</div><button className="chip" onClick={()=>setCalendarTasks(old=>old.map(x=>x.id===t.id?{...x,completed:!x.completed}:x))}>{t.completed?"Undo":"Done"}</button><button className="mw-planner-delete" aria-label="Delete task" onClick={()=>setCalendarTasks(old=>old.filter(x=>x.id!==t.id))}><X size={15}/></button>{!t.completed&&t.type!=="personal"&&<button className="mw-planner-start" onClick={()=>goTask(t)}>Start <ArrowRight size={13}/></button>}</article>}) :<p className="micro">No tasks planned for this day yet. Add a chess session or a personal task above.</p>}</section><section className="card mw-planner-upcoming"><div className="mw-planner-section-head"><div><small>YOUR NEXT TASKS</small><h2>Coming up</h2></div><button className="chip" onClick={()=>setCalendarSelectedDate(todayKey)}>Plan today</button></div>{upcoming.length?upcoming.map(t=>{const type=types.find(x=>x.id===t.type)||types[3];return <button className="mw-upcoming-task" key={t.id} onClick={()=>setCalendarSelectedDate(t.date)}><i style={{background:type.color}}/><span><b>{t.title}</b><small>{new Date(t.date+"T12:00:00").toLocaleDateString(undefined,{weekday:"short",month:"short",day:"numeric"})} · {t.time}</small></span><ChevronRight size={16}/></button>}) :<p className="micro">Nothing planned yet. Add your first task to build your routine.</p>}</section></div><section className="card mw-planner-notifications"><div><small>REMINDERS</small><h2>Get notified when it's time</h2><p>Enable browser notifications to receive a reminder while ZeroHeroChess is open. Your personal and chess tasks both appear here.</p></div><button className="primary" onClick={async()=>{if(typeof Notification==="undefined"){flash("Browser notifications are not supported here.");return}try{const permission=await Notification.requestPermission();if(permission==="granted"){setCalendarNotification(true);storageSet("mw-calendar-notifications","true");flash("Task reminders enabled.")}else flash("Notifications were not enabled. You can still see reminders in the calendar.")}catch{flash("Could not enable browser notifications in this browser.")}}}>{calendarNotification?"Notifications enabled":"Enable notifications"}</button></section></>})()}
{page==="progress"&&<><Heading eyebrow="YOUR TRAINING RECORD" title="Progress" description="A clear record of the work you've completed in ZeroHeroChess."/><div className="stats">{stat.map(([label,value,Icon])=><article className="stat" key={label}><div>{label}<Icon size={17}/></div><strong>{value}</strong><small>Saved on this device</small></article>)}</div><section className="card progress-note"><Trophy size={30}/><h3>Consistency builds strength.</h3><p>Your solved-puzzle count, imported games and repertoire are saved locally in this browser.</p></section></>}
{linePlayback&&<Modal title={linePlayback.title} close={()=>{setLinePlayback(null);setLinePlaybackIndex(0);setLinePlaybackPlaying(false)}} wide lineShowcase><div className="mw-line-showcase"><div className="mw-line-showcase-board"><BoardPreview fen={linePlayback.sequence[linePlaybackIndex]?.fen||START}/></div><div className="mw-line-showcase-info"><small>NOW SHOWING</small><h3>{linePlayback.sequence[linePlaybackIndex]?.line}</h3><b>{linePlayback.sequence[linePlaybackIndex]?.lineEnd?"Variation complete":(linePlayback.sequence[linePlaybackIndex]?.moveNumber||1)+". "+(linePlayback.sequence[linePlaybackIndex]?.side||"")+" "+(linePlayback.sequence[linePlaybackIndex]?.san||"")}</b><p>Move {linePlaybackIndex+1} of {linePlayback.sequence.length}. Lines advance automatically.</p><div className="mw-line-showcase-controls"><button className="chip" onClick={()=>{setLinePlaybackIndex(0);setLinePlaybackPlaying(true)}}>↺ Restart</button><button className="primary" onClick={()=>setLinePlaybackPlaying(v=>!v)}>{linePlaybackPlaying?"Ⅱ Pause":"▶ Play"}</button><button className="chip" onClick={()=>{if(linePlaybackIndex+1<linePlayback.sequence.length){setLinePlaybackIndex(i=>i+1);setLinePlaybackPlaying(false)}}}>Next move →</button></div>{!linePlaybackPlaying&&linePlaybackIndex===linePlayback.sequence.length-1?<p className="micro">All lines shown.</p>:null}</div></div></Modal>}{drill&&page!=="opening-drill"&&<Modal title={"Practise: "+drill.name} close={()=>{setDrill(null);setDrillQueue([]);setDrillQueueIndex(0)}}><div className="drill-board"><Board key={drillFen} fen={drillFen} onMove={playDrillMove} orientation={drill.colour} arrows={drillHint&&drill.moves[drillIndex]?[{from:drill.moves[drillIndex].uci.slice(0,2),to:drill.moves[drillIndex].uci.slice(2,4)}]:[]}/></div>{lineCelebration!=="none"&&<div className={"mw-line-celebration mw-celebration-"+lineCelebration} role="status"><b>{lineCelebration==="fireworks"?"✦ ✧ ✦":"🎉"}</b><span>Line completed!</span></div>}<p className="drill-feedback">{drillMessage}</p><div className="drill-explanation"><b>{drillIndex>=drill.moves.length?"Line complete":drill.lastCorrectMove?"Why your last move works":"Your turn"}</b><p>{drillIndex>=drill.moves.length?"You completed the line. The opponent’s replies were played automatically.":drill.lastCorrectMove?explainMove(drill.lastCorrectMove):"Find the next move from memory. The opponent will play the prepared reply automatically after your correct move."}</p></div>{drill.moves[drillIndex]&&!drillHint&&<button type="button" className="chip full" onClick={()=>setDrillHint(true)}>Show move hint</button>}{drill.moves[drillIndex]&&drillHint&&<small className="micro">Hint shown on the board. Try to remember this move on your next attempt.</small>}<small className="micro">Your move {Math.min(Math.floor((drillIndex+(drill.colour==="Black"?0:1))/2)+1,Math.ceil(drill.moves.length/2))} · {drill.moves.length} half-moves in this line.</small>{drillQueue.length>1&&drillIndex>=drill.moves.length&&<div className="drill-queue-next"><span>Variation {drillQueueIndex+1} of {drillQueue.length} complete.</span><button className="primary" onClick={nextQueuedDrill}>{drillQueueIndex+1<drillQueue.length?"Next variation →":"Finish sequence"}</button></div>}{drillQueue.length===1&&drillIndex>=drill.moves.length&&<div className="drill-queue-next"><span>Repertoire drill complete.</span><button className="primary" onClick={()=>{setDrillQueue([]);setDrillQueueIndex(0);setDrill(null);flash("Repertoire drill completed — excellent work.")}}>Finish session</button></div>}</Modal>}{showAccountModal&&<Modal title={authMode==="signup"?"Create your ZeroHeroChess account":authMode==="confirm"?"Confirm your email":"Log in to ZeroHeroChess"} close={()=>{setShowAccountModal(false);setAuthMessage("");setAuthPassword("");setAuthCode("")}}>{authMode==="confirm"?<form className="mw-admin-login-form" onSubmit={verifyConfirmation}><p>If your email contains a 6-digit code, enter it below. If it contains a confirmation link instead, open that link in this browser to finish signing in.</p><label htmlFor="mw-player-email-confirm">Email address</label><input id="mw-player-email-confirm" type="email" autoComplete="email" value={authEmail} onChange={e=>setAuthEmail(e.target.value)} required placeholder="you@example.com"/><label htmlFor="mw-player-code">6-digit confirmation code</label><input id="mw-player-code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={authCode} onChange={e=>setAuthCode(e.target.value.replace(/\D/g,"").slice(0,6))} required placeholder="123456"/>{authMessage&&<div className="mw-auth-message" role="status">{authMessage}</div>}<button className="mw-auth-submit" type="submit" disabled={authBusy||authCode.length!==6}>{authBusy?"Verifying…":"Confirm email"}</button><button className="mw-auth-resend" type="button" disabled={authBusy||authResendWait>0} onClick={resendConfirmation}>{authResendWait>0?"Resend available in "+authResendWait+"s":"Resend confirmation code"}</button><p className="mw-auth-foot">Already confirmed? <button type="button" className="mw-auth-resend" onClick={()=>{setAuthMode("signin");setAuthMessage("")}}>Log in</button></p></form>:<form className="mw-admin-login-form" onSubmit={authMode==="signup"?signUp:signIn}><p>{authMode==="signup"?"Create a free player account to keep your progress, settings and repertoire backed up and available across devices.":"Sign in to restore your saved chess workspace and continue where you left off."}</p><label htmlFor="mw-player-email">Email address</label><input id="mw-player-email" type="email" autoComplete="email" value={authEmail} onChange={e=>setAuthEmail(e.target.value)} required placeholder="you@example.com"/><label htmlFor="mw-player-password">Password</label><input id="mw-player-password" type="password" autoComplete={authMode==="signup"?"new-password":"current-password"} minLength={8} value={authPassword} onChange={e=>setAuthPassword(e.target.value)} required placeholder={authMode==="signup"?"At least 8 characters":"Your password"}/>{authMessage&&<div className="mw-auth-message" role="status">{authMessage}</div>}<button className="mw-auth-submit" type="submit" disabled={authBusy}>{authBusy?(authMode==="signup"?"Creating account…":"Signing in…"):(authMode==="signup"?"Create account":"Log in")}</button>{authMode==="signin"&&<button className="mw-auth-resend" type="button" disabled={authBusy} onClick={()=>{setAuthMode("confirm");setAuthMessage("Enter your email address to request a new confirmation code.")}}>I need to confirm my email</button>}<p className="mw-auth-foot">{authMode==="signup"?"Already have an account?":"New to ZeroHeroChess?"} <button type="button" className="mw-auth-resend" onClick={()=>{setAuthMode(authMode==="signup"?"signin":"signup");setAuthMessage("")}}>{authMode==="signup"?"Log in":"Create an account"}</button></p></form>}</Modal>}{showWhatsNew&&<Modal title="What’s new in ZeroHeroChess" close={()=>{storageSet("mw-whats-new-seen","mw-release-2026-12-18-opening-library");setShowWhatsNew(false)}}><section className="mw-whats-new"><div className="mw-whats-new-kicker">PRODUCT UPDATE · DECEMBER 2026</div><h3>A more polished opening workspace</h3><p>We’ve brought the Opening Library closer to the rest of ZeroHeroChess’s dark, focused chess experience.</p><ul><li><b>Consistent dark styling</b><span>Opening cards, the Play as White/Black controls and the variation view now share one visual system.</span></li><li><b>Clearer contrast</b><span>Board previews, opening details and actions are easier to scan.</span></li><li><b>Same chess data and tools</b><span>Your saved repertoire, Lichess master lines and Stockfish evaluations are unchanged.</span></li></ul><button className="primary full" onClick={()=>{storageSet("mw-whats-new-seen","mw-release-2026-12-18-opening-library");setShowWhatsNew(false)}}>Continue to ZeroHeroChess <ArrowRight size={15}/></button><small>This update appears once after sign-in. You can continue using the site as normal.</small></section></Modal>}<input id="mw-coach-avatar-upload" className="mw-coach-avatar-file" type="file" accept="image/*" onChange={handleCoachAvatarUpload}/>{coachEnabled&&coachIsAllowed&&coachFloatingOpen&&page!=="settings"&&page!=="opening-drill"&&<aside className="mw-floating-coach" aria-label="Floating Coach Zero"><div className="mw-floating-coach-head"><button type="button" className="mw-floating-coach-toggle" onClick={()=>setCoachFloatingOpen(false)} aria-label="Minimise coach">−</button><span>COACH ZERO</span><i>● READY</i></div><div className="mw-floating-coach-body"><div className={"mw-floating-coach-avatar avatar-"+coachAvatarChoice}>{coachCustomAvatar?<img className="mw-floating-coach-custom-avatar" src={coachCustomAvatar} alt="Coach profile picture"/>:coachAvatarChoice==="zero"?<CoachAvatar mood="talk" size={54}/>:({knight:"♞",owl:"🦉",fox:"🦊",robot:"🤖",dragon:"🐉"}[coachAvatarChoice]||"♟")}</div><div className="mw-floating-coach-copy"><b>{coachAvatarChoice==="zero"?"Coach Zero":({knight:"Knight Coach",owl:"Wise Owl",fox:"Fox Coach",robot:"Coach Bot",dragon:"Dragon Coach"}[coachAvatarChoice]||"Coach Zero")}</b><p>{coachReply}</p></div></div><div className="mw-floating-coach-actions"><button type="button" onClick={()=>{setPage("coach-hub");setCoachFloatingOpen(false)}}>Open Coach</button><button type="button" disabled={!coachVoice} onClick={()=>speakCoachText(coachReply)}>{coachVoice?"▶ Speak":"Voice off"}</button></div></aside>}{!coachFloatingOpen&&coachEnabled&&coachIsAllowed&&page!=="settings"&&<button type="button" className="mw-floating-coach-launcher" onClick={()=>setCoachFloatingOpen(true)} aria-label="Open Coach">♟ <span>Coach</span></button>}{workspaceTourStep>=0&&<div className="mw-tour-backdrop" role="dialog" aria-modal="true" aria-label="Workspace introduction tour"><section className="mw-tour-card"><div className="mw-tour-card-top"><span>YOUR WORKSPACE TOUR</span><button type="button" onClick={finishWorkspaceTour} aria-label="Close tour">×</button></div><div className="mw-tour-progress"><span style={{width:((workspaceTourStep+1)/workspaceTourSteps.length*100)+"%"}}/></div><small className="mw-tour-step-count">STEP {workspaceTourStep+1} OF {workspaceTourSteps.length}</small><h2>{workspaceTourSteps[workspaceTourStep].title}</h2><p>{workspaceTourSteps[workspaceTourStep].description}</p><div className="mw-tour-point"><span>✓</span><div><b>You’re now on this page</b><small>Take a look around. The tour will guide you to the next section when you press Next.</small></div></div><div className="mw-tour-controls"><button type="button" className="mw-tour-skip" onClick={finishWorkspaceTour}>Skip tour</button><div><button type="button" className="mw-tour-back" disabled={workspaceTourStep===0} onClick={()=>moveWorkspaceTour(workspaceTourStep-1)}>Back</button><button type="button" className="mw-tour-start" onClick={()=>workspaceTourStep===workspaceTourSteps.length-1?finishWorkspaceTour():moveWorkspaceTour(workspaceTourStep+1)}>{workspaceTourStep===workspaceTourSteps.length-1?"Finish tour":"Next section"} <ArrowRight size={15}/></button></div></div></section></div>}</div></main></div>}
function CoachAvatar({mood="calm",size=84}){return <div className={"zh-coach-avatar zh-coach-avatar-"+mood} style={{width:size,height:size}} role="img" aria-label="Coach Zero avatar"><svg viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="coachCape" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#557b62"/><stop offset="1" stopColor="#243d32"/></linearGradient><linearGradient id="coachFace" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#f4d4b5"/><stop offset="1" stopColor="#d99d78"/></linearGradient></defs><circle cx="60" cy="60" r="58" fill="#17251f" stroke="#9bbd8c" strokeWidth="2"/><path d="M17 111c3-24 19-36 43-36s40 12 43 36" fill="url(#coachCape)" stroke="#a3bd91" strokeWidth="2"/><path d="M40 43c0-22 10-31 22-31 17 0 24 12 23 31l-4 18H42z" fill="#26312d"/><path d="M39 43c0-17 9-27 22-27 14 0 23 10 23 27-6-5-12-10-19-14-6 7-15 12-26 14" fill="#202a27"/><ellipse cx="61" cy="51" rx="22" ry="27" fill="url(#coachFace)"/><path d="M47 48q5-4 10 0M66 48q5-4 10 0" fill="none" stroke="#45352e" strokeWidth="2.5" strokeLinecap="round"/><circle cx="53" cy="53" r="2" fill="#292622"/><circle cx="72" cy="53" r="2" fill="#292622"/><path d={mood==="talk"?"M54 64q7 8 14 0":"M54 64q7 4 14 0"} fill="none" stroke="#7d493d" strokeWidth="2.5" strokeLinecap="round"/><path d="M38 43q-8 12-3 27l9-4-1-20M84 43q8 12 3 27l-9-4 1-20" fill="#26312d"/><path d="M47 78l14 11 14-11 8 33H39z" fill="#d9e4d1"/><path d="M61 84l-8 11 8 13 8-13z" fill="#9bbd8c"/><path d="M60 89l-4 6 4 7 4-7z" fill="#243d32"/><path d="M18 104q8-11 20-12M102 104q-8-11-20-12" fill="none" stroke="#9bbd8c" strokeWidth="2" opacity=".8"/></svg></div>}
function Heading({eyebrow,title,description,action,onAction}){return <header className="page-heading mw-page-hero"><div><small>{eyebrow}</small><h1>{title}</h1><p>{description}</p></div>{action&&<button className="primary" onClick={onAction}>{action}<ArrowRight size={15}/></button>}</header>}
function SectionTitle({title,note}){return <div className="section-title"><h2>{title}</h2><small>{note}</small></div>}
function CardTitle({eyebrow,title}){return <div className="card-title"><small>{eyebrow}</small><h3>{title}</h3></div>}
function Quick({icon:Icon,title,desc,go}){return <button className="quick-row" onClick={go}><span className="quick-icon"><Icon size={18}/></span><span><b>{title}</b><small>{desc}</small></span><ChevronRight size={17}/></button>}
function Empty({icon:Icon,title,text}){return <div className="empty"><Icon size={28}/><b>{title}</b><p>{text}</p></div>}
function Modal({title,close,children,wide=false,openingPicker=false,lineShowcase=false}){return <div className={"modal-backdrop"+((wide||openingPicker)?" modal-backdrop-wide":"")} onClick={close}><section className={"modal"+((wide||openingPicker||String(title).startsWith("Practise:"))?" modal-wide":"")+(wide?" modal-game-analysis":"")+(openingPicker?" modal-opening-picker":"")+(lineShowcase?" modal-line-showcase":"")} onClick={e=>e.stopPropagation()}><div className="modal-head"><h3>{title}</h3><button onClick={close}><X/></button></div>{children}</section></div>}
function SparklesIcon(){return <span>✦</span>}
class AppErrorBoundary extends React.Component{
constructor(props){super(props);this.state={error:null,diagnostics:""}}
static getDerivedStateFromError(error){return{error}}
componentDidCatch(error,info){const diagnostics=[String(error?.stack||error?.message||error),info?.componentStack||""].filter(Boolean).join("\n\nReact component stack:\n");this.setState({diagnostics});console.error('ZeroHeroChess render error:',error,info)}
render(){if(this.state.error)return <div className='mw-auth-screen'><div className='mw-auth-card'><h1>ZeroHeroChess error</h1><p>Your account data has not been deleted. The detailed error location is shown below so the cause can be traced:</p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:'45vh',overflowY:'auto',fontSize:12}}>{this.state.diagnostics||String(this.state.error.message||this.state.error)}</pre><button onClick={()=>window.location.reload()}>Reload app</button></div></div>;return this.props.children}
}
createRoot(document.getElementById('root')).render(<AppErrorBoundary><App/></AppErrorBoundary>);