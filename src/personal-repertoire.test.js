import test from "node:test";
import assert from "node:assert/strict";
import { buildPersonalOpeningRecommendations, normalizePersonalRepertoirePreferences } from "./personal-repertoire.js";

const openings = [
  { id: "sicilian", name: "Sicilian Defence", side: "Black", tag: "Dynamic", category: "Semi-Open", description: "An ambitious counterattack." },
  { id: "london", name: "London System", side: "White", tag: "System", category: "Closed Game", description: "A solid positional setup." },
  { id: "kings-gambit", name: "King's Gambit", side: "White", tag: "Aggressive", category: "Open Game", description: "Direct attacking chances." },
];

test("normalizes invalid personal repertoire preferences", () => {
  assert.deepEqual(normalizePersonalRepertoirePreferences({ style: "unknown", side: "Other", complexity: "wild" }), {
    style: "balanced", side: "Both", complexity: "balanced",
  });
});

test("filters recommendations by preferred side", () => {
  const result = buildPersonalOpeningRecommendations(openings, { side: "White" });
  assert.ok(result.length > 0);
  assert.ok(result.every(opening => opening.side === "White"));
});

test("ranks style-matching openings above unrelated options", () => {
  const result = buildPersonalOpeningRecommendations(openings, { style: "aggressive", side: "White" });
  assert.equal(result[0].id, "kings-gambit");
});

test("does not recommend openings already saved in the repertoire", () => {
  const result = buildPersonalOpeningRecommendations(openings, { side: "Both" }, ["sicilian"]);
  assert.ok(result.every(opening => opening.id !== "sicilian"));
});
