import React,{useMemo} from "react";
import {ExternalLink,Radio,Trophy,Users,CalendarDays} from "lucide-react";
import "./WatchHub.css";

export default function WatchHub(){
 const parent=useMemo(()=>typeof window!=="undefined"?window.location.hostname:"localhost",[]);
 const streamUrl="https://player.twitch.tv/?channel=xqc&parent="+encodeURIComponent(parent)+"&muted=true";
 return <div className="mw-watch-page">
  <header className="mw-watch-hero">
   <div className="mw-watch-eyebrow"><Radio size={14}/> ZEROHEROCHESS LIVE</div>
   <h1>Watch together.</h1>
   <p>Catch live chess content today, then follow the biggest ZeroHeroChess matches and tournaments as the community grows.</p>
  </header>
  <section className="mw-watch-feature">
   <div className="mw-watch-section-heading"><div><span className="mw-watch-kicker">FEATURED STREAM</span><h2>xQc live</h2></div><a href="https://www.twitch.tv/xqc" target="_blank" rel="noreferrer">Open on Twitch <ExternalLink size={14}/></a></div>
   <div className="mw-watch-player"><iframe src={streamUrl} title="xQc Twitch livestream" allowFullScreen allow="autoplay; fullscreen" /></div>
   <p className="mw-watch-note">If the stream is offline or cannot be embedded, you can still open the channel directly on Twitch.</p>
  </section>
  <section className="mw-watch-grid">
   <article className="mw-watch-card"><div className="mw-watch-card-icon"><Users/></div><span className="mw-watch-kicker">COMMUNITY</span><h3>Watch parties</h3><p>Join a shared room, watch the same game and discuss key moments with other players.</p><span className="mw-watch-status">Planned feature</span></article>
   <article className="mw-watch-card"><div className="mw-watch-card-icon"><Trophy/></div><span className="mw-watch-kicker">COMPETITION</span><h3>Tournament spectating</h3><p>Follow live brackets, select a board and spectate ZeroHeroChess tournaments in real time.</p><span className="mw-watch-status">Planned feature</span></article>
   <article className="mw-watch-card"><div className="mw-watch-card-icon"><CalendarDays/></div><span className="mw-watch-kicker">UP NEXT</span><h3>Live events</h3><p>A home for upcoming community events, featured matches and broadcast schedules.</p><span className="mw-watch-status">Coming later</span></article>
  </section>
 </div>;
}
