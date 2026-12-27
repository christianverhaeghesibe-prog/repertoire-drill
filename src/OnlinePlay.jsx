import React,{useCallback,useEffect,useMemo,useState} from "react";
import{supabase}from"./lib/supabase.js";
import OnlineGame from "./OnlineGame.jsx";
import{Activity,ArrowLeft,ArrowRight,Check,Clock,Loader2,Search,Swords,Users,X,Zap,Trophy}from"lucide-react";

const CONTROLS=[
 {id:"1+0",label:"1 + 0",mode:"bullet",initial:60000,increment:0,group:"Bullet"},
 {id:"2+1",label:"2 + 1",mode:"bullet",initial:120000,increment:1000,group:"Bullet"},
 {id:"3+0",label:"3 + 0",mode:"blitz",initial:180000,increment:0,group:"Blitz"},
 {id:"5+0",label:"5 + 0",mode:"blitz",initial:300000,increment:0,group:"Blitz"},
 {id:"5+3",label:"5 + 3",mode:"blitz",initial:300000,increment:3000,group:"Blitz"},
 {id:"10+0",label:"10 + 0",mode:"rapid",initial:600000,increment:0,group:"Rapid"},
 {id:"15+10",label:"15 + 10",mode:"rapid",initial:900000,increment:10000,group:"Rapid"}
];
const RANKS=[{name:"Iron",min:200,max:799},{name:"Bronze",min:800,max:999},{name:"Silver",min:1000,max:1199},{name:"Gold",min:1200,max:1399},{name:"Platinum",min:1400,max:1599},{name:"Diamond",min:1600,max:1799},{name:"Ascendant",min:1800,max:1999},{name:"Immortal",min:2000,max:2999},{name:"Immortality",min:3000,max:5000}];
const rankForRating=value=>{const safe=Math.max(200,Number(value)||200);return RANKS.find(r=>safe>=r.min&&safe<=r.max)||RANKS[RANKS.length-1]};
const PREVIEW_FEN_ROWS=["rnbqkbnr","pppppppp","........","........","........","........","PPPPPPPP","RNBQKBNR"];
function QuickPairingBoard({control,setControl,selected,competitive,guest,locked,queue,busy,onStart,onCancel,rating,currentRank,isPlaced,placementGames,onRanks,activeTab,onTabChange,games,gamesBusy,players,playersBusy,onSelectPlayer}){
 const [pieceStyle,setPieceStyle]=useState(()=>{try{const saved=localStorage.getItem("gm-lines-piece-style");return /^[a-z-]+$/.test(saved||"")?saved:"cburnett"}catch{return "cburnett"}});
 useEffect(()=>{const update=e=>setPieceStyle(e.detail||"cburnett");window.addEventListener("mw-piece-style",update);return()=>window.removeEventListener("mw-piece-style",update)},[]);
 const pieces={k:"King",q:"Queen",r:"Rook",b:"Bishop",n:"Knight",p:"Pawn"};
 return <section className="zh-quick-arena">
  <div className="zh-quick-board-wrap">
   <div className="zh-quick-board-top"><span><i/> OPPONENT</span><b>—</b><strong>{selected.id}</strong></div>
   <div className="zh-quick-board">{PREVIEW_FEN_ROWS.flatMap((row,r)=>row.split("").map((piece,c)=>{const isPiece=piece!==".";const white=piece===piece.toUpperCase();const letter=piece.toUpperCase();return <div key={r+"-"+c} className={"zh-quick-square "+((r+c)%2?"dark":"light")}>{isPiece&&<img className={"chess-piece-svg "+(white?"white-piece":"black-piece")} src={"https://lichess1.org/assets/piece/"+pieceStyle+"/"+(white?"w":"b")+letter+".svg"} alt={(white?"White ":"Black ")+(pieces[piece.toLowerCase()]||"chess piece")} draggable="false" loading="eager"/>}</div>}))}</div>
   <div className="zh-quick-board-bottom"><span><i/> YOU</span><b>{competitive?(isPlaced?currentRank.name:"PLACEMENT"):"CASUAL"}</b><strong>{selected.id}</strong></div>
  </div>
  <aside className="zh-quick-side-panel">
   <div className={"zh-quick-tabs "+(competitive?"is-competitive":"")}>
    <button className={activeTab==="new"?"active":""} onClick={()=>onTabChange("new")}>♟ &nbsp; New Game</button>
    <button className={activeTab==="games"?"active":""} onClick={()=>onTabChange("games")}>▦ &nbsp; Games</button>
    {!competitive&&!guest&&<button className={activeTab==="players"?"active":""} onClick={()=>onTabChange("players")}>♙ &nbsp; Players</button>}
   </div>
   {activeTab==="new"&&<>
    <div className="zh-quick-mode-label"><Zap size={15}/><b>{selected.id} · {selected.group}</b><span>{competitive?"RANKED":"UNRATED"}</span></div>
    <div className="zh-quick-control-picker"><label>TIME CONTROL</label><div>{CONTROLS.map(c=><button key={c.id} className={control===c.id?"active":""} onClick={()=>setControl(c.id)} disabled={queue==="waiting"}><b>{c.label}</b><small>{c.group}</small></button>)}</div></div>
    {competitive&&<div className="zh-quick-rating-strip"><span>YOUR RATING</span><b>{rating}</b><small>{isPlaced?currentRank.name:"Placement · "+placementGames+"/5"}</small></div>}
    {queue==="waiting"?<div className="zh-quick-searching"><span className="zh-quick-pulse"/><div><b>Searching for opponent…</b><small>{selected.group} · {selected.id}</small></div><button onClick={onCancel} disabled={busy}>Cancel</button></div>:<button className="zh-quick-start" onClick={onStart} disabled={busy||locked}>{busy?<Loader2 size={18}/>:<Zap size={18}/>} {busy?"Please wait…":locked?(competitive?"Sign in for Ranked":"Preparing guest session…"):competitive?"Start Game":"Find Opponent"} <ArrowRight size={18}/></button>}
    {competitive?<div className="zh-quick-ranked-info"><div><span>♜</span><b>Ranked matchmaking</b></div><p>We match you with players in your rank tier and the same time control. Your rank and rating are updated after the game.</p><button onClick={onRanks}>View rank ladder <ArrowRight size={14}/></button></div>:!guest&&<div className="zh-quick-action-links"><button onClick={()=>onTabChange("players")}><span>⚔️</span><b>Challenge a Player</b><ArrowRight size={15}/></button></div>}
    <p className="zh-quick-footnote">{competitive?"Ranked games count toward your selected time-control rating.":"Casual games do not affect your competitive rating."}</p>
   </>}
   {activeTab==="games"&&<div className="zh-quick-tab-content"><div className="zh-quick-tab-heading"><b>Recent games</b><small>Latest 15 ZeroHeroChess matches</small></div>{gamesBusy?<div className="mw-online-empty">Loading your games…</div>:games.length?games.map(g=><article className="zh-quick-game-row" key={g.id}><div><b>{g.opponent}</b><small>{g.gameType} · {g.timeControl} · {g.date}</small></div><strong className={g.outcome==="win"?"positive":g.outcome==="loss"?"negative":""}>{g.result}</strong></article>):<div className="mw-online-empty">Your completed Casual and Competitive games will appear here.</div>}</div>}
   {activeTab==="players"&&!competitive&&!guest&&<div className="zh-quick-tab-content"><div className="zh-quick-tab-heading"><b>Players</b><small>Find someone to challenge</small></div>{playersBusy?<div className="mw-online-empty">Loading players…</div>:players.length?players.map(p=><button className="zh-quick-player-row" key={p.user_id} onClick={()=>onSelectPlayer(p)}><span className="mw-online-player-avatar">{(p.display_name||p.handle||"P").slice(0,1).toUpperCase()}</span><span><b>{p.display_name||p.handle||"Chess player"}</b><small>@{p.handle||"player"}</small></span><ArrowRight size={15}/></button>):<div className="mw-online-empty">No community players found yet.</div>}</div>}
  </aside>
 </section>;
}
const OnlinePlay=({user,onBack,lichessUsername,chessComUsername,gameInterface={},initialView="play"})=>{
 const uid=user?.id;
 const isGuest=!!user?.is_anonymous;
 const [control,setControl]=useState("5+0"),[rankings,setRankings]=useState([]),[rankHistory,setRankHistory]=useState([]),[leaders,setLeaders]=useState([]),[queue,setQueue]=useState("idle"),[search,setSearch]=useState(""),[roomCode,setRoomCode]=useState(""),[showPrivateInvite,setShowPrivateInvite]=useState(false),[profiles,setProfiles]=useState([]),[incoming,setIncoming]=useState([]),[sent,setSent]=useState([]),[selectedRoomId,setSelectedRoomId]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[activeTab,setActiveTab]=useState("new"),[recentGames,setRecentGames]=useState([]),[gamesBusy,setGamesBusy]=useState(false),[playersBusy,setPlayersBusy]=useState(false),[selectedPlayer,setSelectedPlayer]=useState(null);
 const selected=CONTROLS.find(x=>x.id===control)||CONTROLS[3];
 const matchmakingLocked=!uid||(initialView==="ranked"&&isGuest);
 useEffect(()=>{if(initialView==="ranked"&&activeTab==="players")setActiveTab("new")},[initialView,activeTab]);
 const ratingRow=rankings.find(x=>x.time_control===selected.id);
 const rating=Number(ratingRow?.rating??200);
 const currentRank=rankForRating(rating);
 const placementGames=Number(ratingRow?.games||0);
 const isPlaced=placementGames>=5;
 const loadCompetitive=useCallback(async()=>{if(!uid||isGuest||initialView!=="ranked")return;const [r,h,l]=await Promise.all([supabase.from("online_ratings").select("user_id,time_control,rating,games,wins,draws,losses").eq("user_id",uid),supabase.from("online_rating_history").select("id,game_id,time_control,old_rating,new_rating,rating_change,score,created_at").eq("user_id",uid).order("created_at",{ascending:false}).limit(20),supabase.from("online_ratings").select("user_id,time_control,rating,games").eq("time_control",selected.id).order("rating",{ascending:false}).limit(10)]);if(!r.error)setRankings(r.data||[]);if(!h.error)setRankHistory(h.data||[]);if(!l.error)setLeaders(l.data||[])},[uid,selected.id,isGuest,initialView]);
 useEffect(()=>{loadCompetitive()},[loadCompetitive]);
 useEffect(()=>{if(initialView!=="play"||uid)return;let active=true;(async()=>{try{const {data,error}=await supabase.auth.getSession();if(!active||error)throw error||new Error("Could not check the guest session.");if(data?.session?.user)return;const {error:guestError}=await supabase.auth.signInAnonymously({options:{data:{display_name:"Guest"}}});if(active&&guestError)throw guestError;}catch(e){if(active)setError("Guest Casual matchmaking is unavailable right now: "+(e?.message||"Please try again."));}})();return()=>{active=false}},[initialView,uid]);
 const refresh=useCallback(async()=>{
  if(!uid||isGuest){setProfiles([]);setIncoming([]);setSent([]);setPlayersBusy(false);return;}
  setPlayersBusy(true);
  const [p,i,s]=await Promise.all([
   supabase.from("social_profiles").select("user_id,handle,display_name").neq("user_id",uid).order("handle").limit(500),
   supabase.from("social_challenge_invites").select("id,sender_id,recipient_id,room_id,mode,created_at,status").eq("recipient_id",uid).eq("status","pending").order("created_at",{ascending:false}).limit(30),
   supabase.from("social_challenge_invites").select("id,sender_id,recipient_id,room_id,mode,created_at,status").eq("sender_id",uid).eq("status","pending").order("created_at",{ascending:false}).limit(30)
  ]);
  if(p.error||i.error||s.error){setError((p.error||i.error||s.error).message);setPlayersBusy(false);return}
  setProfiles(p.data||[]);setIncoming(i.data||[]);setSent(s.data||[]);setPlayersBusy(false);
 },[uid,isGuest]);
 useEffect(()=>{refresh()},[refresh]);
 useEffect(()=>{if(!uid)return;let active=true;setGamesBusy(true);(async()=>{try{const {data,error}=await supabase.from("challenge_rooms").select("id,white_player_id,black_player_id,mode,status,result,initial_ms,increment_ms,created_at,updated_at").or("white_player_id.eq."+uid+",black_player_id.eq."+uid).eq("status","finished").order("updated_at",{ascending:false}).limit(15);if(error)throw error;const rooms=data||[];const opponentIds=[...new Set(rooms.map(r=>r.white_player_id===uid?r.black_player_id:r.white_player_id).filter(Boolean))];let names={};if(opponentIds.length){const {data:ps}=await supabase.from("social_profiles").select("user_id,handle,display_name").in("user_id",opponentIds);for(const p of ps||[])names[p.user_id]=p.display_name||p.handle||"Chess player"}const ids=rooms.map(r=>r.id);let rated=new Set();if(ids.length){const {data:rh}=await supabase.from("online_rating_history").select("game_id").eq("user_id",uid).in("game_id",ids);for(const row of rh||[])rated.add(row.game_id)}const mapped=rooms.map(r=>{const isWhite=r.white_player_id===uid;const opponentId=isWhite?r.black_player_id:r.white_player_id;const result=r.result||"—";const outcome=result==="1/2-1/2"?"draw":result==="1-0"?(isWhite?"win":"loss"):result==="0-1"?(isWhite?"loss":"win"):"unknown";const date=r.updated_at||r.created_at;return{id:r.id,opponent:names[opponentId]||"Chess player",result,outcome,gameType:rated.has(r.id)?"Competitive":"Casual",timeControl:Math.floor(Number(r.initial_ms||300000)/60000)+"+"+Math.floor(Number(r.increment_ms||0)/1000),date:date?new Date(date).toLocaleDateString():"—"}});if(active)setRecentGames(mapped)}catch(e){if(active)setError(e.message||"Could not load recent games.")}finally{if(active)setGamesBusy(false)}})();return()=>{active=false}},[uid]);
 useEffect(()=>{
  if(queue!=="waiting")return;
  const poll=async()=>{const {data,error}=await supabase.rpc("online_matchmaking_status");if(error){setError(error.message);setQueue("idle");return}if(data?.status==="matched"&&data.room_id){setQueue("idle");setSelectedRoomId(data.room_id);setNotice("Opponent found — game ready!")}else if(data?.status==="idle"){setQueue("idle");setNotice("Your search expired. Start a new search to keep looking.")}};
  const timer=setInterval(poll,2500);poll();return()=>clearInterval(timer);
 },[queue]);
 useEffect(()=>{if(queue!=="waiting")return;return()=>{supabase.rpc("online_leave_matchmaking")}},[queue]);
 useEffect(()=>{if(!uid||isGuest)return;const channel=supabase.channel("mw-online-play-"+uid).on("postgres_changes",{event:"*",schema:"public",table:"social_challenge_invites"},refresh).subscribe();return()=>{supabase.removeChannel(channel)}},[uid,refresh,isGuest]);
 const people=useMemo(()=>Object.fromEntries(profiles.map(p=>[p.user_id,p])),[profiles]);
 const filtered=profiles.filter(p=>(p.handle+" "+p.display_name).toLowerCase().includes(search.trim().toLowerCase()));
 const quickMatch=async()=>{
  setBusy(true);setError("");setNotice("");
  try{const {data,error}=await supabase.rpc("online_quick_match",{p_mode:selected.mode,p_initial_ms:selected.initial,p_increment_ms:selected.increment,p_rating:initialView==="ranked"?rating:200,p_is_ranked:initialView==="ranked"});if(error)throw error;
   if(data?.status==="matched"&&data.room_id){setSelectedRoomId(data.room_id);setQueue("idle");setNotice("Opponent found — game ready!")}
   else{setQueue("waiting");setNotice("Searching for a player near your rating…")}
  }catch(e){setError(e.message||"Could not start matchmaking.")}finally{setBusy(false)}
 };
 const cancelQueue=async()=>{setBusy(true);const {error}=await supabase.rpc("online_leave_matchmaking");if(error)setError(error.message);else{setQueue("idle");setNotice("Matchmaking cancelled.")}setBusy(false)};
 const challenge=async(id)=>{
  setBusy(true);setError("");setNotice("");
  try{const {error}=await supabase.rpc("online_send_challenge",{p_recipient_id:id,p_mode:selected.mode,p_initial_ms:selected.initial,p_increment_ms:selected.increment});if(error)throw error;setNotice("Challenge sent to @"+(people[id]?.handle||"player")+".");await refresh()}
  catch(e){setError(e.message||"Could not send challenge.")}finally{setBusy(false)}
 };
 const respond=async(invite,decision)=>{
  setBusy(true);setError("");
  try{const {data,error}=await supabase.rpc("social_respond_challenge",{p_invite_id:invite.id,p_decision:decision});if(error)throw error;await refresh();if(decision==="accepted"&&data?.room_id)setSelectedRoomId(data.room_id);else setNotice("Challenge declined.")}
  catch(e){setError(e.message||"Could not respond to challenge.")}finally{setBusy(false)}
 };
 const createPrivateRoom=async()=>{
  setBusy(true);setError("");setNotice("");
  try{const {data,error}=await supabase.rpc("create_challenge_room",{p_mode:selected.mode});if(error)throw error;if(!data)throw new Error("The private room was created without a room ID.");setSelectedRoomId(data);setNotice("Private room created. Share the room code with your invited player.")}
  catch(e){setError(e.message||"Could not create a private room.")}finally{setBusy(false)}
 };
 const joinPrivateRoom=async()=>{
  const code=roomCode.trim().toUpperCase();if(!/^[A-Z0-9]{6,12}$/.test(code)){setError("Enter the room code you received (6–12 letters or numbers).");return}
  setBusy(true);setError("");setNotice("");
  try{const {data,error}=await supabase.rpc("join_challenge_room",{p_code:code});if(error)throw error;if(!data)throw new Error("The room could not be joined.");setSelectedRoomId(data);setRoomCode("")}
  catch(e){setError(e.message||"Could not join that room. Check the code and try again.")}finally{setBusy(false)}
 };

 if(selectedRoomId)return <OnlineGame roomId={selectedRoomId} user={user} gameInterface={gameInterface} onBack={()=>{setSelectedRoomId(null);refresh();loadCompetitive()}}/>;
 return <main className="mw-online-play-page">
  <header className="mw-online-play-header"><button className="mw-online-back-link" onClick={onBack}><ArrowLeft size={16}/> Workplace</button><div className="mw-online-play-title"><span className="mw-online-play-icon">{initialView==="ranked"?<Trophy size={23}/>:<Swords size={23}/>}</span><div><small>ZEROHEROCHESS · {initialView==="ranked"?"COMPETITIVE RANKS":"LIVE MATCHMAKING"}</small><h1>{initialView==="ranked"?"Competitive":"Casual"}</h1><p>{initialView==="ranked"?"Climb the ladder, complete placements and track your rank in every time control.":"Find a casual opponent instantly, or challenge people directly when signed in."}</p></div></div></header>
  {(error||notice)&&<div className={"mw-online-feedback "+(error?"is-error":"")}>{error||notice}<button onClick={()=>{setError("");setNotice("")}}><X size={14}/></button></div>}
  {initialView==="ranked"&&<section className="mw-rank-overview">
   <div className="mw-rank-overview-head"><div><small>ZEROHERO RANKED · {selected.id}</small><h2>Your competitive rank</h2><p>Every time control has its own rating, rank and progression.</p></div><div className="mw-rank-current"><span className={"mw-rank-emblem mw-rank-icon-"+currentRank.name.toLowerCase()} aria-label={currentRank.name+" rank emblem"}>{({Iron:"⚒",Bronze:"⬟",Silver:"⚔",Gold:"♛",Platinum:"✧",Diamond:"◇",Ascendant:"⬢",Immortal:"♜",Immortality:"✦"})[currentRank.name]}</span><b>{isPlaced?currentRank.name:"Placement"}</b><strong>{rating}</strong><small>{isPlaced?(rating>=3000?"IMMORTALITY ACHIEVED":Math.max(0,currentRank.max-rating+1)+" points to "+(RANKS[RANKS.indexOf(currentRank)+1]?.name||"next milestone")):""+placementGames+"/5 placement games completed"}</small></div></div>
   <div className="mw-rank-placement-note"><div className="mw-rank-placement-copy"><b>{isPlaced?"RANK STATUS · ACTIVE":"RANK STATUS · PLACEMENT"}</b><span>{isPlaced?"Your "+selected.id+" rank is active. Keep winning to climb.":"Complete five competitive games to reveal your "+selected.id+" rank."}</span></div><div className="mw-rank-placement-track"><i style={{width:(Math.min(5,placementGames)/5*100)+"%"}}/></div><b>{Math.min(5,placementGames)} <span>/ 5 PLACEMENT MATCHES</span></b></div><div className="mw-rank-stat-strip"><div><small>PEAK RATING</small><strong>{Math.max(rating,...rankHistory.filter(x=>x.time_control===selected.id).map(x=>Number(x.new_rating)||0))}</strong></div><div><small>MATCHES PLAYED</small><strong>{placementGames}</strong></div><div><small>WINS</small><strong>{Number(ratingRow?.wins||0)}</strong></div><div><small>WIN RATE</small><strong>{placementGames?Math.round(Number(ratingRow?.wins||0)/placementGames*100)+"%":"—"}</strong></div></div><div className="mw-rank-ladder">{RANKS.map(r=><div key={r.name} className={"mw-rank-tier "+(isPlaced&&r.name===currentRank.name?"active":isPlaced&&rating>r.max?"passed":"")}><span className={"mw-rank-tier-icon mw-rank-icon-"+r.name.toLowerCase()} aria-hidden="true">{({Iron:"⚒",Bronze:"⬟",Silver:"⚔",Gold:"♛",Platinum:"✧",Diamond:"◇",Ascendant:"⬢",Immortal:"♜",Immortality:"✦"})[r.name]}</span><b>{r.name}</b><small>{r.min}–{r.max===5000?"3000+":r.max}</small></div>)}</div>
   <div className="mw-rank-lower"><div><h3>{selected.id} · Recent rating changes</h3>{rankHistory.filter(x=>x.time_control===selected.id).slice(0,4).map(x=><div className="mw-rank-history-row" key={x.id}><span>{new Date(x.created_at).toLocaleDateString()}</span><b>{x.old_rating} → {x.new_rating}</b><strong className={x.rating_change>=0?"positive":"negative"}>{x.rating_change>=0?"+":""}{x.rating_change}</strong></div>)||<p className="mw-online-empty">Your rating history will appear after your first ranked game.</p>}{!rankHistory.some(x=>x.time_control===selected.id)&&<p className="mw-online-empty">Your rating history will appear after your first ranked game.</p>}</div><div><h3>{selected.id} · Leaderboard</h3>{leaders.map((x,i)=><div className="mw-rank-leader-row" key={x.user_id}><span>#{i+1}</span><b>{profiles.find(p=>p.user_id===x.user_id)?.display_name||profiles.find(p=>p.user_id===x.user_id)?.handle||"Player"}</b><strong>{x.rating}</strong></div>)}{!leaders.length&&<p className="mw-online-empty">No ranked players yet in this time control.</p>}</div></div>
  </section>}
  <QuickPairingBoard control={control} setControl={setControl} selected={selected} competitive={initialView==="ranked"} guest={isGuest} locked={matchmakingLocked} queue={queue} busy={busy} onStart={quickMatch} onCancel={cancelQueue} rating={rating} currentRank={currentRank} isPlaced={isPlaced} placementGames={placementGames} onRanks={()=>document.querySelector(".mw-rank-ladder")?.scrollIntoView({behavior:"smooth",block:"center"})} activeTab={activeTab} onTabChange={setActiveTab} games={recentGames} gamesBusy={gamesBusy} players={filtered} playersBusy={playersBusy} onSelectPlayer={setSelectedPlayer}/>
  {initialView==="play"&&activeTab==="new"&&!isGuest&&<>
   <section className="mw-online-invite-card mw-online-quick-card" aria-label="Private room invitation"><button type="button" className="mw-quick-start" aria-expanded={showPrivateInvite} onClick={()=>setShowPrivateInvite(v=>!v)}>{showPrivateInvite?"Close private invite":"Invite a player"}</button>{showPrivateInvite&&<><div className="mw-online-section-heading"><div><small>PRIVATE INVITE</small><h2>Invite by room code</h2><p>Create a private room to share its code, or paste a code someone sent you.</p></div></div><div className="mw-online-search"><input aria-label="Room invitation code" value={roomCode} onChange={e=>setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,12))} onKeyDown={e=>{if(e.key==="Enter")joinPrivateRoom()}} placeholder="Paste room code here" autoComplete="off" maxLength={12}/><button onClick={joinPrivateRoom} disabled={busy||roomCode.trim().length<6}>Join room</button></div><button className="mw-quick-start" onClick={createPrivateRoom} disabled={busy}>Create private room and get a code</button></>}</section>
   <section id="mw-casual-player-search" className="mw-online-challenge-card mw-online-quick-card mw-casual-challenge-card"><div className="mw-online-section-heading"><div><small>DIRECT CHALLENGE</small><h2>Challenge a player</h2><p>Send an invitation to anyone in the ZeroHeroChess community.</p></div><Users size={20}/></div><div className="mw-online-search"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search players by username…"/></div><div className="mw-online-player-list">{filtered.map(p=><article key={p.user_id}><span className="mw-online-player-avatar">{(p.display_name||p.handle||"P").slice(0,1).toUpperCase()}</span><div><b>{p.display_name}</b><small>@{p.handle}</small></div><button onClick={()=>challenge(p.user_id)} disabled={busy}><Swords size={14}/> Challenge</button></article>)}{!filtered.length&&<div className="mw-online-empty">No players found. Try another name.</div>}</div></section>
   <section id="mw-casual-invites" className="mw-online-invites-grid"><div className="mw-online-invite-card"><div className="mw-online-section-heading"><div><small>INCOMING</small><h2>Challenges for you</h2></div><b>{incoming.length}</b></div>{incoming.map(i=><article key={i.id}><div><b>{people[i.sender_id]?.display_name||"Chess player"}</b><small>@{people[i.sender_id]?.handle||"player"} · {i.mode}</small></div><button className="accept" onClick={()=>respond(i,"accepted")} disabled={busy}><Check size={14}/> Accept</button><button className="decline" onClick={()=>respond(i,"declined")} disabled={busy}>Decline</button></article>)}{!incoming.length&&<div className="mw-online-empty">No incoming challenges right now.</div>}</div><div className="mw-online-invite-card"><div className="mw-online-section-heading"><div><small>OUTGOING</small><h2>Sent challenges</h2></div><b>{sent.length}</b></div>{sent.map(i=><article key={i.id}><div><b>{people[i.recipient_id]?.display_name||"Chess player"}</b><small>@{people[i.recipient_id]?.handle||"player"} · Waiting</small></div><span className="mw-online-pending">Pending</span></article>)}{!sent.length&&<div className="mw-online-empty">You haven't sent any challenges.</div>}</div></section>
  </>}
  {selectedPlayer&&!isGuest&&<div className="zh-player-modal-backdrop" onClick={()=>setSelectedPlayer(null)}><section className="zh-player-modal" onClick={e=>e.stopPropagation()}><button className="zh-player-modal-close" onClick={()=>setSelectedPlayer(null)}><X size={17}/></button><span className="mw-online-player-avatar">{(selectedPlayer.display_name||selectedPlayer.handle||"P").slice(0,1).toUpperCase()}</span><h2>{selectedPlayer.display_name||"Chess player"}</h2><p>@{selectedPlayer.handle||"player"}</p><div className="zh-player-modal-actions"><button className="primary" disabled={busy} onClick={()=>{challenge(selectedPlayer.user_id);setSelectedPlayer(null)}}><Swords size={15}/> Challenge player</button><button onClick={()=>setSelectedPlayer(null)}>Close</button></div></section></div>}
  {initialView==="play"&&isGuest&&<div className="mw-online-feedback">Guest mode is active. You can play Casual without registering; account-only social features are hidden.</div>}
  {initialView==="ranked"&&isGuest&&<div className="mw-online-feedback is-error">Ranked matchmaking requires a signed-in account. Guest sessions can play Casual only.</div>}
  <footer className="mw-online-play-footer"><Activity size={14}/> Live games use the ZeroHeroChess chessboard and game clock. Players can join the community Discord voice chat from the game.</footer>
 </main>;
};
export default OnlinePlay;
