import test from "node:test";
import assert from "node:assert/strict";
import { normalizeLichessBatchPuzzle, playLichessPuzzleMove, matchesLichessEndgameTheme, getRushPuzzleDifficulty } from "./puzzle-logic.js";

const afterE4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
const solution = ["g1f3", "b8c6"];

test("normalizes a batch puzzle using PGN and initialPly", () => {
  const result = normalizeLichessBatchPuzzle({
    game: { pgn: "1. e4 e5 2. Nf3 Nc6" },
    puzzle: {
      id: "pgn-test",
      rating: 1200,
      initialPly: 1,
      solution,
      themes: ["fork"],
    },
  });
  assert.equal(result.puzzle.id, "pgn-test");
  assert.equal(result.position.split(" ")[1], "w");
  assert.equal(result.puzzle.themes[0], "fork");
});

test("normalizes a batch puzzle using FEN and lastMove when PGN is absent", () => {
  const result = normalizeLichessBatchPuzzle({
    game: {},
    puzzle: {
      id: "fen-test",
      rating: 1300,
      fen: afterE4,
      lastMove: "e7e5",
      solution,
    },
  });
  assert.equal(result.puzzle.id, "fen-test");
  assert.equal(result.position.split(" ")[1], "w");
});

test("rejects a batch puzzle with no usable position data", () => {
  assert.throws(() => normalizeLichessBatchPuzzle({
    game: {},
    puzzle: { id: "bad-test", rating: 1000, solution },
  }), /missing usable game history and FEN data/);
});

test("rejects illegal puzzle solution moves", () => {
  assert.throws(() => normalizeLichessBatchPuzzle({
    game: {},
    puzzle: {
      id: "illegal-test",
      rating: 1000,
      fen: afterE4,
      lastMove: "e7e5",
      solution: ["a1a8"],
    },
  }), /illegal move/);
});

test("plays a correct move and automatically replies with the opponent move", () => {
  const result = playLichessPuzzleMove(
    "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2",
    solution,
    0,
    "g1",
    "f3",
  );
  assert.equal(result.status, "complete");
  assert.equal(result.nextIndex, 2);
});


test("Puzzle Rush difficulty increases as the score rises", () => {
  assert.equal(getRushPuzzleDifficulty(0), "easier");
  assert.equal(getRushPuzzleDifficulty(2), "easier");
  assert.equal(getRushPuzzleDifficulty(3), "normal");
  assert.equal(getRushPuzzleDifficulty(7), "harder");
  assert.equal(getRushPuzzleDifficulty(12), "hardest");
  assert.equal(getRushPuzzleDifficulty(-4), "easier");
});


const oppositeBishopFen = "4b2k/8/8/8/8/8/8/K1B5 w - - 0 1";
const sameBishopFen = "5b1k/8/8/8/8/8/8/K1B5 w - - 0 1";

test("classifies opposite-coloured bishop endgames from the verified board", () => {
  const data = { puzzle: { themes: ["endgame", "bishopEndgame"] } };
  assert.equal(matchesLichessEndgameTheme(data, oppositeBishopFen, "oppositeBishops"), true);
  assert.equal(matchesLichessEndgameTheme(data, sameBishopFen, "oppositeBishops"), false);
});

test("classifies same-coloured bishop endgames from the verified board", () => {
  const data = { puzzle: { themes: ["endgame", "bishopEndgame"] } };
  assert.equal(matchesLichessEndgameTheme(data, sameBishopFen, "sameBishops"), true);
  assert.equal(matchesLichessEndgameTheme(data, oppositeBishopFen, "sameBishops"), false);
});

test("requires a real endgame tag before accepting a special bishop category", () => {
  const data = { puzzle: { themes: ["fork"] } };
  assert.equal(matchesLichessEndgameTheme(data, oppositeBishopFen, "oppositeBishops"), false);
});

test("matches ordinary endgame categories using Lichess puzzle tags", () => {
  const data = { puzzle: { themes: ["endgame", "rookEndgame"] } };
  assert.equal(matchesLichessEndgameTheme(data, oppositeBishopFen, "rookEndgame"), true);
  assert.equal(matchesLichessEndgameTheme(data, oppositeBishopFen, "pawnEndgame"), false);
});

test("rejects bishop-colour categories when other piece types remain", () => {
  const mixedPosition = "4b2k/8/8/8/8/8/8/K1BR4 w - - 0 1";
  const data = { puzzle: { themes: ["endgame", "bishopEndgame"] } };
  assert.equal(matchesLichessEndgameTheme(data, mixedPosition, "oppositeBishops"), false);
});

test("requires the official bishopEndgame tag for bishop-colour sub-categories", () => {
  const data = { puzzle: { themes: ["endgame", "rookEndgame"] } };
  assert.equal(matchesLichessEndgameTheme(data, oppositeBishopFen, "oppositeBishops"), false);
});
