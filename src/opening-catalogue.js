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

/**
 * Expand a variation into distinct four-ply Lichess continuations.
 * getStats is injected so the branching logic can be tested without network access.
 */
export async function collectOpeningLineLeaves(variationPgn, getStats, delay = () => Promise.resolve()) {
  const base = new Chess();
  base.loadPgn(String(variationPgn || ""));
  if (!base.history().length) throw new Error("The selected variation has no legal starting moves.");
  const nodes = [{ fen: base.fen(), path: [], firstStats: null }];
  const leaves = [];
  const moveCount = move => (Number(move?.white) || 0) + (Number(move?.draws) || 0) + (Number(move?.black) || 0);

  for (let depth = 0; depth < 4 && nodes.length; depth++) {
    const next = [];
    for (const node of nodes) {
      const data = await getStats(node.fen);
      const mover = new Chess(node.fen).turn();
      const candidates = (data.moves || [])
        .filter(move => move?.uci && moveCount(move) > 0)
        .map(move => {
          const total = moveCount(move);
          const white = Number(move.white) || 0;
          const black = Number(move.black) || 0;
          const draws = Number(move.draws) || 0;
          const moverWinRate = total ? ((mover === "w" ? white : black) + draws * 0.5) / total : 0.5;
          const performance = Number(move.performance) || Number(move.averageOpponentRating) || 1800;
          const performanceFit = Math.max(-1, Math.min(1, (performance - 1800) / 400));
          return {
            ...move,
            total,
            moverWinRate,
            performance,
            practicalScore: Math.log1p(total) * 2.5 + performanceFit * 0.7 + (moverWinRate - 0.5) * 1.2,
          };
        })
        .sort((a, b) => b.practicalScore - a.practicalScore || b.total - a.total)
        .slice(0, 3);

      for (const candidate of candidates) {
        const position = new Chess(node.fen);
        const played = position.move({
          from: candidate.uci.slice(0, 2),
          to: candidate.uci.slice(2, 4),
          promotion: candidate.uci[4] || "q",
        });
        if (!played) continue;
        const step = {
          uci: played.from + played.to + (played.promotion || ""),
          san: played.san,
          stats: candidate,
        };
        const path = [...node.path, step];
        if (depth === 3) leaves.push({ path, firstStats: node.firstStats || candidate, source: data.source || "lichess" });
        else next.push({ fen: position.fen(), path, firstStats: node.firstStats || candidate });
      }
      await delay();
    }
    nodes.splice(0, nodes.length, ...next);
  }
  return leaves;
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
