import React,{useCallback,useEffect,useMemo,useRef,useState} from "react";
import {Chess} from "chess.js";
import {ArrowLeft,Flag,Mic,MicOff,PhoneOff,Volume2,VolumeX,Copy,RefreshCw,Headphones} from "lucide-react";
import {supabase} from "./lib/supabase.js";

const glyph={w:{k:"♔",q:"♕",r:"♖",b:"♗",n:"♘",p:"♙"},b:{k:"♚",q:"♛",r:"♜",b:"♝",n:"♞",p:"♟"}};
const files="abcdefgh";
const parsePiece=p=>p?glyph[p.color][p.type]:"";
export default function OnlineGame({roomId,user,onBack}){
 const uid=user?.id;
 const [room,setRoom]=useState(null),[game,setGame]=useState(()=>new Chess()),[selected,setSelected]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[now,setNow]=useState(Date.now());
 const [voiceState,setVoiceState]=useState("off"),[micReady,setMicReady]=useState(false),[opponentMuted,setOpponentMuted]=useState(false);
 const audioRef=useRef(null),pcRef=useRef(null),streamRef=useRef(null),channelRef=useRef(null),queuedCandidates=useRef([]),clockExpiryAttempted=useRef(""),processedSignals=useRef(new Set());
 const loadRoom=useCallback(async()=>{const {data,error}=await supabase.from("challenge_rooms").select("*").eq("id",roomId).single();if(error){setError(error.message);return}setRoom(data);try{const next=new Chess(data.fen);setGame(next)}catch{setError("This game position could not be loaded.")}},[roomId]);
 useEffect(()=>{loadRoom()},[loadRoom]);
 useEffect(()=>{const ch=supabase.channel("mw-room-"+roomId).on("postgres_changes",{event:"UPDATE",schema:"public",table:"challenge_rooms",filter:"id=eq."+roomId},payload=>{const r=payload.new;setRoom(r);try{setGame(new Chess(r.fen))}catch{}}).subscribe();return()=>{supabase.removeChannel(ch)}},[roomId]);
 useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),250);return()=>clearInterval(id)},[]);
 useEffect(()=>{if(room?.status!=="playing"){clockExpiryAttempted.current="";return}const turnKey=room.side_to_move+"-"+room.turn_started_at;const expired=(room.side_to_move==="w"&&whiteMs<=0)||(room.side_to_move==="b"&&blackMs<=0);if(expired&&clockExpiryAttempted.current!==turnKey){clockExpiryAttempted.current=turnKey;supabase.rpc("expire_challenge_clock",{p_room_id:roomId}).then(({error})=>{if(error)setError(error.message);loadRoom()})}},[room?.status,room?.side_to_move,room?.turn_started_at,whiteMs,blackMs,roomId,loadRoom]);
 const isWhite=room?.white_player_id===uid, myColor=isWhite?"w":"b", opponentId=room?(isWhite?room.black_player_id:room.white_player_id):null;
 const myTurn=room?.status==="playing"&&room.side_to_move===myColor;
 const clock=useCallback((ms,active)=>{const elapsed=active&&room?.turn_started_at?Math.max(0,now-new Date(room.turn_started_at).getTime()):0;return Math.max(0,ms-elapsed)},[now,room?.turn_started_at]);
 const whiteMs=clock(Number(room?.white_time_ms||0),room?.side_to_move==="w"&&room?.status==="playing"),blackMs=clock(Number(room?.black_time_ms||0),room?.side_to_move==="b"&&room?.status==="playing");
 const fmt=n=>{const sec=Math.ceil(n/1000);return Math.floor(sec/60)+":"+String(sec%60).padStart(2,"0")};
 const board=useMemo(()=>{const rows=game.board();if(!isWhite)rows.reverse();return rows.map((r,i)=>isWhite?r:[...r].reverse())},[game,isWhite]);
 const moveTo=async(to)=>{if(!selected||!myTurn||busy)return;try{const next=new Chess(game.fen());const move=next.move({from:selected,to,promotion:"q"});if(!move){setSelected(to);return}setBusy(true);setError("");const result=next.isCheckmate()?(myColor==="w"?"1-0":"0-1"):next.isDraw()?"1/2-1/2":null;const {error}=await supabase.rpc("submit_challenge_move",{p_room_id:roomId,p_expected_fen:game.fen(),p_next_fen:next.fen(),p_move:{from:move.from,to:move.to,san:move.san,uci:move.from+move.to+(move.promotion||""),color:move.color},p_result:result});if(error)throw error;setGame(next);setSelected(null);await loadRoom()}catch(e){setError(e.message||"Move could not be sent. Refreshing game…");await loadRoom()}finally{setBusy(false)}};
 const onSquare=async(sq,piece)=>{if(!myTurn||busy)return;if(selected){await moveTo(sq);return}if(piece&&piece.color===myColor)setSelected(sq)};
 const leaveVoice=()=>{try{channelRef.current&&supabase.removeChannel(channelRef.current)}catch{}channelRef.current=null;try{pcRef.current?.close()}catch{}pcRef.current=null;streamRef.current?.getTracks().forEach(t=>t.stop());streamRef.current=null;if(audioRef.current)audioRef.current.srcObject=null;setMicReady(false);setVoiceState("off")};
 useEffect(()=>()=>{try{pcRef.current?.close()}catch{}streamRef.current?.getTracks().forEach(t=>t.stop());if(channelRef.current)supabase.removeChannel(channelRef.current)},[]);
 const sendSignal=useCallback(async(payload)=>{if(!opponentId)return;const {error}=await supabase.from("challenge_voice_signals").insert({room_id:roomId,sender_id:uid,recipient_id:opponentId,payload});if(error)throw error},[roomId,uid,opponentId]);
 const startVoice=async()=>{if(!opponentId||voiceState!=="off")return;try{
 setError("");setVoiceState("connecting");processedSignals.current.clear();queuedCandidates.current=[];
 const stream=await navigator.mediaDevices.getUserMedia({audio:true});stream.getAudioTracks().forEach(t=>t.enabled=false);streamRef.current=stream;setMicReady(true);
 const pc=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"}]});pcRef.current=pc;
 stream.getTracks().forEach(t=>pc.addTrack(t,stream));
 pc.ontrack=e=>{if(audioRef.current){audioRef.current.srcObject=e.streams[0];audioRef.current.muted=opponentMuted;audioRef.current.play().catch(()=>{})}};
 pc.onicecandidate=e=>{if(e.candidate)sendSignal({type:"candidate",candidate:e.candidate.toJSON()}).catch(err=>setError(err.message))};
 pc.onconnectionstatechange=()=>setVoiceState(pc.connectionState==="connected"?"connected":pc.connectionState==="failed"?"failed":"connecting");
 const processSignal=async msg=>{if(!msg||msg.room_id!==roomId||processedSignals.current.has(msg.id))return;processedSignals.current.add(msg.id);try{const data=msg.payload;if(data.type==="offer"&&myColor==="b"){await pc.setRemoteDescription(data.description);for(const candidate of queuedCandidates.current)await pc.addIceCandidate(candidate);queuedCandidates.current=[];const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await sendSignal({type:"answer",description:pc.localDescription.toJSON()})}else if(data.type==="answer"&&myColor==="w"){await pc.setRemoteDescription(data.description);for(const candidate of queuedCandidates.current)await pc.addIceCandidate(candidate);queuedCandidates.current=[]}else if(data.type==="candidate"){const candidate=new RTCIceCandidate(data.candidate);if(pc.remoteDescription)await pc.addIceCandidate(candidate);else queuedCandidates.current.push(candidate)}else if(data.type==="hangup"){leaveVoice()}}catch(err){setError("Voice connection: "+err.message)}};
 const channel=supabase.channel("mw-voice-"+roomId+"-"+uid).on("postgres_changes",{event:"INSERT",schema:"public",table:"challenge_voice_signals",filter:"recipient_id=eq."+uid},({new:msg})=>processSignal(msg)).subscribe();channelRef.current=channel;
 if(myColor==="b"){
  const {data:offers,error:offerError}=await supabase.from("challenge_voice_signals").select("id,room_id,sender_id,recipient_id,payload,created_at").eq("room_id",roomId).eq("recipient_id",uid).filter("payload->>type","eq","offer").order("created_at",{ascending:false}).limit(1);
  if(offerError)throw offerError;
  const offer=offers?.[0];
  if(offer&&Date.now()-new Date(offer.created_at).getTime()<120000){await processSignal(offer);const {data:candidates,error:candidateError}=await supabase.from("challenge_voice_signals").select("id,room_id,sender_id,recipient_id,payload,created_at").eq("room_id",roomId).eq("recipient_id",uid).eq("sender_id",offer.sender_id).filter("payload->>type","eq","candidate").gte("created_at",offer.created_at).order("created_at");if(candidateError)throw candidateError;for(const candidate of candidates||[])await processSignal(candidate)}
 }
 if(myColor==="w"){const offer=await pc.createOffer();await pc.setLocalDescription(offer);await sendSignal({type:"offer",description:pc.localDescription.toJSON()})}
 setVoiceState("connecting");
 }catch(e){leaveVoice();setError(e.name==="NotAllowedError"?"Microphone permission was denied. Allow microphone access in your browser to use voice.":e.message||"Voice chat could not start.")}};
 const pushMic=enabled=>{streamRef.current?.getAudioTracks().forEach(t=>t.enabled=!!enabled)};
 const toggleOpponentMute=()=>{const v=!opponentMuted;setOpponentMuted(v);if(audioRef.current)audioRef.current.muted=v};
 const endGame=async()=>{if(!room||room.status!=="playing")return;const result=window.confirm("Resign this game?")?(myColor==="w"?"0-1":"1-0"):null;if(!result)return;const {error}=await supabase.rpc("finish_challenge_game",{p_room_id:roomId,p_result:result});if(error)setError(error.message);else await loadRoom()};
 if(!room)return <div className="mw-online-game"><button onClick={onBack}><ArrowLeft/> Back</button><p>Loading game…</p></div>;
 const opponent=opponentId?(isWhite?"Black":"White"):"Waiting for opponent";
 return <div className="mw-online-game"><header className="mw-online-game-head"><button className="mw-online-back" onClick={onBack}><ArrowLeft size={16}/> Friends & Social</button><div><small>LIVE CHALLENGE · {room.mode.toUpperCase()}</small><h1>{room.status==="waiting"?"Waiting for opponent":room.status==="finished"?"Game finished":"Your game"}</h1></div><code>{room.code}</code></header>
 {(error||notice)&&<div className="mw-online-message">{error||notice}<button onClick={()=>{setError("");setNotice("")}}>×</button></div>}
 <div className="mw-online-layout"><section className="mw-online-board-panel"><div className={"mw-online-clock "+(room.side_to_move==="b"&&room.status==="playing"?"active":"")}><span>BLACK</span><b>{fmt(blackMs)}</b></div><div className="mw-online-board">{board.map((row,r)=><div className="mw-online-rank" key={r}>{row.map((piece,c)=>{const sq=(isWhite?files[c]:files[7-c])+(isWhite?8-r:r+1);const light=((files.indexOf(sq[0])+Number(sq[1]))%2)===0;const actual=game.get(sq);return <button key={sq} className={"mw-online-square "+(light?"light":"dark")+(selected===sq?" selected":"")+(actual&&actual.color===myColor&&myTurn?" own":"")} onClick={()=>onSquare(sq,actual)} aria-label={sq}>{parsePiece(actual)}<small>{c===0?8-r:""}{r===7?files[c]:""}</small></button>})}</div>)}</div><div className={"mw-online-clock "+(room.side_to_move==="w"&&room.status==="playing"?"active":"")}><span>WHITE</span><b>{fmt(whiteMs)}</b></div></section>
 <aside className="mw-online-side"><div className="mw-online-player"><small>YOU ARE PLAYING AS</small><b>{isWhite?"White":"Black"}</b><span>{myTurn?"Your move":room.status==="playing"?"Opponent's move":room.status}</span></div><div className="mw-online-moves"><h3>Moves</h3>{room.moves?.length?room.moves.map((m,i)=><span key={i}>{i%2===0?Math.floor(i/2)+1+". ":""}{m.san}</span>):<p>Make the first move.</p>}</div><div className="mw-online-actions"><button disabled={room.status!=="playing"} onClick={endGame}><Flag size={14}/> Resign</button><button onClick={()=>navigator.clipboard?.writeText(room.code)}><Copy size={14}/> Copy room code</button></div>
 <div className="mw-online-voice"><h3>Discord voice chat</h3><p>Want to talk while you play? Both players can join the ZeroHeroChess Discord server, then enter the community voice channel. Discord handles the microphone and call.</p><button onClick={()=>window.open("https://discord.gg/F2GPzDWGM","_blank","noopener,noreferrer")}><Headphones size={15}/> Join Discord Voice Chat</button><span className="mw-online-voice-status">Opens Discord. Choose the community voice channel after joining.</span></div></aside></div>
 <p className="mw-online-footnote">Moves are checked for legality in the chessboard. Keep voice chat respectful; report or block anyone who makes you uncomfortable.</p></div>;
}
