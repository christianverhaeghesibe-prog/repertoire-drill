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

/**
 * Lichess puzzle API FEN is the position before the opponent's last move.
 * Apply puzzle.lastMove to reach the exact position shown to the solver.
 * (The downloadable CSV uses the same pre-last-move FEN convention.)
 */
export function validateLichessPuzzle(data) {
  const puzzle = data?.puzzle;
  if (!Array.isArray(puzzle?.solution) || !puzzle.solution.length) {
    throw new Error("Puzzle has no solution.");
  }

  let start;
  // Prefer the full source-game PGN whenever Lichess supplies it. Some
  // responses also include a FEN/lastMove pair; the PGN + initialPly is the
  // canonical reconstruction and avoids mixing position formats.
  const hasGameHistory =
    typeof data?.game?.pgn === "string" &&
    Number.isInteger(puzzle.initialPly) &&
    puzzle.initialPly >= 0;

  if (hasGameHistory) {
    const game = new Chess();
    try {
      game.loadPgn(data.game.pgn);
    } catch {
      throw new Error("Puzzle game history could not be read.");
    }
    const history = game.history({ verbose: true });
    if (puzzle.initialPly >= history.length) {
      throw new Error("Puzzle start position is incomplete.");
    }
    start = new Chess();
    // initialPly identifies the opponent move that must be played before
    // presenting the position to the solver, so replay it inclusively.
    for (let i = 0; i <= puzzle.initialPly; i += 1) {
      const move = history[i];
      if (!move) throw new Error("Puzzle start position is incomplete.");
      try {
        start.move({
          from: move.from,
          to: move.to,
          ...(move.promotion ? { promotion: move.promotion } : {}),
        });
      } catch {
        throw new Error("Puzzle game history contains an illegal move.");
      }
    }
  } else if (typeof puzzle.fen === "string" && puzzle.fen.trim()) {
    try {
      start = new Chess(puzzle.fen);
    } catch {
      throw new Error("Lichess returned an invalid puzzle position.");
    }
    if (typeof puzzle.lastMove !== "string" || !UCI.test(puzzle.lastMove)) {
      throw new Error("Lichess puzzle is missing its opponent's last move.");
    }
    // Legacy format: FEN is before the opponent's move.
    playUci(start, puzzle.lastMove);
  } else {
    throw new Error("Puzzle is missing its starting position.");
  }

  // Verify the complete solution from the exact position the player sees.
  const line = new Chess(start.fen());
  for (const move of puzzle.solution) playUci(line, move);
  return start.fen();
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
