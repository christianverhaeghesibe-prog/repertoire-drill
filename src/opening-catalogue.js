import { Chess } from "chess.js";

export const OPENING_PARENT_IDS = Object.freeze({
  "sicilian-najdorf": "sicilian",
  "sicilian-dragon": "sicilian",
  "sicilian-accelerated": "sicilian",
  "sicilian-sveshnikov": "sicilian",
  "sicilian-alapin": "sicilian",
  "french-advance": "french",
  "french-winawer": "french",
  "caro-advance": "caro",
  "qga": "queens-gambit",
  "four-knights-english": "english",
});

/** Resolve a saved repertoire line to its exact library opening, not its parent family. */
export function resolveOpeningLibraryId(openingId, openingIds = []) {
  const id = String(openingId || "").replace(/^library-/, "");
  return [...openingIds].sort((a, b) => String(b).length - String(a).length)
    .find(candidate => id === candidate || id.startsWith(candidate + "-")) || null;
}

/** Compare PGNs by their legal move sequence, not their formatting or headers. */
export function sameOpeningMoveSequence(firstPgn, secondPgn) {
  try {
    const first = new Chess();
    const second = new Chess();
    first.loadPgn(String(firstPgn || ""));
    second.loadPgn(String(secondPgn || ""));
    const uci = game => game.history({ verbose: true })
      .map(move => move.from + move.to + (move.promotion || ""));
    const firstMoves = uci(first);
    const secondMoves = uci(second);
    return firstMoves.length > 0 && firstMoves.length === secondMoves.length &&
      firstMoves.every((move, index) => move === secondMoves[index]);
  } catch {
    return false;
  }
}

export function getParentOpeningId(openingId) {
  const id = String(openingId || "").replace(/^library-/, "");
  return OPENING_PARENT_IDS[id] || id;
}

/** Convert Explorer UCI (including king-to-rook castling) into a legal chess.js move. */
export function playExplorerMove(position, uci) {
  if (!position || typeof uci !== "string" || !/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(uci)) return null;
  const from = uci.slice(0, 2).toLowerCase();
  let to = uci.slice(2, 4).toLowerCase();
  const piece = position.get(from);
  // Lichess Explorer may encode castling as e1h1/e1a1 (or e8h8/e8a8).
  if (piece?.type === "k" && from[0] === "e" && from[1] === to[1]) {
    if (to[0] === "h") to = "g" + to[1];
    else if (to[0] === "a") to = "c" + to[1];
  }
  const move = { from, to };
  if (uci.length === 5) move.promotion = uci[4].toLowerCase();
  try {
    return position.move(move);
  } catch {
    return null;
  }
}

/** Rank human-game moves by sample size and the result for the side choosing the move. */
export function scoreExplorerMove(move, mover = "w") {
  const white = Number(move?.white) || 0;
  const draws = Number(move?.draws) || 0;
  const black = Number(move?.black) || 0;
  const total = white + draws + black;
  if (!total) return { total: 0, moverWinRate: 0.5, practicalScore: Number.NEGATIVE_INFINITY };
  const wins = mover === "b" ? black : white;
  const moverWinRate = (wins + draws * 0.5) / total;
  const performance = Number(move?.averageRating) || Number(move?.performance) || Number(move?.averageOpponentRating) || 1800;
  const performanceFit = Math.max(-1, Math.min(1, (performance - 1800) / 400));
  const confidence = Math.min(1, Math.log1p(total) / Math.log1p(500));
  const practicalScore = Math.log1p(total) * 2.2 + (moverWinRate - 0.5) * 2.4 * confidence + performanceFit * 0.35;
  return { total, moverWinRate, performance, practicalScore };
}

/** Score a frequent opponent reply more highly when it performs poorly for the side choosing it. */
export function scoreOpponentReplyMove(move, mover = "w") {
  const base = scoreExplorerMove(move, mover);
  if (!base.total) return { ...base, opponentMistakeScore: Number.NEGATIVE_INFINITY };
  const confidence = Math.min(1, Math.log1p(base.total) / Math.log1p(500));
  const opponentMistakeScore = Math.log1p(base.total) * 2.2 +
    (0.5 - base.moverWinRate) * 2.4 * confidence;
  return { ...base, opponentMistakeScore };
}

/** Stable position key: board, side to move, castling rights and en-passant square. */
export function openingPreferenceKey(openingId, fen) {
  const position = String(fen || "").trim().split(/\\s+/).slice(0, 4).join(" ");
  return String(openingId || "") + "::" + position;
}

/** Replace the first matching position's remaining line with its saved legal preference. */
export function applyOpeningMovePreferences(baseMoves, startFen, openingId, preferences = {}) {
  const moves = Array.isArray(baseMoves) ? [...baseMoves] : [];
  const position = new Chess(startFen);
  for (let index = 0; index < moves.length; index += 1) {
    const preference = preferences[openingPreferenceKey(openingId, position.fen())];
    if (Array.isArray(preference?.moves) && preference.moves.length) {
      const candidate = new Chess(position.fen());
      const replacement = [];
      let valid = true;
      for (const step of preference.moves) {
        const played = playExplorerMove(candidate, step?.uci);
        if (!played) { valid = false; break; }
        replacement.push({ uci: played.from + played.to + (played.promotion || ""), san: played.san });
      }
      if (valid && replacement.length) return [...moves.slice(0, index), ...replacement];
    }
    const step = moves[index];
    if (!playExplorerMove(position, step?.uci)) break;
  }
  return moves;
}

/** Build a legal human-game continuation beginning with the player's chosen move. */
export async function buildPreferredContinuation(fen, firstUci, getStats, maxPlies = 4) {
  const position = new Chess(fen);
  const first = playExplorerMove(position, firstUci);
  if (!first) throw new Error("That preferred move is not legal in this position.");
  const continuation = [{ uci: first.from + first.to + (first.promotion || ""), san: first.san }];
  const limit = Math.max(1, Math.min(8, Number(maxPlies) || 4));
  while (continuation.length < limit && !position.isGameOver()) {
    let data = null;
    try { data = await getStats(position.fen()); } catch { break; }
    const mover = position.turn();
    const candidates = (data?.moves || [])
      .filter(move => move?.uci && ((Number(move.white) || 0) + (Number(move.draws) || 0) + (Number(move.black) || 0)) > 0)
      .map(move => ({ move, score: scoreExplorerMove(move, mover) }))
      .sort((a, b) => b.score.practicalScore - a.score.practicalScore || b.score.total - a.score.total);
    let played = null;
    for (const candidate of candidates) {
      played = playExplorerMove(position, candidate.move.uci);
      if (played) break;
    }
    if (!played) break;
    continuation.push({ uci: played.from + played.to + (played.promotion || ""), san: played.san });
  }
  return continuation;
}

/**
 * Collect distinct four-ply continuations. Stats are injected so this can be tested
 * offline; every candidate is replayed through chess.js before it is accepted.
 * Optional opponentMistakeTurns ranks those plies by frequency plus poor results
 * for the player making the reply, surfacing practical mistakes to punish.
 */
export async function collectOpeningLineLeaves(variationPgn, getStats, delay = () => Promise.resolve(), options = {}) {
  const base = new Chess();
  base.loadPgn(String(variationPgn || ""));
  if (!base.history().length) throw new Error("The selected variation has no legal starting moves.");
  const leaves = [];
  const branchLimit = Math.max(2, Math.min(8, Number(options.branchLimit) || 4));
  const branchPlan = Array.isArray(options.branchPlan)
    ? options.branchPlan.map(value => Math.max(2, Math.min(8, Number(value) || branchLimit)))
    : [];
  const maxLeaves = Math.max(50, Math.min(500, Number(options.maxLeaves) || 100));
  const moveCount = move => (Number(move?.white) || 0) + (Number(move?.draws) || 0) + (Number(move?.black) || 0);

  async function walk(fen, path, depth, firstStats) {
    if (leaves.length >= maxLeaves) return;
    if (depth === 4) {
      if (path.length === 4) leaves.push({ path, firstStats, source: "lichess-aggregate" });
      return;
    }
    const data = await getStats(fen);
    const mover = new Chess(fen).turn();
    const rankedCandidates = (data.moves || [])
      .filter(move => move?.uci && moveCount(move) > 0)
      .map(move => {
        const favorOpponentMistakes = Array.isArray(options.opponentMistakeTurns) &&
          options.opponentMistakeTurns.includes(depth);
        const scored = favorOpponentMistakes
          ? scoreOpponentReplyMove(move, mover)
          : scoreExplorerMove(move, mover);
        return { ...move, ...scored, selectionScore: favorOpponentMistakes
          ? scored.opponentMistakeScore : scored.practicalScore };
      })
      .sort((a, b) => b.selectionScore - a.selectionScore || b.total - a.total);
    const branchCount = branchPlan[depth] || branchLimit;
    let candidates = rankedCandidates.slice(0, branchCount);
    if (Array.isArray(options.includeMostPopularTurns) && options.includeMostPopularTurns.includes(depth)) {
      const mostPopular = [...rankedCandidates].sort((a, b) => b.total - a.total)[0];
      if (mostPopular && !candidates.some(candidate => candidate.uci === mostPopular.uci)) {
        candidates = [mostPopular, ...candidates].slice(0, branchCount);
      }
    }

    for (const candidate of candidates) {
      if (leaves.length >= maxLeaves) break;
      const position = new Chess(fen);
      const played = playExplorerMove(position, candidate.uci);
      if (!played) continue;
      const step = {
        uci: played.from + played.to + (played.promotion || ""),
        san: played.san,
        stats: candidate,
      };
      await walk(position.fen(), [...path, step], depth + 1, firstStats || candidate);
    }
    await delay();
  }

  await walk(base.fen(), [], 0, null);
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
    if (seenIds.has(String(line.id))) return { valid: false, reason: "The practice set contains duplicate line IDs." };
    if (seenKeys.has(String(line.lineKey))) return { valid: false, reason: "The practice set contains duplicate line keys." };
    try {
      const game = new Chess();
      game.loadPgn(String(line.moves));
      const history = game.history({ verbose: true });
      const uci = history.map(move => move.from + move.to + (move.promotion || ""));
      if (history.length !== prefix.length + 4 || !prefix.every((move, index) => uci[index] === move)) {
        return { valid: false, reason: "A practice line does not follow the selected variation for exactly four additional plies." };
      }
      const sequence = uci.join(" ");
      if (seenSequences.has(sequence)) return { valid: false, reason: "The practice set contains duplicate move sequences." };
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
