import test from "node:test";
import assert from "node:assert/strict";
import {getBoardCoordinateLabels} from "./board-coordinates.js";

test("white orientation shows ranks on the a-file and files on rank one", () => {
  for (const file of "abcdefgh") {
    for (let rank = 1; rank <= 8; rank++) {
      const labels = getBoardCoordinateLabels(file + rank, "White");
      assert.equal(labels.rank, file === "a", file + rank + " rank label");
      assert.equal(labels.file, rank === 1, file + rank + " file label");
    }
  }
});

test("black orientation shows ranks on the h-file and files on rank eight", () => {
  for (const file of "abcdefgh") {
    for (let rank = 1; rank <= 8; rank++) {
      const labels = getBoardCoordinateLabels(file + rank, "Black");
      assert.equal(labels.rank, file === "h", file + rank + " rank label");
      assert.equal(labels.file, rank === 8, file + rank + " file label");
    }
  }
});

test("rejects invalid square coordinates", () => {
  assert.throws(() => getBoardCoordinateLabels("a9"));
  assert.throws(() => getBoardCoordinateLabels("i1"));
});
