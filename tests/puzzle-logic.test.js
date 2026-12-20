import test from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { validateLichessPuzzle, playLichessPuzzleMove } from "../src/puzzle-logic.js";

const beforeE5 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
const afterE5 = "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";

test("replays Lichess API lastMove to create the solver position", () => {
  const fen = validateLichessPuzzle({
    puzzle: { fen: beforeE5, lastMove: "e7e5", solution: ["g1f3", "b8c6"] },
  });
  assert.equal(fen, new Chess(afterE5).fen());
  assert.equal(new Chess(fen).turn(), "w");
  assert.equal(new Chess(fen).move({ from: "g1", to: "f3" }).san, "Nf3");
});

test("rejects API FEN when the opponent's last move is missing", () => {
  assert.throws(
    () => validateLichessPuzzle({ puzzle: { fen: beforeE5, solution: ["g1f3", "b8c6"] } }),
    /last move/i,
  );
});

test("rejects a last move that does not match the supplied position", () => {
  assert.throws(
    () => validateLichessPuzzle({ puzzle: { fen: beforeE5, lastMove: "a1a8", solution: ["g1f3"] } }),
    /illegal/i,
  );
});

test("reconstructs the solve position from PGN through initialPly inclusive", () => {
  const fen = validateLichessPuzzle({
    game: { pgn: "1. e4 e5 2. Nf3 Nc6" },
    puzzle: { initialPly: 1, lastMove: "e7e5", solution: ["g1f3", "b8c6"] },
  });
  assert.equal(fen, afterE5);
});

test("prefers canonical PGN reconstruction when legacy FEN fields are also present", () => {
  const fen = validateLichessPuzzle({
    game: { pgn: "1. e4 e5 2. Nf3 Nc6" },
    puzzle: {
      initialPly: 1,
      fen: beforeE5,
      lastMove: "a1a8",
      solution: ["g1f3", "b8c6"],
    },
  });
  assert.equal(fen, afterE5);
});

test("rejects illegal solution moves", () => {
  assert.throws(
    () => validateLichessPuzzle({ puzzle: { fen: beforeE5, lastMove: "e7e5", solution: ["a1a8"] } }),
    /illegal/i,
  );
});

test("rejects missing starting position when FEN and PGN are absent", () => {
  assert.throws(
    () => validateLichessPuzzle({ puzzle: { solution: ["g1f3"] } }),
    /starting position/i,
  );
});

test("auto-plays the opponent reply after a correct move", () => {
  const fen = validateLichessPuzzle({
    puzzle: { fen: beforeE5, lastMove: "e7e5", solution: ["g1f3", "b8c6", "f1b5"] },
  });
  const result = playLichessPuzzleMove(fen, ["g1f3", "b8c6", "f1b5"], 0, "g1", "f3");
  assert.equal(result.status, "correct");
  assert.equal(result.nextIndex, 2);
  assert.equal(new Chess(result.fen).get("c6").type, "n");
});

test("wrong and illegal attempts leave the board unchanged", () => {
  const fen = validateLichessPuzzle({
    puzzle: { fen: beforeE5, lastMove: "e7e5", solution: ["g1f3", "b8c6"] },
  });
  assert.equal(playLichessPuzzleMove(fen, ["g1f3"], 0, "b1", "c3").fen, fen);
  assert.equal(playLichessPuzzleMove(fen, ["g1f3"], 0, "a1", "a8").status, "illegal");
});

test("supports promotion from a Lichess API solve-position FEN", () => {
  const fen = "2k5/P7/8/8/8/8/8/7K w - - 0 1";
  const result = playLichessPuzzleMove(fen, ["a7a8q"], 0, "a7", "a8");
  assert.equal(result.status, "complete");
  assert.equal(new Chess(result.fen).get("a8").type, "q");
});
