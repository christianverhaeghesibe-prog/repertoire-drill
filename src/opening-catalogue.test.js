import test from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { collectOpeningLineLeaves, getParentOpeningId, resolveOpeningLibraryId, sameOpeningMoveSequence, playExplorerMove, scoreExplorerMove, scoreOpponentReplyMove, validateOpeningPracticeLines, openingPreferenceKey, applyOpeningMovePreferences, buildPreferredContinuation } from "./opening-catalogue.js";
import { PETROV_VARIATIONS } from "./petrov-variations.js";

const prefix = "1. e4 e5 2. Nf3 Nc6";
const line = (id, moves) => ({ id, lineKey: id, moves });

test("resolves saved Alapin lines to Alapin rather than the parent Sicilian", () => {
  const ids = ["sicilian", "sicilian-alapin", "sicilian-najdorf", "sicilian-dragon"];
  assert.equal(resolveOpeningLibraryId("library-sicilian-alapin-variation-main-practice-1", ids), "sicilian-alapin");
  assert.equal(resolveOpeningLibraryId("library-sicilian-variation-main-practice-1", ids), "sicilian");
  assert.equal(resolveOpeningLibraryId("library-sicilian-najdorf-variation-main-practice-1", ids), "sicilian-najdorf");
});

test("matches the same opening variation despite harmless PGN formatting differences", () => {
  assert.equal(sameOpeningMoveSequence("1. e4 c5 2. c3", "1. e4 c5 2. c3 *"), true);
  assert.equal(sameOpeningMoveSequence("1. e4 c5 2. c3", "1. e4 c5 2. Nf3"), false);
  assert.equal(sameOpeningMoveSequence("not a PGN", "1. e4 e5"), false);
});

test("groups named opening branches under their parent", () => {
  assert.equal(getParentOpeningId("sicilian-najdorf"), "sicilian");
  assert.equal(getParentOpeningId("sicilian-dragon"), "sicilian");
  assert.equal(getParentOpeningId("sicilian-alapin"), "sicilian");
  assert.equal(getParentOpeningId("french-winawer"), "french");
  assert.equal(getParentOpeningId("caro-advance"), "caro");
  assert.equal(getParentOpeningId("qga"), "queens-gambit");
  assert.equal(getParentOpeningId("four-knights-english"), "english");
  assert.equal(getParentOpeningId("petrov"), "petrov");
});

test("expands a branching opening into at least 50 unique legal continuation candidates", async () => {
  const fakeLichess = async fen => {
    const board = new Chess(fen);
    return {
      source: "test-lichess",
      moves: board.moves({ verbose: true }).slice(0, 3).map(move => ({
        uci: move.from + move.to + (move.promotion || ""),
        san: move.san,
        white: 20,
        draws: 10,
        black: 20,
        performance: 1800,
      })),
    };
  };
  const leaves = await collectOpeningLineLeaves(prefix, fakeLichess);
  assert.ok(leaves.length >= 50, `Expected at least 50 leaves, got ${leaves.length}`);
  const keys = leaves.map(leaf => leaf.path.map(move => move.uci).join("-"));
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(leaves.every(leaf => leaf.path.length === 4));
  const lines = leaves.slice(0, 50).map((leaf, index) => {
    const game = new Chess();
    game.loadPgn(prefix);
    for (const step of leaf.path) {
      const move = game.move({
        from: step.uci.slice(0, 2),
        to: step.uci.slice(2, 4),
        promotion: step.uci[4] || "q",
      });
      assert.ok(move, "Every generated continuation move must be legal.");
    }
    return { id: "generated-" + index, lineKey: "generated-" + index, moves: game.pgn() };
  });
  const validated = validateOpeningPracticeLines(lines, prefix, 50);
  assert.equal(validated.valid, true, validated.reason);
});

test("accepts unique legal lines that continue the exact selected variation", () => {
  const result = validateOpeningPracticeLines([
    line("a", prefix + " 3. Bb5 a6 4. Ba4 Nf6"),
    line("b", prefix + " 3. Bc4 Nf6 4. d3 Bc5"),
  ], prefix, 2);
  assert.equal(result.valid, true);
  assert.equal(result.lines.length, 2);
});

test("rejects incomplete or duplicate practice catalogues", () => {
  assert.match(validateOpeningPracticeLines([line("a", prefix + " 3. Bb5 a6")], prefix, 2).reason, /exactly 2/);
  assert.match(validateOpeningPracticeLines([
    { id: "one", lineKey: "same", moves: prefix + " 3. Bb5 a6 4. Ba4 Nf6" },
    { id: "two", lineKey: "same", moves: prefix + " 3. Bc4 Nf6 4. d3 Bc5" },
  ], prefix, 2).reason, /duplicate line keys/);
});

test("rejects duplicate move sequences even when their IDs differ", () => {
  const result = validateOpeningPracticeLines([
    line("one", prefix + " 3. Bb5 a6 4. Ba4 Nf6"),
    line("two", prefix + " 3. Bb5 a6 4. Ba4 Nf6"),
  ], prefix, 2);
  assert.equal(result.valid, false);
  assert.match(result.reason, /duplicate move sequences/);
});

test("rejects illegal moves and lines from another variation", () => {
  const illegal = validateOpeningPracticeLines([line("bad", prefix + " 3. Qh5 Qh4")], prefix, 1);
  assert.equal(illegal.valid, false);
  assert.match(illegal.reason, /illegal/);
  const wrongPrefix = validateOpeningPracticeLines([
    line("wrong-prefix", "1. d4 d5 2. c4 e6 3. Nf3 Nf6"),
  ], prefix, 1);
  assert.equal(wrongPrefix.valid, false);
});


test("normalizes Lichess king-to-rook castling UCI into legal castling moves", () => {
  const kingSide = new Chess("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  const kingMove = playExplorerMove(kingSide, "e1h1");
  assert.equal(kingMove?.san, "O-O");
  assert.equal(kingSide.get("g1")?.type, "k");

  const queenSide = new Chess("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  const queenMove = playExplorerMove(queenSide, "e1a1");
  assert.equal(queenMove?.san, "O-O-O");
  assert.equal(queenSide.get("c1")?.type, "k");
  assert.equal(playExplorerMove(new Chess(), "e1h1"), null);
});

test("scores aggregate moves from the perspective of the side choosing the move", () => {
  const whiteFavoured = { white: 420, draws: 80, black: 100, performance: 1850 };
  const whiteScore = scoreExplorerMove(whiteFavoured, "w");
  const blackScore = scoreExplorerMove(whiteFavoured, "b");
  assert.ok(whiteScore.moverWinRate > 0.7);
  assert.ok(blackScore.moverWinRate < 0.3);
  assert.ok(whiteScore.practicalScore > blackScore.practicalScore);
  const highRated = scoreExplorerMove({ white: 50, draws: 10, black: 40, averageRating: 2200 }, "w");
  const baseline = scoreExplorerMove({ white: 50, draws: 10, black: 40, averageRating: 1800 }, "w");
  assert.equal(highRated.performance, 2200);
  assert.ok(highRated.practicalScore > baseline.practicalScore);
});


test("ranks frequent opponent mistakes above better-performing replies", () => {
  const commonMistake = scoreOpponentReplyMove({ white: 20, draws: 10, black: 70 }, "w");
  const soundReply = scoreOpponentReplyMove({ white: 60, draws: 20, black: 20 }, "w");
  assert.ok(commonMistake.opponentMistakeScore > soundReply.opponentMistakeScore);
  assert.ok(commonMistake.moverWinRate < soundReply.moverWinRate);
});

test("balances 250-plus Kholmov continuations across human replies and punishing moves", async () => {
  const kholmov = "1. e4 e5 2. Nf3 Nf6 3. Nxe5 Nxe4 4. Qe2 Qe7";
  const fakeLichess = async fen => {
    const board = new Chess(fen);
    return {
      moves: board.moves({ verbose: true }).map(move => {
        const uci = move.from + move.to + (move.promotion || "");
        return {
          uci, san: move.san,
          white: uci === "a2a3" ? 10 : 40,
          draws: uci === "a2a3" ? 10 : 20,
          black: uci === "a2a3" ? 80 : 40,
          performance: 1800,
        };
      }),
    };
  };
  const leaves = await collectOpeningLineLeaves(kholmov, fakeLichess, undefined, {
    branchPlan: [8, 2, 2, 8],
    maxLeaves: 300,
    opponentMistakeTurns: [0, 2],
  });
  assert.equal(leaves.length, 256);
  const firstReplies = new Set(leaves.map(leaf => leaf.path[0].uci));
  assert.equal(firstReplies.size, 8, "The catalogue should cover eight distinct initial White replies.");
  assert.ok(firstReplies.has("a2a3"), "A common but unsuccessful human reply should be included.");
  for (const firstReply of firstReplies) {
    const branches = leaves.filter(leaf => leaf.path[0].uci === firstReply);
    assert.equal(new Set(branches.map(leaf => leaf.path[1].uci)).size, 2,
      "Each first reply should branch into two distinct practical Black responses.");
  }
});

test("keeps the most popular practical response in the selected-side move branches", async () => {
  const kholmov = "1. e4 e5 2. Nf3 Nf6 3. Nxe5 Nxe4 4. Qe2 Qe7";
  const fakeLichess = async fen => {
    const board = new Chess(fen);
    return {
      moves: board.moves({ verbose: true }).map((move, index) => ({
        uci: move.from + move.to + (move.promotion || ""),
        san: move.san,
        white: index === 0 ? 1000 : 10,
        draws: 0,
        black: 0,
      })),
    };
  };
  const leaves = await collectOpeningLineLeaves(kholmov, fakeLichess, undefined, {
    branchPlan: [2, 2, 2, 2],
    maxLeaves: 50,
    includeMostPopularTurns: [1],
  });
  const firstReplies = new Set(leaves.map(leaf => leaf.path[0].uci));
  for (const firstReply of firstReplies) {
    const position = new Chess();
    position.loadPgn(kholmov);
    const first = position.move({ from: firstReply.slice(0, 2), to: firstReply.slice(2, 4), promotion: firstReply[4] || "q" });
    assert.ok(first);
    const mostPopularBlack = position.moves({ verbose: true })[0];
    const expected = mostPopularBlack.from + mostPopularBlack.to + (mostPopularBlack.promotion || "");
    const branch = leaves.find(leaf => leaf.path[0].uci === firstReply);
    assert.equal(branch.path[1].uci, expected);
  }
});

test("validates exactly 20 unique legal Kholmov Gambit practice exercises", () => {
  const kholmov = "1. e4 e5 2. Nf3 Nf6 3. Nxe5 Nxe4 4. Qe2 Qe7";
  const root = new Chess();
  root.loadPgn(kholmov);
  const generated = [];
  function walk(position, depth) {
    if (generated.length >= 20) return;
    if (depth === 4) {
      generated.push({ id: "kholmov-" + generated.length, lineKey: "kholmov-" + generated.length, moves: position.pgn() });
      return;
    }
    for (const move of position.moves({ verbose: true })) {
      const next = new Chess();
      next.loadPgn(position.pgn());
      const played = next.move({ from: move.from, to: move.to, promotion: move.promotion });
      assert.ok(played, "Every generated Kholmov continuation move must be legal.");
      walk(next, depth + 1);
      if (generated.length >= 20) break;
    }
  }
  walk(root, 0);
  assert.equal(generated.length, 20);
  const result = validateOpeningPracticeLines(generated, kholmov, 20);
  assert.equal(result.valid, true, result.reason);
});

test("defines the 12 Lichess Three Knights replies plus the separate Kholmov Gambit", () => {
  const expectedKeys = [
    "three-knights-nc6", "three-knights-bc5", "three-knights-bb4",
    "three-knights-d6", "three-knights-d5", "three-knights-c6",
    "three-knights-bd6", "three-knights-nxe4", "three-knights-be7",
    "three-knights-qe7", "three-knights-g6", "three-knights-ng4",
    "kholmov-gambit",
  ];
  assert.deepEqual(PETROV_VARIATIONS.map(variation => variation.key), expectedKeys);
  assert.equal(PETROV_VARIATIONS.length, 13);
  for (const variation of PETROV_VARIATIONS) {
    assert.equal(variation.lineCount, 20, variation.key + " must have 20 exercises.");
    const position = new Chess();
    assert.doesNotThrow(() => position.loadPgn(variation.moves), variation.key + " must be legal.");
    assert.ok(position.history().length >= 6, variation.key + " must include its named branch prefix.");
    assert.equal(position.turn(), "w", variation.key + " must leave White to play.");
  }
  assert.equal(PETROV_VARIATIONS[0].moves, "1. e4 e5 2. Nf3 Nf6 3. Nc3 Nc6");
  assert.equal(PETROV_VARIATIONS[11].moves, "1. e4 e5 2. Nf3 Nf6 3. Nc3 Ng4");
  assert.equal(PETROV_VARIATIONS[12].moves, "1. e4 e5 2. Nf3 Nf6 3. Nxe5 Nxe4 4. Qe2 Qe7");
});


test("defines the Sicilian Alapin Variation as a legal, independent library opening", () => {
  const alapin = new Chess();
  alapin.loadPgn("1. e4 c5 2. c3");
  assert.equal(alapin.turn(), "b");
  assert.equal(alapin.history().length, 3);
});


test("keys preferred moves by opening and normalized chess position", () => {
  const fen = new Chess().fen();
  assert.equal(openingPreferenceKey("petrov", fen), openingPreferenceKey("petrov", fen.replace(/ \d+ \d+$/, " 12 8")));
  assert.notEqual(openingPreferenceKey("petrov", fen), openingPreferenceKey("sicilian", fen));
});

test("applies a saved preferred continuation only at its matching position", () => {
  const position = new Chess();
  position.loadPgn("1. e4 e5 2. Nf3 Nc6");
  const fen = position.fen();
  const original = [
    { uci: "f1b5", san: "Bb5" },
    { uci: "a7a6", san: "a6" },
  ];
  const preferences = {
    [openingPreferenceKey("ruy", fen)]: {
      moves: [{ uci: "f1c4", san: "Bc4" }, { uci: "g8f6", san: "Nf6" }],
    },
  };
  const adapted = applyOpeningMovePreferences(original, fen, "ruy", preferences);
  assert.deepEqual(adapted.map(move => move.uci), ["f1c4", "g8f6"]);
  assert.deepEqual(applyOpeningMovePreferences(original, fen, "sicilian", preferences), original);
});

test("builds a legal adaptive continuation beginning with the selected move", async () => {
  const position = new Chess();
  position.loadPgn("1. e4 e5 2. Nf3 Nc6");
  const startFen = position.fen();
  const continuation = await buildPreferredContinuation(startFen, "f1c4", async fen => {
    const board = new Chess(fen);
    return { moves: board.moves({ verbose: true }).map((move, index) => ({
      uci: move.from + move.to + (move.promotion || ""),
      white: index === 0 ? 100 : 30,
      draws: 20,
      black: 40,
    })) };
  }, 4);
  assert.equal(continuation[0].uci, "f1c4");
  assert.equal(continuation.length, 4);
  const replay = new Chess(startFen);
  for (const step of continuation) assert.ok(playExplorerMove(replay, step.uci), "Adaptive continuation must stay legal.");
});
