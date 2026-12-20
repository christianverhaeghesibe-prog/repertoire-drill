import React,{useEffect,useMemo,useRef,useState} from "react";
import {ExternalLink,Radio,Trophy,Users,CalendarDays,MessageCircle,Send} from "lucide-react";
import {supabase} from "./lib/supabase.js";
import "./WatchHub.css";

const formatTime=value=>new Date(value).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"});

export default function WatchHub({user}){
 const parent=useMemo(()=>typeof window!=="undefined"?window.location.hostname:"localhost",[]);
 const [provider,setProvider]=useState("twitch");
 const [messages,setMessages]=useState([]);
 const [draft,setDraft]=useState("");
 const [chatLoading,setChatLoading]=useState(true);
 const [sending,setSending]=useState(false);
 const [chatError,setChatError]=useState("");
 const [lastSent,setLastSent]=useState(0);
 const [guest,setGuest]=useState(()=>{if(typeof window==="undefined")return{id:"",name:""};let id=window.localStorage.getItem("zh_watch_guest_id");if(!id){id=window.crypto?.randomUUID?.()||"xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,ch=>{const r=Math.random()*16|0;return(ch==="x"?r:(r&3|8)).toString(16)});window.localStorage.setItem("zh_watch_guest_id",id)}return{id,name:window.localStorage.getItem("zh_watch_guest_name")||""}});
 const chatEndRef=useRef(null);
 const streams={
  twitch:{name:"Twitch",src:"https://player.twitch.tv/?channel=xqc&parent="+encodeURIComponent(parent)+"&muted=true",url:"https://www.twitch.tv/xqc"},
  kick:{name:"Kick",src:"https://player.kick.com/xqc",url:"https://kick.com/xqc"}
 };
 const stream=streams[provider];

 useEffect(()=>{
  let active=true;
  const channel=supabase.channel("zerohero-watch-chat")
   .on("postgres_changes",{event:"INSERT",schema:"public",table:"watch_chat_messages"},payload=>{
    if(!active)return;
    setMessages(old=>old.some(item=>item.id===payload.new.id)?old:[...old,payload.new].slice(-100));
   }).subscribe();
  (async()=>{
   setChatLoading(true);setChatError("");
   const{data,error}=await supabase.from("watch_chat_messages").select("id,user_id,display_name,message,created_at").order("created_at",{ascending:false}).limit(60);
   if(!active)return;
   if(error)setChatError("Chat is not set up yet. Please try again later.");
   else setMessages((data||[]).reverse());
   setChatLoading(false);
  })();
  return()=>{active=false;supabase.removeChannel(channel)};
 },[]);

 useEffect(()=>{chatEndRef.current?.scrollIntoView({behavior:"smooth",block:"end"})},[messages.length]);

 const sendMessage=async event=>{
  event.preventDefault();
  const message=draft.trim();
  if(!message||sending)return;
  const displayName=user?.id?undefined:guest.name.trim();
  if(!user?.id&&(!displayName||displayName.length>24)){setChatError("Choose a display name (1–24 characters) before chatting.");return}
  if(Date.now()-lastSent<1800){setChatError("Please wait a moment before sending another message.");return}
  setSending(true);setChatError("");
  const{error}=await supabase.from("watch_chat_messages").insert({user_id:user?.id||null,guest_id:user?.id?null:guest.id,display_name:displayName||"Player",message});
  if(error)setChatError(error.message?.includes("watch_chat_messages")?"Chat is not configured yet. Please try again later.":"Your message could not be sent. Please try again.");
  else{setDraft("");setLastSent(Date.now())}
  setSending(false);
 };

 return <div className="mw-watch-page">
  <header className="mw-watch-hero">
   <div className="mw-watch-eyebrow"><Radio size={14}/> ZEROHEROCHESS · WATCH</div>
   <h1>Watch together.</h1>
   <p>Catch xQc's broadcast and talk live with the ZeroHeroChess community, all in one place.</p>
   <div className="mw-watch-hero-stats"><span><Radio size={14}/> xQc featured broadcast</span><span><Users size={14}/> Community live chat</span><span><Trophy size={14}/> Tournament coverage</span></div>
  </header>
  <section className="mw-watch-feature">
   <div className="mw-watch-section-heading"><div><span className="mw-watch-kicker">FEATURED CREATOR</span><h2>xQc broadcast</h2></div><a href={stream.url} target="_blank" rel="noreferrer">Open {stream.name} <ExternalLink size={14}/></a></div>
   <div className="mw-watch-provider-tabs" role="tablist" aria-label="Broadcast platform">
    <button type="button" role="tab" aria-selected={provider==="twitch"} className={provider==="twitch"?"active":""} onClick={()=>setProvider("twitch")}>Twitch</button>
    <button type="button" role="tab" aria-selected={provider==="kick"} className={provider==="kick"?"active":""} onClick={()=>setProvider("kick")}>Kick</button>
   </div>
   <div className="mw-watch-live-layout">
    <div className="mw-watch-player"><iframe key={provider} src={stream.src} title={"xQc "+stream.name+" livestream"} allowFullScreen allow="autoplay; fullscreen" /></div>
    <aside className="mw-watch-chat">
     <div className="mw-watch-chat-head"><div><MessageCircle size={16}/><b>Community chat</b></div><span><i/> LIVE CHAT</span></div>
      <div className="mw-watch-chat-messages" aria-live="polite">
       {chatLoading&&<p className="mw-watch-chat-empty">Loading chat…</p>}
       {!chatLoading&&!messages.length&&!chatError&&<p className="mw-watch-chat-empty">No messages yet. Start the conversation.</p>}
       {messages.map(item=><article className="mw-watch-chat-message" key={item.id}><div><b>{item.display_name||"Player"}</b><time>{formatTime(item.created_at)}</time></div><p>{item.message}</p></article>)}
       <div ref={chatEndRef}/>
      </div>
      {chatError&&<p className="mw-watch-chat-error" role="status">{chatError}</p>}
      <label className="mw-watch-guest-name" style={{display:user?.id?"none":"grid"}}>Display name<input value={guest.name} maxLength={24} onChange={event=>{const name=event.target.value.slice(0,24);setGuest(old=>({...old,name}));window.localStorage.setItem("zh_watch_guest_name",name)}} placeholder="Choose a chat name"/></label>
      <form className="mw-watch-chat-form" onSubmit={sendMessage}><input aria-label="Chat message" value={draft} onChange={event=>setDraft(event.target.value.slice(0,400))} placeholder="Say something…" maxLength={400}/><button type="submit" disabled={!draft.trim()||sending||(!user?.id&&!guest.name.trim())} aria-label="Send message"><Send size={16}/></button></form>
      <small className="mw-watch-chat-hint">Be respectful. Chat is public and messages are visible to everyone.</small>
    </aside>
   </div>
   <div className="mw-watch-stream-footer"><p className="mw-watch-note">If the channel is offline or the player cannot be embedded, open the broadcast directly on {stream.name}.</p><a href={stream.url} target="_blank" rel="noreferrer">Open channel <ExternalLink size={13}/></a></div>
  </section>
  <section className="mw-watch-section-intro"><span className="mw-watch-kicker">THE WATCH EXPERIENCE</span><h2>More is on the way.</h2><p>Follow the action and connect with the ZeroHeroChess community.</p></section>
  <section className="mw-watch-grid">
   <article className="mw-watch-card"><div className="mw-watch-card-icon"><Users/></div><span className="mw-watch-kicker">COMMUNITY</span><h3>Live community chat</h3><p>Talk with other ZeroHeroChess viewers while watching the featured broadcast.</p><span className="mw-watch-status mw-watch-status-live">Available · No account needed</span></article>
   <article className="mw-watch-card"><div className="mw-watch-card-icon"><Trophy/></div><span className="mw-watch-kicker">COMPETITION</span><h3>Tournament spectating</h3><p>Follow brackets, choose a live board and spectate ZeroHeroChess tournaments with game information alongside the board.</p><span className="mw-watch-status">Planned · Not available yet</span></article>
   <article className="mw-watch-card"><div className="mw-watch-card-icon"><CalendarDays/></div><span className="mw-watch-kicker">UP NEXT</span><h3>Live events</h3><p>A central schedule for community events, featured matches and upcoming broadcasts.</p><span className="mw-watch-status">Planned · Not available yet</span></article>
  </section>
  <div className="mw-watch-feedback"><MessageCircle size={17}/><span><b>Have an event to feature?</b><small>Community broadcasts and tournament showcases can become part of the Watch page as the platform grows.</small></span></div>
 </div>;
}
