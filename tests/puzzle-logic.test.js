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

test("accepts the supplied Lichess response when its PGN history is malformed but FEN is already the solve position", () => {
  const fen = "r5k1/5p2/2b5/2P1B3/P2Pq1P1/4P2p/R2Q2P1/6K1 b - - 1 1";
  const solution = ["e4b1", "g1h2", "h3g2", "d2g2", "c6g2"];
  const pgn = "d4 Nf6 c4 e5 e3 exd4 d4 d5 c5 Be7 Nf3 O-O Be2 b6 b4 a5 Ba3 bxc5 bxc5 Nc6 Nbd2 Bf5 O-O Ne4 Bb2 Nxd2 Qxd2 Bf6 Bc3 Re8 a4 Bg4 Bb5 Bd7 Bxc6 Bxc6 Bxa5 Re4 Rfe1 Qe7 Rxe4 dxe4 Ne1 e3 fxe3 Qe4 Nf3 h5 Bxc7 h4 h3 g5 Ne5 Bxe5 Bxe5 g4 hxg4 h3 Ra2";
  const actual = validateLichessPuzzle({
    game: { pgn },
    puzzle: { id: "sKekh", initialPly: 58, fen, lastMove: "a1a2", solution },
  });
  assert.equal(actual, new Chess(fen).fen());
  const firstMove = new Chess(actual).move({ from: "e4", to: "b1" });
  assert.equal(firstMove.san, "Qb1+");
});


test("normalizes a compact Lichess Storm puzzle and removes its setup move", async () => {
  const { normalizeLichessStormPuzzle } = await import("../src/puzzle-logic.js");
  const result = normalizeLichessStormPuzzle({ id: "storm-test", fen: beforeE5, line: "e7e5 g1f3 b8c6", rating: 1150 });
  assert.equal(result.puzzle.id, "storm-test");
  assert.deepEqual(result.puzzle.solution, ["g1f3", "b8c6"]);
  assert.equal(result.position, new Chess(afterE5).fen());
});

test("rejects incomplete compact Lichess Storm puzzles", async () => {
  const { normalizeLichessStormPuzzle } = await import("../src/puzzle-logic.js");
  assert.throws(() => normalizeLichessStormPuzzle({ id: "broken", fen: beforeE5, line: "e7e5", rating: 1100 }), /complete solution/i);
});
