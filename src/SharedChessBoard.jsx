import React,{useEffect,useId,useMemo,useRef,useState} from "react";
import {Chess} from "chess.js";
import {ArrowRight,X} from "lucide-react";
import {getBoardCoordinateLabels} from "./board-coordinates.js";

const storageGet=key=>{try{return window.localStorage.getItem(key)}catch{return null}};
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
export {ChessPiece};
export default Board;
