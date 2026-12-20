import React,{useMemo,useState} from "react";
import {ExternalLink,Radio,Trophy,Users,CalendarDays,MessageCircle,Play} from "lucide-react";
import "./WatchHub.css";

export default function WatchHub(){
 const parent=useMemo(()=>typeof window!=="undefined"?window.location.hostname:"localhost",[]);
 const [provider,setProvider]=useState("twitch");
 const streams={
  twitch:{name:"Twitch",src:"https://player.twitch.tv/?channel=xqc&parent="+encodeURIComponent(parent)+"&muted=true",url:"https://www.twitch.tv/xqc"},
  kick:{name:"Kick",src:"https://player.kick.com/xqc",url:"https://kick.com/xqc"}
 };
 const stream=streams[provider];
 return <div className="mw-watch-page">
  <header className="mw-watch-hero">
   <div className="mw-watch-eyebrow"><Radio size={14}/> ZEROHEROCHESS · WATCH</div>
   <h1>Watch together.</h1>
   <p>Catch featured chess creators, follow live matches and, as the community grows, watch tournaments together inside ZeroHeroChess.</p>
   <div className="mw-watch-hero-stats"><span><Radio size={14}/> Featured broadcasts</span><span><Users size={14}/> Community watch parties</span><span><Trophy size={14}/> Tournament coverage</span></div>
  </header>
  <section className="mw-watch-feature">
   <div className="mw-watch-section-heading"><div><span className="mw-watch-kicker">FEATURED CREATOR</span><h2>xQc broadcast</h2></div><a href={stream.url} target="_blank" rel="noreferrer">Open {stream.name} <ExternalLink size={14}/></a></div>
   <div className="mw-watch-provider-tabs" role="tablist" aria-label="Broadcast platform">
    <button type="button" role="tab" aria-selected={provider==="twitch"} className={provider==="twitch"?"active":""} onClick={()=>setProvider("twitch")}>Twitch</button>
    <button type="button" role="tab" aria-selected={provider==="kick"} className={provider==="kick"?"active":""} onClick={()=>setProvider("kick")}>Kick</button>
   </div>
   <div className="mw-watch-player"><iframe key={provider} src={stream.src} title={"xQc "+stream.name+" livestream"} allowFullScreen allow="autoplay; fullscreen" /></div>
   <div className="mw-watch-stream-footer"><p className="mw-watch-note">If the channel is offline or the player cannot be embedded, open the broadcast directly on {stream.name}.</p><a href={stream.url} target="_blank" rel="noreferrer">Open channel <ExternalLink size={13}/></a></div>
  </section>
  <section className="mw-watch-section-intro"><span className="mw-watch-kicker">THE WATCH EXPERIENCE</span><h2>More than a stream.</h2><p>We're building a place where the ZeroHeroChess community can follow the action together.</p></section>
  <section className="mw-watch-grid">
   <article className="mw-watch-card"><div className="mw-watch-card-icon"><Users/></div><span className="mw-watch-kicker">COMMUNITY</span><h3>Watch parties</h3><p>Shared viewing rooms with synchronized playback, live discussion and a room list for the community.</p><span className="mw-watch-status">Planned · Not available yet</span></article>
   <article className="mw-watch-card"><div className="mw-watch-card-icon"><Trophy/></div><span className="mw-watch-kicker">COMPETITION</span><h3>Tournament spectating</h3><p>Follow brackets, choose a live board and spectate ZeroHeroChess tournaments with game information alongside the board.</p><span className="mw-watch-status">Planned · Not available yet</span></article>
   <article className="mw-watch-card"><div className="mw-watch-card-icon"><CalendarDays/></div><span className="mw-watch-kicker">UP NEXT</span><h3>Live events</h3><p>A central schedule for community events, featured matches and upcoming broadcasts.</p><span className="mw-watch-status">Planned · Not available yet</span></article>
  </section>
  <div className="mw-watch-feedback"><MessageCircle size={17}/><span><b>Have an event to feature?</b><small>Community broadcasts and tournament showcases can become part of the Watch page as the platform grows.</small></span></div>
 </div>;
}
