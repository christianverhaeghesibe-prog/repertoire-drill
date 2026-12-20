import test from "node:test";
import assert from "node:assert/strict";
import handler from "../api/lichess-puzzle.js";

function responseRecorder() {
  return {
    statusCode: 0,
    headers: {},
    body: "",
    setHeader(name, value) { this.headers[name] = value; },
    end(value) { this.body = value; },
  };
}

test("puzzle API refuses to run without a server-side token", async () => {
  const previousToken = process.env.LICHESS_API_TOKEN;
  const previousFetch = globalThis.fetch;
  delete process.env.LICHESS_API_TOKEN;
  globalThis.fetch = async () => { throw new Error("upstream must not be called"); };
  try {
    const res = responseRecorder();
    await handler({ method: "GET", url: "/api/lichess-puzzle?angle=fork&difficulty=normal" }, res);
    assert.equal(res.statusCode, 503);
    assert.match(JSON.parse(res.body).error, /puzzle:read/i);
  } finally {
    if (previousToken === undefined) delete process.env.LICHESS_API_TOKEN;
    else process.env.LICHESS_API_TOKEN = previousToken;
    globalThis.fetch = previousFetch;
  }
});

test("puzzle API rejects unsupported themes before calling Lichess", async () => {
  const previousToken = process.env.LICHESS_API_TOKEN;
  const previousFetch = globalThis.fetch;
  process.env.LICHESS_API_TOKEN = "test-token";
  globalThis.fetch = async () => { throw new Error("upstream must not be called"); };
  try {
    const res = responseRecorder();
    await handler({ method: "GET", url: "/api/lichess-puzzle?angle=not-a-theme" }, res);
    assert.equal(res.statusCode, 400);
  } finally {
    if (previousToken === undefined) delete process.env.LICHESS_API_TOKEN;
    else process.env.LICHESS_API_TOKEN = previousToken;
    globalThis.fetch = previousFetch;
  }
});

test("puzzle API keeps the Lichess token server-side and proxies valid puzzle data", async () => {
  const previousToken = process.env.LICHESS_API_TOKEN;
  const previousFetch = globalThis.fetch;
  process.env.LICHESS_API_TOKEN = "test-token";
  const puzzleData = {
    puzzle: { id: "test-id", fen: "8/8/8/8/8/8/4k3/4K3 w - - 0 1", lastMove: "e2e1", solution: ["e1e2"] },
    game: {},
  };
  let requestOptions;
  globalThis.fetch = async (_url, options) => {
    requestOptions = options;
    return new Response(JSON.stringify(puzzleData), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    const res = responseRecorder();
    await handler({ method: "GET", url: "/api/lichess-puzzle?angle=fork&difficulty=harder" }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(requestOptions.headers.Authorization, "Bearer test-token");
    assert.equal(JSON.parse(res.body).puzzle.id, "test-id");
    assert.equal(res.body.includes("test-token"), false);
  } finally {
    if (previousToken === undefined) delete process.env.LICHESS_API_TOKEN;
    else process.env.LICHESS_API_TOKEN = previousToken;
    globalThis.fetch = previousFetch;
  }
});
