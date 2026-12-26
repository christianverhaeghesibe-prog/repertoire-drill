import { Chess } from "chess.js";

export const OPENING_PARENT_IDS = Object.freeze({
  "sicilian-najdorf": "sicilian",
  "sicilian-dragon": "sicilian",
  "sicilian-accelerated": "sicilian",
  "sicilian-sveshnikov": "sicilian",
  "french-advance": "french",
  "french-winawer": "french",
  "caro-advance": "caro",
  "qga": "queens-gambit",
  "four-knights-english": "english",
});

export function getParentOpeningId(openingId) {
  const id = String(openingId || "").replace(/^library-/, "");
  return OPENING_PARENT_IDS[id] || id;
}

/** Validate a complete practice set against the exact variation move prefix. */
export function validateOpeningPracticeLines(lines, variationPgn, expectedCount = 50) {
  if (!Array.isArray(lines) || lines.length !== expectedCount) {
    return { valid: false, reason: `Expected exactly ${expectedCount} practice lines; received ${Array.isArray(lines) ? lines.length : 0}.` };
  }
  let prefix;
  try {
    const base = new Chess();
    base.loadPgn(String(variationPgn || ""));
    prefix = base.history({ verbose: true }).map(move => move.from + move.to + (move.promotion || ""));
    if (!prefix.length) throw new Error("The variation has no legal starting moves.");
  } catch {
    return { valid: false, reason: "The selected variation does not contain a valid PGN." };
  }
  const seenIds = new Set();
  const seenKeys = new Set();
  const seenSequences = new Set();
  const validated = [];
  for (const line of lines) {
    if (!line || !line.id || !line.lineKey || !line.moves) {
      return { valid: false, reason: "A practice line is missing its ID, unique key, or PGN." };
    }
    if (seenIds.has(String(line.id))) {
      return { valid: false, reason: "The practice set contains duplicate line IDs." };
    }
    if (seenKeys.has(String(line.lineKey))) {
      return { valid: false, reason: "The practice set contains duplicate line keys." };
    }
    try {
      const game = new Chess();
      game.loadPgn(String(line.moves));
      const history = game.history({ verbose: true });
      const uci = history.map(move => move.from + move.to + (move.promotion || ""));
      if (history.length !== prefix.length + 4 || !prefix.every((move, index) => uci[index] === move)) {
        return { valid: false, reason: "A practice line does not follow the selected variation for exactly four additional plies." };
      }
      const sequence = uci.join(" ");
      if (seenSequences.has(sequence)) {
        return { valid: false, reason: "The practice set contains duplicate move sequences." };
      }
      seenIds.add(String(line.id));
      seenKeys.add(String(line.lineKey));
      seenSequences.add(sequence);
      validated.push(line);
    } catch {
      return { valid: false, reason: "A practice line contains an illegal or unreadable chess move." };
    }
  }
  return { valid: true, reason: "", lines: validated };
}
