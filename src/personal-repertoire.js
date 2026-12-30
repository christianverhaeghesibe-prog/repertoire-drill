const STYLE_TAGS = {
  aggressive: ["aggressive", "attacking", "sharp", "tricky", "counterattack"],
  positional: ["positional", "strategic", "solid", "classical", "system"],
  tactical: ["attacking", "sharp", "tricky", "dynamic", "counterattack"],
  solid: ["solid", "classical", "strategic", "system", "flexible"],
  dynamic: ["dynamic", "flexible", "counterattack", "hypermodern", "active"],
};
const COMPLEXITY_TAGS = {
  simple: ["solid", "classical", "system", "flexible"],
  balanced: [],
  sharp: ["sharp", "aggressive", "attacking", "tricky", "complex", "dynamic"],
};

export function normalizePersonalRepertoirePreferences(value = {}) {
  const style = ["aggressive", "positional", "tactical", "solid", "dynamic"].includes(value.style) ? value.style : "balanced";
  const side = ["White", "Black", "Both"].includes(value.side) ? value.side : "Both";
  const complexity = ["simple", "balanced", "sharp"].includes(value.complexity) ? value.complexity : "balanced";
  return { style, side, complexity };
}

export function buildPersonalOpeningRecommendations(openings = [], preferences = {}, savedIds = []) {
  const prefs = normalizePersonalRepertoirePreferences(preferences);
  const saved = new Set((savedIds || []).map(String));
  return openings
    .filter(opening => opening && opening.id && !saved.has(String(opening.id)) &&
      (prefs.side === "Both" || opening.side === prefs.side))
    .map(opening => {
      const tags = [opening.tag, opening.category, opening.description].join(" ").toLowerCase();
      const styleTags = STYLE_TAGS[prefs.style] || [];
      const complexityTags = COMPLEXITY_TAGS[prefs.complexity] || [];
      const styleScore = prefs.style === "balanced" ? 0 : styleTags.reduce((score, tag) => score + (tags.includes(tag) ? 2 : 0), 0);
      const complexityScore = prefs.complexity === "balanced" ? 0 : complexityTags.reduce((score, tag) => score + (tags.includes(tag) ? 1 : 0), 0);
      return { ...opening, recommendationScore: styleScore + complexityScore + (opening.side === prefs.side ? 4 : 0) };
    })
    .sort((a, b) => b.recommendationScore - a.recommendationScore || a.name.localeCompare(b.name))
    .slice(0, 6);
}
