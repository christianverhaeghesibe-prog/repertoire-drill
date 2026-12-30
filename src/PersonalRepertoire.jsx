import React from "react";
import "./personal-repertoire.css";
import {
  buildChessComPersonalRepertoire,
  buildPersonalOpeningRecommendations,
  normalizePersonalRepertoirePreferences,
  getSavedChessComPersonalRepertoireIds,
} from "./personal-repertoire.js";

export default function PersonalRepertoire({
  openings, repertoire, preferences, onPreferencesChange, onAdd,
  games = [], chessComUsername = "", chessComProfile = null,
}) {
  const prefs = normalizePersonalRepertoirePreferences(preferences);
  const savedIds = repertoire.map(item => String(item.id || "").replace(/^library-/, "").split("-variation-")[0].split("-practice-")[0]);
  const suggestions = buildPersonalOpeningRecommendations(openings, prefs, savedIds);
  const connectedName = chessComProfile?.username || chessComUsername;
  // Parsing imported PGNs is the expensive part. Keep it stable while repertoire changes.
  const chessCom = React.useMemo(() => buildChessComPersonalRepertoire(games, connectedName), [games, connectedName]);
  const savedChessComIds = React.useMemo(() => getSavedChessComPersonalRepertoireIds(repertoire), [repertoire]);
  const update = (key, value) => onPreferencesChange({ ...prefs, [key]: value });

  return <>
    <section className="zh-personal-repertoire zh-chesscom-repertoire card">
      <div className="zh-personal-repertoire-heading">
        <div>
          <span className="mw-repertoire-kicker">BUILT FROM YOUR REAL GAMES</span>
          <h2>My Chess.com repertoire</h2>
          <p>ZeroHero turns the openings and continuations in your already-imported Chess.com games into personal repertoire lines. White and Black are kept separate.</p>
        </div>
        <span className="zh-personal-repertoire-count">{chessCom.analysedGames} games analysed</span>
      </div>
      {!connectedName ? <p className="zh-personal-repertoire-empty">Connect your Chess.com account in your existing Profile settings. This builder uses that connection and does not create another one.</p> :
        !chessCom.analysedGames ? <p className="zh-personal-repertoire-empty">No imported Chess.com games with usable move records were found yet. Once your connected games are available in My games, they will appear here automatically.</p> :
        <>
          <div className="zh-chesscom-repertoire-summary">
            <span><b>{chessCom.openingCount}</b> opening and side combinations</span>
            <span><b>{chessCom.recommendations.length}</b> personal lines</span>
          </div>
          <div className="zh-personal-repertoire-results">
            {chessCom.recommendations.map((opening, index) => { const alreadyAdded = savedChessComIds.has(opening.id); return <article key={opening.id} className="zh-personal-repertoire-item">
              <div>
                <small>CHESS.COM DATA · {opening.eco} · {opening.side.toUpperCase()}</small>
                <b>{opening.name}</b>
                <p>{opening.description}</p>
                <span>{opening.gameCount} game{opening.gameCount === 1 ? "" : "s"} share this continuation · {opening.lineScore === null ? "Result unavailable" : opening.lineScore + "% score on this line"}</span>
              </div>
              <button type="button" className="primary" disabled={alreadyAdded} aria-label={alreadyAdded ? opening.name + " already added" : "Add " + opening.name} onClick={() => onAdd(opening)}>{alreadyAdded ? "✓ Added" : "＋ Add line"}</button>
            </article>; })}
            {!chessCom.recommendations.length && <p className="zh-personal-repertoire-empty">Your current repertoire already contains all the suggested Chess.com lines. Import more games to discover additional variations.</p>}
          </div>
        </>
      }
    </section>

    <section className="zh-personal-repertoire card">
      <div className="zh-personal-repertoire-heading">
        <div><span className="mw-repertoire-kicker">YOUR CHESS IDENTITY</span><h2>Explore new opening recommendations</h2>
        <p>These general suggestions use your chosen preferences, separately from the repertoire built from your own Chess.com games.</p></div>
        <span className="zh-personal-repertoire-count">{suggestions.length} suggestions</span>
      </div>
      <div className="zh-personal-repertoire-controls">
        <label>Playing style<select value={prefs.style} onChange={event => update("style", event.target.value)}>
          <option value="balanced">Balanced</option><option value="aggressive">Aggressive</option><option value="positional">Positional</option><option value="tactical">Tactical</option><option value="solid">Solid</option><option value="dynamic">Dynamic</option>
        </select></label>
        <label>Play as<select value={prefs.side} onChange={event => update("side", event.target.value)}>
          <option value="Both">Both sides</option><option value="White">White</option><option value="Black">Black</option>
        </select></label>
        <label>Position type<select value={prefs.complexity} onChange={event => update("complexity", event.target.value)}>
          <option value="balanced">Balanced mix</option><option value="simple">Simpler / solid</option><option value="sharp">Sharp / complex</option>
        </select></label>
      </div>
      <div className="zh-personal-repertoire-results">
        {suggestions.map((opening, index) => <article key={opening.id} className="zh-personal-repertoire-item">
          <div><small>RECOMMENDATION {index + 1} · {opening.eco} · {opening.side.toUpperCase()}</small><b>{opening.name}</b><p>{opening.description}</p><span>{opening.tag} · {opening.category}</span></div>
          <button type="button" className="primary" onClick={() => onAdd(opening)}>＋ Add</button>
        </article>)}
        {!suggestions.length && <p className="zh-personal-repertoire-empty">All matching recommendations are already in your repertoire. Change your preferences or add another opening from the library.</p>}
      </div>
    </section>
  </>;
}
