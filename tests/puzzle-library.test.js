import test from "node:test";
import assert from "node:assert/strict";
import { classifyEndgameMaterial, validateLichessCsvPuzzle, matchesEndgameMaterial } from "../src/puzzle-library-logic.js";
import { parseCsvLine } from "../scripts/import-lichess-puzzles.mjs";

test("classifies strict rook, pawn, bishop, knight and bishop-colour endings", () => {
  assert.ok(classifyEndgameMaterial("4r2k/8/8/8/8/8/8/K1R5 w - - 0 1").includes("rookEndgame"));
  assert.ok(classifyEndgameMaterial("7k/8/8/8/8/8/P7/K7 w - - 0 1").includes("pawnEndgame"));
  assert.ok(classifyEndgameMaterial("4b2k/8/8/8/8/8/8/K1B5 w - - 0 1").includes("bishopEndgame"));
  assert.ok(classifyEndgameMaterial("5n1k/8/8/8/8/8/8/K1N5 w - - 0 1").includes("knightEndgame"));
  assert.ok(classifyEndgameMaterial("4b2k/8/8/8/8/8/8/K1B5 w - - 0 1").includes("oppositeBishops"));
  assert.ok(classifyEndgameMaterial("5b1k/8/8/8/8/8/8/K1B5 w - - 0 1").includes("sameBishops"));
});

test("rejects a pawn ending containing bishops or a rook ending containing queens", () => {
  assert.equal(matchesEndgameMaterial({ fen:"4b2k/8/8/8/8/8/8/K1B5 w - - 0 1", endgame_types:["bishopEndgame"] }, "pawnEndgame"), false);
  assert.equal(classifyEndgameMaterial("3q3k/8/8/8/8/8/8/K2R4 w - - 0 1").includes("rookEndgame"), false);
});

test("validates the setup move and every solution move from the official CSV format", () => {
  const row = validateLichessCsvPuzzle(["unit-test","rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1","e2e4 e7e5 g1f3 b8c6","1200","60","90","100","opening fork","https://lichess.org/abc","C20",""]);
  assert.equal(row.side_to_move, "b");
  assert.deepEqual(row.solution, ["e7e5","g1f3","b8c6"]);
  assert.equal(row.fen.split(" ")[1], "b");
});

test("rejects malformed or illegal source rows", () => {
  assert.throws(() => validateLichessCsvPuzzle(["bad","not-a-fen","e2e4 e7e5","1000"]));
  assert.throws(() => validateLichessCsvPuzzle(["bad","rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1","e2e5 a7a6","1000"]));
});

test("parses CSV quoted fields and escaped quotes", () => {
  assert.deepEqual(parseCsvLine('id,"field, with comma","a ""quote""",tail'), ["id","field, with comma",'a "quote"',"tail"]);
});

test("does not label one-sided rooks, bishops or knights as those endings", () => {
  assert.equal(classifyEndgameMaterial("7k/8/8/8/8/8/8/K1R5 w - - 0 1").includes("rookEndgame"), false);
  assert.equal(classifyEndgameMaterial("7k/8/8/8/8/8/8/K1B5 w - - 0 1").includes("bishopEndgame"), false);
  assert.equal(classifyEndgameMaterial("7k/8/8/8/8/8/8/K1N5 w - - 0 1").includes("knightEndgame"), false);
});

test("does not classify mixed-colour promoted bishop sets as same or opposite", () => {
  const mixedBishopColours = "4b2k/8/8/8/8/8/B7/K1B5 w - - 0 1";
  const types = classifyEndgameMaterial(mixedBishopColours);
  assert.ok(types.includes("bishopEndgame"));
  assert.equal(types.includes("sameBishops"), false);
  assert.equal(types.includes("oppositeBishops"), false);
});
