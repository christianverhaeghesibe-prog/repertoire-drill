import React,{useEffect,useMemo,useState} from "react";
import {Chess} from "chess.js";
import {ArrowLeft,Eye,RefreshCw} from "lucide-react";
import {supabase} from "./lib/supabase.js";
import {getBoardCoordinateLabels} from "./board-coordinates.js";

const glyph={wk:"♔",wq:"♕",wr:"♖",wb:"♗",wn:"♘",wp:"♙",bk:"♚",bq:"♛",br:"♜",bb:"♝",bn:"♞",bp:"♟"};
const SpectatorGame=({roomId,onBack})=>{
 const [room,setRoom]=useState(null),[players,setPlayers]=useState({}),[error,setError]=useState(""),[loading,setLoading]=useState(true);
 const load=async()=>{
  const {data,error}=await supabase.from("challenge_rooms").select("id,white_player_id,black_player_id,mode,status,fen,moves,side_to_move,result,updated_at").eq("id",roomId).single();
  if(error){setError(error.message);setLoading(false);return}
  setRoom(data);setLoading(false);
  const ids=[data.white_player_id,data.black_player_id].filter(Boolean);
  if(ids.length){const p=await supabase.from("social_profiles").select("user_id,display_name,handle").in("user_id",ids);if(!p.error)setPlayers(Object.fromEntries((p.data||[]).map(item=>[item.user_id,item])))}
 };
 useEffect(()=>{let active=true;load();const channel=supabase.channel("zh-spectate-"+roomId).on("postgres_changes",{event:"UPDATE",schema:"public",table:"challenge_rooms",filter:"id=eq."+roomId},payload=>{if(active)setRoom(payload.new)}).subscribe();return()=>{active=false;supabase.removeChannel(channel)}},[roomId]);
 const board=useMemo(()=>{if(!room?.fen)return[];try{return new Chess(room.fen).board()}catch{return[]}},[room?.fen]);
 const moves=Array.isArray(room?.moves)?room.moves:[];
 const white=players[room?.white_player_id]?.display_name||"White";
 const black=players[room?.black_player_id]?.display_name||"Black";
 if(loading)return <div className="mw-social-page"><div className="mw-social-loading"><RefreshCw size={18}/> Loading live game…</div></div>;
 if(!room)return <div className="mw-social-page"><button className="mw-social-quiet" onClick={onBack}><ArrowLeft size={15}/> Back to friends</button><section className="mw-social-card"><h2>Game unavailable</h2><p>{error||"This game is no longer available to spectate."}</p></section></div>;
 return <div className="mw-social-page mw-social-spectator">
  <header className="mw-social-hero"><div><small>ZEROHEROCHESS · {room.status==="playing"?"LIVE SPECTATING":"GAME FINISHED"}</small><h1>{white} vs {black}</h1><p>Watch the game update live. Spectator mode is read-only.</p></div><div className="mw-social-hero-stat"><Eye size={20}/><b>{room.status==="playing"?"LIVE":room.result||"FINISHED"}</b><span>{String(room.mode||"").toUpperCase()}</span></div></header>
  <button className="mw-social-quiet" onClick={onBack}><ArrowLeft size={15}/> Back to friends</button>
  <div className="mw-social-spectator-layout">
   <section className="mw-social-card"><div className="mw-social-spectator-player"><b>{white}</b><span>White</span></div>
    <div className="mw-social-spectator-board" role="img" aria-label="Live chessboard, read only">{board.flatMap((row,r)=>row.map((piece,col)=>{const square=String.fromCharCode(97+col)+(8-r);const coordinates=getBoardCoordinateLabels(square,"White");return <div key={square} className={"mw-social-spectator-square "+((r+col)%2?"dark":"light")}>{piece&&<span className={piece.color==="w"?"white-piece":"black-piece"}>{glyph[piece.color+piece.type]}</span>}{coordinates.rank&&<small className="mw-spectator-coordinate-rank">{square[1]}</small>}{coordinates.file&&<small className="mw-spectator-coordinate-file">{square[0]}</small>}</div>}))}</div>
    <div className="mw-social-spectator-player"><b>{black}</b><span>Black</span></div>
   </section>
   <aside className="mw-social-card mw-social-spectator-moves"><small>LIVE MOVE LIST</small><h2>{moves.length} moves played</h2><div>{Array.from({length:Math.ceil(moves.length/2)},(_,i)=><p key={i}><b>{i+1}.</b> {moves[i*2]?.san||"…"} <span>{moves[i*2+1]?.san||""}</span></p>)}</div>{room.status==="playing"?<span className="mw-social-live-pill">● LIVE GAME</span>:<p>Game finished: {room.result||"Result unavailable"}</p>}</aside>
  </div>
 </div>;
};
export default SpectatorGame;
