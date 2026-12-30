import { Chess } from "chess.js";

const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

function playUci(chess, uci) {
  if (typeof uci !== "string" || !UCI.test(uci)) {
    throw new Error("Puzzle contains an invalid UCI move.");
  }
  let move;
  try {
    move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      ...(uci[4] ? { promotion: uci[4] } : {}),
    });
  } catch {
    throw new Error("Puzzle contains an illegal move.");
  }
  if (!move || move.from + move.to + (move.promotion || "") !== uci) {
    throw new Error("Puzzle contains an illegal move.");
  }
  return move;
}

function validateSolution(fen, solution) {
  const line = new Chess(fen);
  for (const move of solution) playUci(line, move);
  return line;
}

/**
 * Lichess puzzle payloads can contain a PGN/initialPly pair and/or a FEN
 * with lastMove. Prefer the full game history when it reconstructs a legal
 * solution. FEN conventions have varied between feeds: some FENs are before
 * the setup move, while others already represent the solver's position.
 * Test both interpretations against the complete solution instead of blindly
 * applying lastMove twice.
 */
export function validateLichessPuzzle(data) {
  const puzzle = data?.puzzle;
  if (!Array.isArray(puzzle?.solution) || !puzzle.solution.length) {
    throw new Error("Puzzle has no solution.");
  }

  let pgnError = null;
  const hasGameHistory =
    typeof data?.game?.pgn === "string" &&
    Number.isInteger(puzzle.initialPly) &&
    puzzle.initialPly >= 0;

  if (hasGameHistory) {
    try {
      const game = new Chess();
      game.loadPgn(data.game.pgn);
      const history = game.history({ verbose: true });
      if (puzzle.initialPly >= history.length) {
        throw new Error("Puzzle start position is incomplete.");
      }
      const start = new Chess();
      for (let i = 0; i <= puzzle.initialPly; i += 1) {
        const move = history[i];
        if (!move) throw new Error("Puzzle start position is incomplete.");
        start.move({
          from: move.from,
          to: move.to,
          ...(move.promotion ? { promotion: move.promotion } : {}),
        });
      }
      validateSolution(start.fen(), puzzle.solution);
      return start.fen();
    } catch (error) {
      pgnError = error;
    }
  }

  if (typeof puzzle.fen === "string" && puzzle.fen.trim()) {
    let base;
    try {
      base = new Chess(puzzle.fen);
    } catch {
      throw new Error("The puzzle has an invalid position.");
    }

    // First test the supplied FEN exactly as returned. If its side to move
    // and full solution are legal, it is already the solver's position.
    try {
      validateSolution(base.fen(), puzzle.solution);
      return base.fen();
    } catch {
      // Otherwise test the documented pre-setup-move interpretation below.
    }

    if (typeof puzzle.lastMove === "string" && UCI.test(puzzle.lastMove)) {
      try {
        const afterSetupMove = new Chess(base.fen());
        playUci(afterSetupMove, puzzle.lastMove);
        validateSolution(afterSetupMove.fen(), puzzle.solution);
        return afterSetupMove.fen();
      } catch (error) {
        if (pgnError) throw pgnError;
        throw error;
      }
    }

    if (pgnError) throw pgnError;
    if (!puzzle.lastMove) {
      throw new Error("Puzzle solution is not legal from the supplied FEN, and the opponent's last move is missing.");
    }
    throw new Error("Puzzle solution is not legal from the supplied FEN or after its last move.");
  }

  if (pgnError) throw pgnError;
  throw new Error("Puzzle is missing its starting position.");
}

export function playLichessPuzzleMove(fen, solution, index, from, to) {
  const expected = solution?.[index];
  if (!expected) return { status: "invalid-line", fen, nextIndex: index };

  const chess = new Chess(fen);
  let move;
  try {
    const promotion = expected.slice(0, 2) === from && expected.slice(2, 4) === to
      ? expected[4]
      : undefined;
    move = chess.move({ from, to, ...(promotion ? { promotion } : {}) });
  } catch {
    return { status: "illegal", fen, nextIndex: index };
  }
  if (!move) return { status: "illegal", fen, nextIndex: index };

  if (move.from + move.to + (move.promotion || "") !== expected) {
    return { status: "incorrect", fen, nextIndex: index };
  }

  let nextIndex = index + 1;
  if (nextIndex < solution.length) {
    try {
      playUci(chess, solution[nextIndex]);
      nextIndex += 1;
    } catch {
      return { status: "invalid-line", fen, nextIndex: index };
    }
  }

  return {
    status: nextIndex >= solution.length ? "complete" : "correct",
    fen: chess.fen(),
    nextIndex,
  };
}


/**
 * Lichess Storm supplies compact puzzles: FEN is before the opponent's setup
 * move, and line contains that setup move followed by the solver's line.
 */
export function normalizeLichessStormPuzzle(item) {
  if (!item?.id || typeof item.fen !== "string" || typeof item.line !== "string") {
    throw new Error("The puzzle is missing required fields.");
  }
  const line = item.line.trim().split(/\s+/).filter(Boolean);
  if (line.length < 2) throw new Error("The puzzle has no complete solution.");
  const puzzle = {
    id: String(item.id),
    rating: Number(item.rating) || 0,
    plays: 0,
    themes: ["mix"],
    fen: item.fen,
    lastMove: line[0],
    solution: line.slice(1),
  };
  const position = validateLichessPuzzle({ puzzle });
  return { puzzle, position };
}


/**
 * Normalize the documented Lichess puzzle-batch shape:
 * { game: { pgn }, puzzle: { id, rating, solution, initialPly, themes } }.
 * The starting position is reconstructed by replaying the source PGN through
 * the opponent's setup move, then validating every move in the solution.
 */
export function normalizeLichessBatchPuzzle(item) {
  const source = item?.puzzle;
  if (!source?.id || !Array.isArray(source.solution) || !source.solution.length) {
    throw new Error("The puzzle is missing its ID or solution.");
  }
  const hasGameHistory = typeof item?.game?.pgn === "string" &&
    Number.isInteger(source.initialPly) && source.initialPly >= 0;
  const hasPositionFallback = typeof source.fen === "string" &&
    typeof source.lastMove === "string";
  if (!hasGameHistory && !hasPositionFallback) {
    throw new Error("The puzzle is missing usable game history and FEN data.");
  }
  const puzzle = {
    id: String(source.id),
    rating: Number(source.rating),
    plays: Number(source.plays) || 0,
    themes: Array.isArray(source.themes) ? source.themes : ["mix"],
    solution: source.solution,
    ...(typeof source.fen === "string" ? { fen: source.fen } : {}),
    ...(typeof source.lastMove === "string" ? { lastMove: source.lastMove } : {}),
    ...(Number.isInteger(source.initialPly) ? { initialPly: source.initialPly } : {}),
  };
  if (!Number.isFinite(puzzle.rating) || puzzle.rating <= 0) {
    throw new Error("The puzzle has an invalid rating.");
  }
  const position = validateLichessPuzzle({ game: item.game, puzzle });
  puzzle.fen = position;
  return { puzzle, position };
}




/**
 * Check that a verified Lichess position really belongs to the requested
 * endgame category. The two bishop-colour filters are ZeroHero categories,
 * not reliable upstream puzzle-theme names, so classify the actual board.
 */
export function matchesLichessEndgameTheme(data, position, theme) {
  const tags = Array.isArray(data?.puzzle?.themes) ? data.puzzle.themes : [];
  const endgameTags = new Set([
    "rookEndgame", "bishopEndgame", "pawnEndgame", "knightEndgame",
    "queenEndgame", "queenRookEndgame",
  ]);
  if (!tags.includes("endgame") && !tags.some((tag) => endgameTags.has(tag))) return false;

  if (theme !== "oppositeBishops" && theme !== "sameBishops") {
    return theme === "endgame" || tags.includes(theme);
  }
  // These are ZeroHero sub-categories rather than official Lichess tags.
  // Require a genuine bishop endgame: kings, bishops and pawns only, with
  // at least one bishop for each side. This avoids mislabelling positions
  // that still contain rooks, queens or knights.
  if (!tags.includes("bishopEndgame")) return false;
  let board;
  try { board = new Chess(position).board(); } catch { return false; }
  const bishops = { w: [], b: [] };
  let hasOtherPiece = false;
  board.forEach((rank, row) => rank.forEach((piece, file) => {
    if (!piece) return;
    if (piece.type === "b") bishops[piece.color].push((row + file) % 2);
    else if (piece.type !== "k" && piece.type !== "p") hasOtherPiece = true;
  }));
  if (hasOtherPiece || !bishops.w.length || !bishops.b.length) return false;
  const opposite = bishops.w[0] !== bishops.b[0];
  return theme === "oppositeBishops" ? opposite : !opposite;
}

/** Map a Puzzle Rush score to the documented puzzle-feed difficulty bands. */
export function getRushPuzzleDifficulty(score) {
  const solved = Math.max(0, Math.floor(Number(score) || 0));
  if (solved >= 12) return "hardest";
  if (solved >= 7) return "harder";
  if (solved >= 3) return "normal";
  return "easier";
}
