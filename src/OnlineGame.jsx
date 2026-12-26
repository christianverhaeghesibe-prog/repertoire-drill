import React,{useCallback,useEffect,useMemo,useRef,useState} from "react";
import {Chess} from "chess.js";
import {ArrowLeft,Flag,Mic,MicOff,PhoneOff,Volume2,VolumeX,Copy,RefreshCw,Headphones,Maximize2,Minimize2} from "lucide-react";
import {supabase} from "./lib/supabase.js";

const files="abcdefgh";
const RANKS=[{name:"Iron",min:0,max:799},{name:"Bronze",min:800,max:999},{name:"Silver",min:1000,max:1199},{name:"Gold",min:1200,max:1399},{name:"Platinum",min:1400,max:1599},{name:"Diamond",min:1600,max:1799},{name:"Ascendant",min:1800,max:1999},{name:"Immortal",min:2000,max:2999},{name:"Immortality",min:3000,max:5000}];
const rankForRating=value=>RANKS.find(r=>value>=r.min&&value<=r.max)||RANKS[RANKS.length-1];

const stockfishEval=worker=>fen=>new Promise((resolve,reject)=>{
 let score=0,settled=false;
 const finish=(err)=>{if(settled)return;settled=true;worker.removeEventListener("message",onMessage);clearTimeout(timer);err?reject(err):resolve(score)};
 const onMessage=event=>{const line=typeof event.data==="string"?event.data:String(event.data??"");const match=line.match(/\bscore (cp|mate) (-?\d+)/);if(match)score=match[1]==="mate"?(Number(match[2])>0?10000:-10000):Number(match[2]);if(line.startsWith("bestmove"))finish()};
 const timer=setTimeout(()=>finish(new Error("Stockfish analysis timed out")),12000);
 worker.addEventListener("message",onMessage);worker.postMessage("position fen "+fen);worker.postMessage("go depth 8");
});
async function estimateGameAccuracy(moves,playerColor){
 if(typeof Worker==="undefined"||!Array.isArray(moves)||!moves.length)return null;
 let worker;
 try{
  worker=new Worker("/engine/stockfish-19-lite-single.js");
  const send=message=>worker.postMessage(message);
  await new Promise((resolve,reject)=>{let ready=false;const timer=setTimeout(()=>reject(new Error("Engine did not initialise")),12000);const listener=e=>{const line=typeof e.data==="string"?e.data:String(e.data??"");if(line.includes("uciok")){send("isready")}if(line.includes("readyok")&&!ready){ready=true;clearTimeout(timer);worker.removeEventListener("message",listener);resolve()}};worker.addEventListener("message",listener);send("uci")});
  const evaluate=stockfishEval(worker),chess=new Chess(),losses=[];
  const selected=[];
  for(let i=0;i<moves.length;i++){const m=moves[i];const color=m.color||(i%2===0?"w":"b");if(color===playerColor&&selected.length<24)selected.push(i)}
  for(const index of selected){
   const replay=new Chess();let moveBefore=null;
   for(let i=0;i<=index;i++){const m=moves[i];if(i===index)moveBefore=replay.fen();const played=replay.move(m.san||{from:m.from,to:m.to,promotion:m.promotion||"q"});if(!played)throw new Error("Could not replay game moves")}
   const before=await evaluate(moveBefore),after=await evaluate(replay.fen());
   const moverAfter=-after;
   const winPct=cp=>100/(1+Math.exp(-0.00368208*Math.max(-10000,Math.min(10000,cp))));
   losses.push(Math.max(0,winPct(before)-winPct(moverAfter)));
  }
  if(!losses.length)return null;
  const avgLoss=losses.reduce((a,b)=>a+b,0)/losses.length;
  const accuracy=Math.max(0,Math.min(100,103.1668*Math.exp(-0.04354*avgLoss)-3.1669));
  return {accuracy:Number(accuracy.toFixed(2)),sampleSize:losses.length,depth:8};
 }catch{return null}finally{try{worker?.terminate()}catch{}}
}
export default function OnlineGame({roomId,user,onBack,gameInterface={}}){
 const uid=user?.id;
 const [room,setRoom]=useState(null),[game,setGame]=useState(()=>new Chess()),[selected,setSelected]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[now,setNow]=useState(Date.now()),[ratingResult,setRatingResult]=useState(null),[ratingGames,setRatingGames]=useState(0),[showPromotion,setShowPromotion]=useState(true),[focusMode,setFocusMode]=useState(false),[opponentName,setOpponentName]=useState("Opponent"),[opponentProfile,setOpponentProfile]=useState(null),[myProfile,setMyProfile]=useState(null),[opponentRating,setOpponentRating]=useState(null),[myGameRating,setMyGameRating]=useState(null),[showVersusIntro,setShowVersusIntro]=useState(false),[pieceStyle,setPieceStyle]=useState(()=>{try{const saved=localStorage.getItem("gm-lines-piece-style");return /^[a-z-]+$/.test(saved||"")?saved:"cburnett"}catch{return "cburnett"}});
 const [voiceState,setVoiceState]=useState("off"),[micReady,setMicReady]=useState(false),[opponentMuted,setOpponentMuted]=useState(false),[reportReason,setReportReason]=useState("suspected_smurfing"),[reportDetails,setReportDetails]=useState(""),[reportOpen,setReportOpen]=useState(false),[reportBusy,setReportBusy]=useState(false),[reportMessage,setReportMessage]=useState("");
 const audioRef=useRef(null),pcRef=useRef(null),streamRef=useRef(null),channelRef=useRef(null),queuedCandidates=useRef([]),clockExpiryAttempted=useRef(""),processedSignals=useRef(new Set());
 const focusStats=useRef({startedAt:0,awayStartedAt:0,departures:0,totalAwayMs:0,longestAwayMs:0});
 const behaviorFinalized=useRef(false);
 useEffect(()=>{if(room?.status!=="playing"){if(focusStats.current.awayStartedAt){const duration=Math.max(0,Date.now()-focusStats.current.awayStartedAt);focusStats.current.totalAwayMs+=duration;focusStats.current.longestAwayMs=Math.max(focusStats.current.longestAwayMs,duration);focusStats.current.awayStartedAt=0}return}if(!focusStats.current.startedAt)focusStats.current.startedAt=Date.now();const onVisibility=()=>{const stats=focusStats.current;if(document.visibilityState==="hidden"){if(!stats.awayStartedAt){stats.departures+=1;stats.awayStartedAt=Date.now()}}else if(stats.awayStartedAt){const duration=Math.max(0,Date.now()-stats.awayStartedAt);stats.totalAwayMs+=duration;stats.longestAwayMs=Math.max(stats.longestAwayMs,duration);stats.awayStartedAt=0}};document.addEventListener("visibilitychange",onVisibility);return()=>document.removeEventListener("visibilitychange",onVisibility)},[room?.status,roomId]);
 useEffect(()=>{const update=e=>setPieceStyle(e.detail||"cburnett");window.addEventListener("mw-piece-style",update);return()=>window.removeEventListener("mw-piece-style",update)},[]);
 const loadRoom=useCallback(async()=>{const {data,error}=await supabase.from("challenge_rooms").select("*").eq("id",roomId).single();if(error){setError(error.message);return}setRoom(data);try{const next=new Chess(data.fen);setGame(next)}catch{setError("This game position could not be loaded.")}},[roomId]);
 useEffect(()=>{loadRoom()},[loadRoom]);
 useEffect(()=>{const ch=supabase.channel("mw-room-"+roomId).on("postgres_changes",{event:"UPDATE",schema:"public",table:"challenge_rooms",filter:"id=eq."+roomId},payload=>{const r=payload.new;setRoom(r);try{setGame(new Chess(r.fen))}catch{}}).subscribe();return()=>{supabase.removeChannel(ch)}},[roomId]);
 useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),250);return()=>clearInterval(id)},[]);
 useEffect(()=>{if(room?.status!=="finished"||!uid)return;let active=true;(async()=>{const {data,error}=await supabase.from("online_rating_history").select("*").eq("game_id",roomId).eq("user_id",uid).maybeSingle();if(active&&!error&&data)setRatingResult(data);const control=(Math.floor(Number(room?.initial_ms||300000)/60000))+"+"+(Math.floor(Number(room?.increment_ms||0)/1000));const {data:ratingData}=await supabase.from("online_ratings").select("games").eq("user_id",uid).eq("time_control",control).maybeSingle();if(active)setRatingGames(Number(ratingData?.games||0))})();return()=>{active=false}},[room?.status,roomId,uid,room?.initial_ms,room?.increment_ms]);

 useEffect(()=>{if(room?.status!=="playing"){clockExpiryAttempted.current="";return}const turnKey=room.side_to_move+"-"+room.turn_started_at;const expired=(room.side_to_move==="w"&&whiteMs<=0)||(room.side_to_move==="b"&&blackMs<=0);if(expired&&clockExpiryAttempted.current!==turnKey){clockExpiryAttempted.current=turnKey;supabase.rpc("expire_challenge_clock",{p_room_id:roomId}).then(({error})=>{if(error)setError(error.message);loadRoom()})}},[room?.status,room?.side_to_move,room?.turn_started_at,whiteMs,blackMs,roomId,loadRoom]);
 const isWhite=room?.white_player_id===uid, myColor=isWhite?"w":"b", opponentId=room?(isWhite?room.black_player_id:room.white_player_id):null;
 useEffect(()=>{if(!uid)return;let active=true;(async()=>{const {data}=await supabase.from("social_profiles").select("*").eq("user_id",uid).maybeSingle();if(active)setMyProfile(data||user?.user_metadata||null)})();return()=>{active=false}},[uid]);
 useEffect(()=>{if(!opponentId)return;let active=true;(async()=>{const {data}=await supabase.from("social_profiles").select("*").eq("user_id",opponentId).maybeSingle();if(active){setOpponentProfile(data||null);setOpponentName(data?.display_name||data?.handle||"Opponent")}})();return()=>{active=false}},[opponentId]);
 useEffect(()=>{if(!room||!uid||!opponentId)return;let active=true;const control=(Math.floor(Number(room.initial_ms||300000)/60000))+"+"+(Math.floor(Number(room.increment_ms||0)/1000));(async()=>{const [mine,theirs]=await Promise.all([supabase.from("online_ratings").select("rating").eq("user_id",uid).eq("time_control",control).maybeSingle(),supabase.from("online_ratings").select("rating").eq("user_id",opponentId).eq("time_control",control).maybeSingle()]);if(active){setMyGameRating(mine.data?.rating??null);setOpponentRating(theirs.data?.rating??null)}})();return()=>{active=false}},[room?.id,room?.initial_ms,room?.increment_ms,uid,opponentId]);
 useEffect(()=>{if(room?.status!=="playing"||!opponentId)return;setShowVersusIntro(true);const timer=setTimeout(()=>setShowVersusIntro(false),2800);return()=>clearTimeout(timer)},[room?.status,roomId,opponentId]);
 const persistBehavior=useCallback(async(accuracy=null)=>{
  if(!uid||!roomId||!room||room.status==="waiting")return;
  const stats=focusStats.current,away=stats.awayStartedAt?Math.max(0,Date.now()-stats.awayStartedAt):0;
  const {error}=await supabase.rpc("record_online_game_behavior",{p_game_id:roomId,p_tab_departures:stats.departures,p_total_away_seconds:Math.round((stats.totalAwayMs+away)/1000),p_longest_away_seconds:Math.round(Math.max(stats.longestAwayMs,away)/1000),p_tracked_game_seconds:Math.max(0,Math.round((Date.now()-(stats.startedAt||Date.now()))/1000)),p_move_count:Array.isArray(room.moves)?room.moves.length:0,p_engine_accuracy:accuracy?.accuracy??null,p_accuracy_sample_size:accuracy?.sampleSize??0,p_engine_depth:accuracy?.depth??null});
  if(error)console.warn("Fair-play telemetry could not be saved:",error.message);
 },[uid,roomId,room]);
 useEffect(()=>{
  if(room?.status!=="playing")return;
  const flushWhenHidden=()=>{if(document.visibilityState==="hidden")persistBehavior()};
  const flushOnPageExit=()=>persistBehavior();
  document.addEventListener("visibilitychange",flushWhenHidden);
  window.addEventListener("pagehide",flushOnPageExit);
  return()=>{document.removeEventListener("visibilitychange",flushWhenHidden);window.removeEventListener("pagehide",flushOnPageExit)};
 },[room?.status,persistBehavior]);
 useEffect(()=>{
  if(room?.status==="playing"){const timer=setInterval(()=>persistBehavior(),15000);return()=>clearInterval(timer)}
  if(room?.status==="finished"&&!behaviorFinalized.current){behaviorFinalized.current=true;(async()=>{const result=await estimateGameAccuracy(room.moves||[],myColor);await persistBehavior(result)})()}
 },[room?.status,room?.moves,roomId,myColor,persistBehavior]);

 const myTurn=room?.status==="playing"&&!showVersusIntro&&room.side_to_move===myColor;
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
 const avatarOf=profile=>profile?.avatar_url||profile?.avatar||profile?.photo_url||profile?.picture||profile?.profile_image_url||profile?.user_metadata?.avatar_url||profile?.user_metadata?.picture||null;
 const initials=name=>(name||"Player").trim().split(/\\s+/).slice(0,2).map(part=>part[0]||"").join("").toUpperCase()||"P";
 const isCompetitive=!!(room?.is_ranked||room?.ranked||room?.rated||room?.competitive||room?.game_type==="competitive");
 const submitPlayerReport=async()=>{if(!uid||!opponentId||!room)return;setReportBusy(true);setReportMessage("");try{const {error}=await supabase.rpc("report_online_player",{p_target_id:opponentId,p_game_id:roomId,p_reason:reportReason,p_details:reportDetails.trim()||null});if(error)throw error;setReportOpen(false);setReportDetails("");setReportMessage("Report submitted for review. Reports are confidential and do not automatically penalise a player.")}catch(e){setReportMessage(e.message||"Could not submit report.")}finally{setReportBusy(false)}};

 const timeControl=(Math.floor(Number(room.initial_ms||300000)/60000))+"+"+(Math.floor(Number(room.increment_ms||0)/1000));
 const oldRank=ratingResult?rankForRating(ratingResult.old_rating):null;
 const newRank=ratingResult?rankForRating(ratingResult.new_rating):null;
 const promoted=!!(ratingResult&&ratingGames>=5&&ratingResult.rating_change>0&&oldRank?.name!==newRank?.name);
 return <div className={"mw-online-game "+(focusMode?"mw-online-focus-mode":"")}>
 {showVersusIntro&&<div className="zh-versus-intro" role="dialog" aria-label="Game starting"><div className="zh-versus-backdrop"/><div className="zh-versus-content"><div className="zh-versus-kicker">ZEROHEROCHESS · {isCompetitive?"COMPETITIVE MATCH":"CASUAL MATCH"}</div><div className="zh-versus-players">
 <div className="zh-versus-player"><div className="zh-versus-avatar">{avatarOf(myProfile)?<img src={avatarOf(myProfile)} alt="" referrerPolicy="no-referrer"/>:initials(myProfile?.display_name||myProfile?.handle||user?.user_metadata?.display_name||user?.user_metadata?.full_name||user?.email?.split("@")[0]||"You")}</div><b>{myProfile?.display_name||myProfile?.handle||user?.user_metadata?.display_name||user?.email?.split("@")[0]||"You"}</b><span>{isCompetitive&&myGameRating!=null?myGameRating+" rating":"YOU"}</span></div>
 <div className="zh-versus-mark">VS</div>
 <div className="zh-versus-player"><div className="zh-versus-avatar">{avatarOf(opponentProfile)?<img src={avatarOf(opponentProfile)} alt="" referrerPolicy="no-referrer"/>:initials(opponentName)}</div><b>{opponentName}</b><span>{isCompetitive&&opponentRating!=null?opponentRating+" rating":"OPPONENT"}</span></div>
 </div><div className="zh-versus-countdown">GAME ON</div><div className="zh-versus-progress"><i/></div><button onClick={()=>setShowVersusIntro(false)}>Skip intro <span>›</span></button></div></div>}<header className="mw-online-game-head"><button className="mw-online-back" onClick={onBack}><ArrowLeft size={16}/> Online Play</button><div><small>LIVE CHALLENGE · {timeControl} · {room.mode.toUpperCase()}</small><h1>{room.status==="waiting"?"Waiting for opponent":room.status==="finished"?"Game finished":"Your game"}</h1></div><code>{room.code}</code><button className="mw-online-focus-toggle" onClick={()=>setFocusMode(v=>!v)} title={focusMode?"Exit focus mode":"Enter focus mode"}>{focusMode?<Minimize2 size={16}/>:<Maximize2 size={16}/>}<span>{focusMode?"Exit focus":"Focus mode"}</span></button></header>
 {(error||notice)&&<div className="mw-online-message">{error||notice}<button onClick={()=>{setError("");setNotice("")}}>×</button></div>}
 {room.status==="finished"&&ratingResult&&showPromotion&&<div className="mw-rank-result-overlay"><div className="mw-rank-result-scene"><button className="mw-rank-result-close" onClick={()=>setShowPromotion(false)}>×</button><small>ZEROHERO RANKED · {timeControl}</small><div className={"mw-rank-result-badge "+(promoted?"is-promotion":"")}>{newRank?.name==="Immortality"?"✦":newRank?.name==="Immortal"?"♛":newRank?.name==="Ascendant"?"◆":"◇"}</div><h2>{ratingGames<5?"PLACEMENT GAME COMPLETE":promoted?"RANK PROMOTION!":ratingResult.rating_change===0?"RATING UNCHANGED":ratingResult.rating_change>0?"VICTORY · RATING UP":"GAME COMPLETE"}</h2><h3>{ratingGames<5?"Placement":newRank?.name||"Rank"} <span>{ratingResult.new_rating}</span></h3><div className={"mw-rank-result-delta "+(ratingResult.rating_change>=0?"positive":"negative")}>{ratingResult.rating_change>=0?"+":""}{ratingResult.rating_change} rating</div>{ratingGames<5?<p>{ratingGames}/5 placement games completed. Finish five games in this time control to unlock your rank badge.</p>:promoted&&<p>You reached {newRank.name}! Your new badge has been unlocked for {timeControl}.</p>}<button onClick={()=>setShowPromotion(false)}>Continue</button></div></div>}
 <div className={"mw-online-layout "+(gameInterface.layout||"classic")}><section className="mw-online-board-panel"><div className={"mw-online-clock "+(room.side_to_move==="b"&&room.status==="playing"?"active":"")}><span>BLACK</span><b>{fmt(blackMs)}</b></div><div className="mw-online-board">{board.map((row,r)=><div className="mw-online-rank" key={r}>{row.map((piece,c)=>{const sq=(isWhite?files[c]:files[7-c])+(isWhite?8-r:r+1);const light=((files.indexOf(sq[0])+Number(sq[1]))%2)===0;const actual=game.get(sq);return <button key={sq} className={"mw-online-square "+(light?"light":"dark")+(selected===sq?" selected":"")+(actual&&actual.color===myColor&&myTurn?" own":"")} onClick={()=>onSquare(sq,actual)} aria-label={sq}>{actual&&<img className={"chess-piece-svg "+(actual.color==="w"?"white-piece":"black-piece")} src={"https://lichess1.org/assets/piece/"+pieceStyle+"/"+actual.color+actual.type.toUpperCase()+".svg"} alt={(actual.color==="w"?"White ":"Black ")+({k:"king",q:"queen",r:"rook",b:"bishop",n:"knight",p:"pawn"}[actual.type])} draggable="false" loading="eager"/>}<small>{c===0?8-r:""}{r===7?files[c]:""}</small></button>})}</div>)}</div><div className={"mw-online-clock "+(room.side_to_move==="w"&&room.status==="playing"?"active":"")}><span>WHITE</span><b>{fmt(whiteMs)}</b></div></section>
 <aside className="mw-online-side">{focusMode&&<><div className="mw-focus-opponent"><small>OPPONENT</small><b>{opponentName}</b><span>{room.status==="playing"?(room.side_to_move===myColor?"Your turn":"Thinking…"):room.status==="finished"?"Game finished":"Waiting for opponent"}</span></div><div className={"mw-focus-player-clock "+(room.side_to_move!==(myColor==="w"?"w":"b")&&room.status==="playing"?"active":"")}><span>{opponentName}</span><small>OPPONENT CLOCK</small><b>{fmt(isWhite?blackMs:whiteMs)}</b></div><div className={"mw-focus-player-clock "+(myTurn?"active":"")}><span>You</span><small>YOUR CLOCK</small><b>{fmt(isWhite?whiteMs:blackMs)}</b></div></>}<div className="mw-online-player"><small>YOU ARE PLAYING AS</small><b>{isWhite?"White":"Black"}</b><span>{myTurn?"Your move":room.status==="playing"?"Opponent's move":room.status}</span></div>{gameInterface.showMoves!==false&&<div className="mw-online-moves"><h3>Moves</h3>{room.moves?.length?room.moves.map((m,i)=><span key={i}>{i%2===0?Math.floor(i/2)+1+". ":""}{m.san}</span>):<p>Make the first move.</p>}</div> }<div className="mw-online-actions"><button disabled={room.status!=="playing"} onClick={endGame}><Flag size={14}/> Resign</button><button onClick={()=>navigator.clipboard?.writeText(room.code)}><Copy size={14}/> Copy room code</button></div>
 {gameInterface.showVoice!==false&&<div className="mw-online-voice"><h3>Discord voice chat</h3><p>Want to talk while you play? Both players can join the ZeroHeroChess Discord server, then enter the community voice channel. Discord handles the microphone and call.</p><button onClick={()=>window.open("https://discord.gg/F2GPzDWGM","_blank","noopener,noreferrer")}><Headphones size={15}/> Join Discord Voice Chat</button><span className="mw-online-voice-status">Opens Discord. Choose the community voice channel after joining.</span></div>}</aside></div>
 {room.status==="finished"&&opponentId&&<section className="mw-online-report-panel"><button onClick={()=>setReportOpen(v=>!v)}><Flag size={14}/> Report opponent</button>{reportMessage&&<p>{reportMessage}</p>}{reportOpen&&<div className="mw-online-report-form"><h3>Report this player</h3><p>Only report behaviour that you genuinely believe affected fair play. Reports are reviewed; a report alone does not cause an automatic penalty.</p><select value={reportReason} onChange={e=>setReportReason(e.target.value)}><option value="suspected_smurfing">Suspected smurfing / alternate account</option><option value="intentional_throwing">Intentionally throwing games</option><option value="cheating">Suspected engine assistance / cheating</option><option value="abuse">Harassment or abusive behaviour</option><option value="other">Other competitive misconduct</option></select><textarea value={reportDetails} onChange={e=>setReportDetails(e.target.value)} maxLength={1000} placeholder="Add context (optional)…"/><div><button disabled={reportBusy} onClick={submitPlayerReport}>{reportBusy?"Submitting…":"Submit report"}</button><button onClick={()=>setReportOpen(false)}>Cancel</button></div></div>}</section>}
 <p className="mw-online-footnote">Moves are checked for legality in the chessboard. Keep voice chat respectful; reports are reviewed confidentially.</p></div>;
}
