import test from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { validateLichessPuzzle, playLichessPuzzleMove } from "../src/puzzle-logic.js";

const afterE5 = "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2";

test("uses Lichess API FEN as the already-prepared solve position", () => {
  const fen = validateLichessPuzzle({
    puzzle: { fen: afterE5, lastMove: "e7e5", solution: ["g1f3", "b8c6"] },
  });
  assert.equal(fen, new Chess(afterE5).fen());
  assert.equal(new Chess(fen).turn(), "w");
  assert.equal(new Chess(fen).move({ from: "g1", to: "f3" }).san, "Nf3");
});

test("does not require or replay lastMove when API FEN is present", () => {
  const fen = validateLichessPuzzle({
    puzzle: { fen: afterE5, solution: ["g1f3", "b8c6"] },
  });
  assert.equal(fen, new Chess(afterE5).fen());
});

test("reconstructs the solve position from PGN through initialPly inclusive", () => {
  const fen = validateLichessPuzzle({
    game: { pgn: "1. e4 e5 2. Nf3 Nc6" },
    puzzle: { initialPly: 1, lastMove: "e7e5", solution: ["g1f3", "b8c6"] },
  });
  assert.equal(fen, afterE5);
});

test("rejects illegal solution moves", () => {
  assert.throws(
    () => validateLichessPuzzle({ puzzle: { fen: afterE5, solution: ["a1a8"] } }),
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
    puzzle: { fen: afterE5, solution: ["g1f3", "b8c6", "f1b5"] },
  });
  const result = playLichessPuzzleMove(fen, ["g1f3", "b8c6", "f1b5"], 0, "g1", "f3");
  assert.equal(result.status, "correct");
  assert.equal(result.nextIndex, 2);
  assert.equal(new Chess(result.fen).get("c6").type, "n");
});

test("wrong and illegal attempts leave the board unchanged", () => {
  const fen = validateLichessPuzzle({
    puzzle: { fen: afterE5, solution: ["g1f3", "b8c6"] },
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
