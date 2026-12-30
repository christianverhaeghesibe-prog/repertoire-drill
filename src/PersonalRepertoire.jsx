import React from "react";
import "./personal-repertoire.css";
import { buildPersonalOpeningRecommendations, normalizePersonalRepertoirePreferences } from "./personal-repertoire.js";

export default function PersonalRepertoire({ openings, repertoire, preferences, onPreferencesChange, onAdd }) {
  const prefs = normalizePersonalRepertoirePreferences(preferences);
  const savedIds = repertoire.map(item => String(item.id || "").replace(/^library-/, "").split("-variation-")[0].split("-practice-")[0]);
  const suggestions = buildPersonalOpeningRecommendations(openings, prefs, savedIds);
  const update = (key, value) => onPreferencesChange({ ...prefs, [key]: value });
  return <section className="zh-personal-repertoire card">
    <div className="zh-personal-repertoire-heading">
      <div><span className="mw-repertoire-kicker">YOUR CHESS IDENTITY</span><h2>Build my personal repertoire</h2>
      <p>Choose the kind of positions you enjoy. ZeroHero will suggest openings for your preferred side and playing style. You stay in control of every addition.</p></div>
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
  </section>;
}
