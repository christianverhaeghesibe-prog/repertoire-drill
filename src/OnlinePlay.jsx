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
const OnlinePlay=({user,onBack,lichessUsername,chessComUsername,gameInterface={},initialView="play"})=>{
 const uid=user?.id;
 const [control,setControl]=useState("5+0"),[rankings,setRankings]=useState([]),[rankHistory,setRankHistory]=useState([]),[leaders,setLeaders]=useState([]),[queue,setQueue]=useState("idle"),[search,setSearch]=useState(""),[profiles,setProfiles]=useState([]),[incoming,setIncoming]=useState([]),[sent,setSent]=useState([]),[selectedRoomId,setSelectedRoomId]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const selected=CONTROLS.find(x=>x.id===control)||CONTROLS[3];
 const ratingRow=rankings.find(x=>x.time_control===selected.id);
 const rating=Number(ratingRow?.rating??200);
 const currentRank=rankForRating(rating);
 const placementGames=Number(ratingRow?.games||0);
 const isPlaced=placementGames>=5;
 const loadCompetitive=useCallback(async()=>{if(!uid)return;const [r,h,l]=await Promise.all([supabase.from("online_ratings").select("user_id,time_control,rating,games,wins,draws,losses").eq("user_id",uid),supabase.from("online_rating_history").select("id,game_id,time_control,old_rating,new_rating,rating_change,score,created_at").eq("user_id",uid).order("created_at",{ascending:false}).limit(20),supabase.from("online_ratings").select("user_id,time_control,rating,games").eq("time_control",selected.id).order("rating",{ascending:false}).limit(10)]);if(!r.error)setRankings(r.data||[]);if(!h.error)setRankHistory(h.data||[]);if(!l.error)setLeaders(l.data||[])},[uid,selected.id]);
 useEffect(()=>{loadCompetitive()},[loadCompetitive]);
 const refresh=useCallback(async()=>{
  if(!uid)return;
  const [p,i,s]=await Promise.all([
   supabase.from("social_profiles").select("user_id,handle,display_name").neq("user_id",uid).order("handle").limit(500),
   supabase.from("social_challenge_invites").select("id,sender_id,recipient_id,room_id,mode,created_at,status").eq("recipient_id",uid).eq("status","pending").order("created_at",{ascending:false}).limit(30),
   supabase.from("social_challenge_invites").select("id,sender_id,recipient_id,room_id,mode,created_at,status").eq("sender_id",uid).eq("status","pending").order("created_at",{ascending:false}).limit(30)
  ]);
  if(p.error||i.error||s.error){setError((p.error||i.error||s.error).message);return}
  setProfiles(p.data||[]);setIncoming(i.data||[]);setSent(s.data||[]);
 },[uid]);
 useEffect(()=>{refresh()},[refresh]);
 useEffect(()=>{
  if(queue!=="waiting")return;
  const poll=async()=>{const {data,error}=await supabase.rpc("online_matchmaking_status");if(error){setError(error.message);setQueue("idle");return}if(data?.status==="matched"&&data.room_id){setQueue("idle");setSelectedRoomId(data.room_id);setNotice("Opponent found — game ready!")}else if(data?.status==="idle"){setQueue("idle");setNotice("Your search expired. Start a new search to keep looking.")}};
  const timer=setInterval(poll,2500);poll();return()=>clearInterval(timer);
 },[queue]);
 useEffect(()=>{if(queue!=="waiting")return;return()=>{supabase.rpc("online_leave_matchmaking")}},[queue]);
 useEffect(()=>{if(!uid)return;const channel=supabase.channel("mw-online-play-"+uid).on("postgres_changes",{event:"*",schema:"public",table:"social_challenge_invites"},refresh).subscribe();return()=>{supabase.removeChannel(channel)}},[uid,refresh]);
 const people=useMemo(()=>Object.fromEntries(profiles.map(p=>[p.user_id,p])),[profiles]);
 const filtered=profiles.filter(p=>(p.handle+" "+p.display_name).toLowerCase().includes(search.trim().toLowerCase()));
 const quickMatch=async()=>{
  setBusy(true);setError("");setNotice("");
  try{const {data,error}=await supabase.rpc("online_quick_match",{p_mode:selected.mode,p_initial_ms:selected.initial,p_increment_ms:selected.increment,p_rating:rating});if(error)throw error;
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
 if(selectedRoomId)return <OnlineGame roomId={selectedRoomId} user={user} gameInterface={gameInterface} onBack={()=>{setSelectedRoomId(null);refresh();loadCompetitive()}}/>;
 return <main className="mw-online-play-page">
  <header className="mw-online-play-header"><button className="mw-online-back-link" onClick={onBack}><ArrowLeft size={16}/> Workplace</button><div className="mw-online-play-title"><span className="mw-online-play-icon">{initialView==="ranked"?<Trophy size={23}/>:<Swords size={23}/>}</span><div><small>ZEROHEROCHESS · {initialView==="ranked"?"COMPETITIVE RANKS":"LIVE MATCHMAKING"}</small><h1>{initialView==="ranked"?"Competitive":"Casual"}</h1><p>{initialView==="ranked"?"Climb the ladder, complete placements and track your rank in every time control.":"Play friendly games and challenge people directly."}</p></div></div></header>
  {(error||notice)&&<div className={"mw-online-feedback "+(error?"is-error":"")}>{error||notice}<button onClick={()=>{setError("");setNotice("")}}><X size={14}/></button></div>}
  {initialView==="ranked"&&<section className="mw-rank-overview">
   <div className="mw-rank-overview-head"><div><small>ZEROHERO RANKED · {selected.id}</small><h2>Your competitive rank</h2><p>Every time control has its own rating, rank and progression.</p></div><div className="mw-rank-current"><span className={"mw-rank-emblem mw-rank-icon-"+currentRank.name.toLowerCase()} aria-label={currentRank.name+" rank emblem"}>{({Iron:"⚒",Bronze:"⬟",Silver:"⚔",Gold:"♛",Platinum:"✧",Diamond:"◇",Ascendant:"⬢",Immortal:"♜",Immortality:"✦"})[currentRank.name]}</span><b>{isPlaced?currentRank.name:"Placement"}</b><strong>{rating}</strong><small>{isPlaced?(rating>=3000?"IMMORTALITY ACHIEVED":Math.max(0,currentRank.max-rating+1)+" points to "+(RANKS[RANKS.indexOf(currentRank)+1]?.name||"next milestone")):""+placementGames+"/5 placement games completed"}</small></div></div>
   <div className="mw-rank-placement-note"><div className="mw-rank-placement-copy"><b>{isPlaced?"RANK STATUS · ACTIVE":"RANK STATUS · PLACEMENT"}</b><span>{isPlaced?"Your "+selected.id+" rank is active. Keep winning to climb.":"Complete five competitive games to reveal your "+selected.id+" rank."}</span></div><div className="mw-rank-placement-track"><i style={{width:(Math.min(5,placementGames)/5*100)+"%"}}/></div><b>{Math.min(5,placementGames)} <span>/ 5 PLACEMENT MATCHES</span></b></div><div className="mw-rank-stat-strip"><div><small>PEAK RATING</small><strong>{Math.max(rating,...rankHistory.filter(x=>x.time_control===selected.id).map(x=>Number(x.new_rating)||0))}</strong></div><div><small>MATCHES PLAYED</small><strong>{placementGames}</strong></div><div><small>WINS</small><strong>{Number(ratingRow?.wins||0)}</strong></div><div><small>WIN RATE</small><strong>{placementGames?Math.round(Number(ratingRow?.wins||0)/placementGames*100)+"%":"—"}</strong></div></div><div className="mw-rank-ladder">{RANKS.map(r=><div key={r.name} className={"mw-rank-tier "+(isPlaced&&r.name===currentRank.name?"active":isPlaced&&rating>r.max?"passed":"")}><span className={"mw-rank-tier-icon mw-rank-icon-"+r.name.toLowerCase()} aria-hidden="true">{({Iron:"⚒",Bronze:"⬟",Silver:"⚔",Gold:"♛",Platinum:"✧",Diamond:"◇",Ascendant:"⬢",Immortal:"♜",Immortality:"✦"})[r.name]}</span><b>{r.name}</b><small>{r.min}–{r.max===5000?"3000+":r.max}</small></div>)}</div>
   <div className="mw-rank-lower"><div><h3>{selected.id} · Recent rating changes</h3>{rankHistory.filter(x=>x.time_control===selected.id).slice(0,4).map(x=><div className="mw-rank-history-row" key={x.id}><span>{new Date(x.created_at).toLocaleDateString()}</span><b>{x.old_rating} → {x.new_rating}</b><strong className={x.rating_change>=0?"positive":"negative"}>{x.rating_change>=0?"+":""}{x.rating_change}</strong></div>)||<p className="mw-online-empty">Your rating history will appear after your first ranked game.</p>}{!rankHistory.some(x=>x.time_control===selected.id)&&<p className="mw-online-empty">Your rating history will appear after your first ranked game.</p>}</div><div><h3>{selected.id} · Leaderboard</h3>{leaders.map((x,i)=><div className="mw-rank-leader-row" key={x.user_id}><span>#{i+1}</span><b>{profiles.find(p=>p.user_id===x.user_id)?.display_name||profiles.find(p=>p.user_id===x.user_id)?.handle||"Player"}</b><strong>{x.rating}</strong></div>)}{!leaders.length&&<p className="mw-online-empty">No ranked players yet in this time control.</p>}</div></div>
  </section>}
  {initialView==="ranked"&&<><section className="mw-online-quick-card">
   <div className="mw-online-card-top"><div><small>QUICK PAIRING</small><h2>Find an opponent</h2><p>We’ll find the same time control first, then gradually widen the rating range while you wait.</p></div><span className="mw-online-live-pill"><i/> LIVE QUEUE</span></div>
   <div className="mw-quick-pairing-layout"><div className="mw-online-setting"><label>CHOOSE TIME CONTROL</label><div className="mw-online-control-grid">{CONTROLS.map(c=><button key={c.id} className={control===c.id?"selected":""} onClick={()=>{setControl(c.id);setQueue("idle")}} disabled={queue==="waiting"}><b>{c.label}</b><small>{c.group}</small></button>)}</div></div><aside className="mw-quick-pairing-summary"><small>YOUR MATCH SETTINGS</small><strong>{selected.group} · {selected.id}</strong><span>{selected.initial/60000} min{selected.increment?` + ${selected.increment/1000}s`: ""} increment</span><div className="mw-quick-rating"><b>{rating}</b><span>{isPlaced?currentRank.name:"Placement · "+placementGames+"/5"}</span></div><p>Your competitive rating is used to find a fair opponent.</p></aside></div>
   {queue==="waiting"?<div className="mw-online-queue-status"><span className="mw-online-spinner"><Loader2 size={18}/></span><div><b>Looking for an opponent…</b><small>{selected.group} · {selected.id} · rating {rating} · {currentRank.name}</small></div><button onClick={cancelQueue} disabled={busy}>Cancel search</button></div>:<button className="mw-online-find-button" onClick={quickMatch} disabled={busy||!rating||rating<200||rating>5000}><Zap size={18}/>{busy?"Starting search…":"Find a match"}<ArrowRight size={17}/></button>}
   <div className="mw-online-queue-foot"><Clock size={14}/> Matchmaking may take longer when fewer players are online.</div>
  </section>
  </>}
  {initialView==="play"&&<>
   <section className="mw-rank-overview mw-casual-overview">
    <div className="mw-rank-overview-head"><div><small>ZEROHEROCHESS · FRIENDLY MATCHES</small><h2>Play your way.</h2><p>Enjoy relaxed games, invite friends and meet other players. Casual games are separate from your competitive rank.</p></div><div className="mw-casual-feature-card"><span><Users size={30}/></span><b>YOUR CASUAL ARENA</b><strong>Play without pressure.</strong><small>Choose a time control, invite someone and enjoy the game.</small></div></div>
    <div className="mw-rank-stat-strip mw-casual-stat-strip"><div><small>COMMUNITY PLAYERS</small><strong>{profiles.length}</strong></div><div><small>INCOMING INVITES</small><strong>{incoming.length}</strong></div><div><small>SENT INVITES</small><strong>{sent.length}</strong></div><div><small>GAME MODE</small><strong>CASUAL</strong></div></div>
   </section>
   <section className="mw-online-quick-card mw-casual-settings-card">
    <div className="mw-online-card-top"><div><small>QUICK PLAY · CASUAL</small><h2>Set up a friendly game</h2><p>Choose your clock, then challenge a friend or another community player.</p></div><span className="mw-online-live-pill"><i/> UNRATED PLAY</span></div>
    <div className="mw-quick-pairing-layout"><div className="mw-online-setting"><label>CHOOSE TIME CONTROL</label><div className="mw-online-control-grid">{CONTROLS.map(c=><button key={c.id} className={control===c.id?"selected":""} onClick={()=>setControl(c.id)}><b>{c.label}</b><small>{c.group}</small></button>)}</div></div><aside className="mw-quick-pairing-summary casual"><small>YOUR GAME</small><strong>{selected.group} · {selected.id}</strong><span>{selected.initial/60000} min{selected.increment?` + ${selected.increment/1000}s`: ""} increment</span><p>Casual games do not change your competitive rank.</p><button className="mw-quick-casual-cta" onClick={()=>document.getElementById("mw-casual-player-search")?.scrollIntoView({behavior:"smooth",block:"center"})}><Users size={16}/> Choose a player <ArrowRight size={16}/></button></aside></div>
    <div className="mw-quick-casual-links"><button onClick={()=>document.getElementById("mw-casual-player-search")?.scrollIntoView({behavior:"smooth",block:"center"})}><Swords size={15}/> Custom challenge</button><button onClick={()=>document.getElementById("mw-casual-invites")?.scrollIntoView({behavior:"smooth",block:"center"})}><Users size={15}/> Play a friend</button></div>
   </section>
   <section id="mw-casual-player-search" className="mw-online-challenge-card mw-online-quick-card mw-casual-challenge-card"><div className="mw-online-section-heading"><div><small>DIRECT CHALLENGE</small><h2>Challenge a player</h2><p>Send an invitation to anyone in the ZeroHeroChess community.</p></div><Users size={20}/></div><div className="mw-online-search"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search players by username…"/></div><div className="mw-online-player-list">{filtered.map(p=><article key={p.user_id}><span className="mw-online-player-avatar">{(p.display_name||p.handle||"P").slice(0,1).toUpperCase()}</span><div><b>{p.display_name}</b><small>@{p.handle}</small></div><button onClick={()=>challenge(p.user_id)} disabled={busy}><Swords size={14}/> Challenge</button></article>)}{!filtered.length&&<div className="mw-online-empty">No players found. Try another name.</div>}</div></section>
   <section id="mw-casual-invites" className="mw-online-invites-grid"><div className="mw-online-invite-card"><div className="mw-online-section-heading"><div><small>INCOMING</small><h2>Challenges for you</h2></div><b>{incoming.length}</b></div>{incoming.map(i=><article key={i.id}><div><b>{people[i.sender_id]?.display_name||"Chess player"}</b><small>@{people[i.sender_id]?.handle||"player"} · {i.mode}</small></div><button className="accept" onClick={()=>respond(i,"accepted")} disabled={busy}><Check size={14}/> Accept</button><button className="decline" onClick={()=>respond(i,"declined")} disabled={busy}>Decline</button></article>)}{!incoming.length&&<div className="mw-online-empty">No incoming challenges right now.</div>}</div><div className="mw-online-invite-card"><div className="mw-online-section-heading"><div><small>OUTGOING</small><h2>Sent challenges</h2></div><b>{sent.length}</b></div>{sent.map(i=><article key={i.id}><div><b>{people[i.recipient_id]?.display_name||"Chess player"}</b><small>@{people[i.recipient_id]?.handle||"player"} · Waiting</small></div><span className="mw-online-pending">Pending</span></article>)}{!sent.length&&<div className="mw-online-empty">You haven't sent any challenges.</div>}</div></section>
  </>}  <footer className="mw-online-play-footer"><Activity size={14}/> Live games use the ZeroHeroChess chessboard and game clock. Players can join the community Discord voice chat from the game.</footer>
 </main>;
};
export default OnlinePlay;
