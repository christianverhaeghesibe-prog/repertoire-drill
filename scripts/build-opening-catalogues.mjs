import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Chess } from "chess.js";
import { collectOpeningLineLeaves, playExplorerMove, scoreExplorerMove, validateOpeningPracticeLines } from "../src/opening-catalogue.js";
import { PETROV_VARIATIONS } from "../src/petrov-variations.js";

if (process.env.SKIP_OPENING_CATALOGUES === "true") {
  console.log("Skipping shared opening catalogue generation in the lightweight build-check workflow.");
  process.exit(0);
}

const root = process.cwd();
const source = await readFile(join(root, "src/main.jsx"), "utf8");
const marker = "const OPENING_LIBRARY=";
const begin = source.indexOf(marker);
if (begin < 0) throw new Error("OPENING_LIBRARY was not found in src/main.jsx.");
const arrayStart = source.indexOf("[", begin + marker.length);
let depth = 0, quote = null, escaped = false, arrayEnd = -1;
for (let i = arrayStart; i < source.length; i++) {
  const ch = source[i];
  if (quote) {
    if (escaped) escaped = false;
    else if (ch.charCodeAt(0) === 92) escaped = true;
    else if (ch === quote) quote = null;
    continue;
  }
  if (ch === "\"" || ch === "'" || ch === "`") quote = ch;
  else if (ch === "[") depth++;
  else if (ch === "]" && --depth === 0) { arrayEnd = i + 1; break; }
}
if (arrayEnd < 0) throw new Error("Could not safely parse the Opening Library data.");
const openings = Function("return (" + source.slice(arrayStart, arrayEnd) + ")")();
if (!Array.isArray(openings) || !openings.length) throw new Error("Opening Library is empty.");

for (const file of [".env", ".env.local", ".env.development", ".env.development.local"]) {
  try {
    const contents = await readFile(join(root, file), "utf8");
    for (const rawLine of contents.split("\n")) {
      const raw = rawLine.replace(/\r$/, "").trim();
      const normalized = raw.startsWith("export ") ? raw.slice(7) : raw;
      const equals = normalized.indexOf("=");
      if (equals < 1) continue;
      const name = normalized.slice(0, equals).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || process.env[name] !== undefined) continue;
      let value = normalized.slice(equals + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
      process.env[name] = value;
    }
  } catch {}
}
const token = process.env.LICHESS_API_TOKEN;
if (!token) throw new Error("Add LICHESS_API_TOKEN to the build environment before generating shared Opening Library catalogues.");

const outDir = join(root, "public/data/opening-practice");
const cacheDir = join(root, ".cache");
const cacheFile = join(cacheDir, "lichess-opening-explorer-all.json");
await mkdir(outDir, { recursive: true });
await mkdir(cacheDir, { recursive: true });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const DAY = 24 * 60 * 60 * 1000;
const CACHE_TTL = 30 * DAY;
let cache = {};
try { cache = JSON.parse(await readFile(cacheFile, "utf8")); } catch {}
let lastRequest = 0;
let cacheWrites = Promise.resolve();

async function persistCache() {
  cacheWrites = cacheWrites.then(async () => {
    const temporary = cacheFile + ".tmp";
    await writeFile(temporary, JSON.stringify(cache), "utf8");
    await rename(temporary, cacheFile);
  });
  return cacheWrites;
}

async function explorer(fen) {
  const cached = cache[fen];
  if (cached?.data && Date.now() - Number(cached.fetchedAt || 0) < CACHE_TTL) return cached.data;
  const wait = Math.max(0, 1200 - (Date.now() - lastRequest));
  if (wait) await sleep(wait);
  const url = new URL("https://explorer.lichess.org/lichess");
  for (const [key, value] of Object.entries({
    fen, variant: "standard", speeds: "blitz,rapid,classical", moves: "12", topGames: "0",
  })) url.searchParams.set(key, value);

  let lastError;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      lastRequest = Date.now();
      const response = await fetch(url, {
        headers: {
          Accept: "application/json",
          Authorization: "Bearer " + token,
          "User-Agent": "ZeroHeroChess opening catalogue builder (https://zeroherochess.web.app)",
        },
        signal: AbortSignal.timeout(30000),
      });
      if (response.status === 429) {
        const retryHeader = response.headers.get("Retry-After");
        const retrySeconds = Number(retryHeader);
        const retryDate = retryHeader && !Number.isFinite(retrySeconds) ? Date.parse(retryHeader) : NaN;
        const serverWaitMs = Number.isFinite(retrySeconds)
          ? retrySeconds * 1000
          : Number.isFinite(retryDate) ? retryDate - Date.now() : 0;
        const backoffMs = Math.min(10 * 60 * 1000, 60 * 1000 * (2 ** attempt));
        const waitMs = Math.max(60 * 1000, serverWaitMs, backoffMs);
        lastError = new Error("Lichess Explorer returned HTTP 429 after " + (attempt + 1) + " attempts.");
        if (attempt < 5) {
          console.warn("Lichess Explorer rate limit reached; waiting", Math.ceil(waitMs / 1000), "seconds before retrying.");
          await sleep(waitMs);
          continue;
        }
        break;
      }
      if (!response.ok) {
        const message = "Lichess Explorer returned HTTP " + response.status + " for a requested opening position.";
        if (response.status >= 500 && attempt < 3) {
          lastError = new Error(message);
          await sleep(3000 * (attempt + 1));
          continue;
        }
        throw new Error(message);
      }
      const data = await response.json();
      cache[fen] = { fetchedAt: Date.now(), data };
      await persistCache();
      return data;
    } catch (error) {
      lastError = error;
      if (attempt < 3) await sleep(2000 * (attempt + 1));
    }
  }
  throw lastError || new Error("Lichess Explorer did not return data after retries.");
}

const moveTotal = move => (Number(move?.white) || 0) + (Number(move?.draws) || 0) + (Number(move?.black) || 0);
const rankedMoves = (moves, mover) => (moves || [])
  .filter(move => move?.uci && moveTotal(move) > 0)
  .map(move => ({ ...move, ...scoreExplorerMove(move, mover) }))
  .sort((a, b) => b.practicalScore - a.practicalScore || b.total - a.total);

async function buildLines(opening, variation, key, expectedCount = 50) {
  const curatedPetrov = opening.id === "petrov" && expectedCount === 20;
  const wideSearch = expectedCount > 50;
  const searchOptions = curatedPetrov
    ? { branchPlan: [8, 2, 2, 2], maxLeaves: 96, opponentMistakeTurns: [0, 2], includeMostPopularTurns: [1, 3] }
    : wideSearch
      ? { branchPlan: [8, 2, 2, 8], maxLeaves: 400, opponentMistakeTurns: [0, 2], includeMostPopularTurns: [1, 3] }
      : { branchPlan: [2, 4, 8], maxLeaves: 64 };
  let leaves = await collectOpeningLineLeaves(variation.moves, explorer, undefined, searchOptions);
  if (leaves.length < expectedCount) {
    console.warn(opening.name + " / " + variation.name + ": widening with a balanced human-reply search.");
    const fallbackOptions = curatedPetrov
      ? { branchPlan: [8, 3, 3, 2], maxLeaves: 180, opponentMistakeTurns: [0, 2], includeMostPopularTurns: [1, 3] }
      : wideSearch
        ? { branchPlan: [8, 3, 3, 8], maxLeaves: 500, opponentMistakeTurns: [0, 2], includeMostPopularTurns: [1, 3] }
        : { branchLimit: 8, maxLeaves: 400 };
    leaves = await collectOpeningLineLeaves(variation.moves, explorer, undefined, fallbackOptions);
  }
  const unique = new Map();
  for (const leaf of leaves) {
    if (leaf.path.length !== 4) continue;
    const game = new Chess();
    game.loadPgn(variation.moves);
    let legal = true;
    for (const step of leaf.path) {
      const played = playExplorerMove(game, step.uci);
      if (!played) { legal = false; break; }
    }
    if (!legal) continue;
    const history = game.history({ verbose: true });
    const uci = history.map(move => move.from + move.to + (move.promotion || ""));
    const continuationKey = leaf.path.map(move => move.uci).join("-");
    if (unique.has(continuationKey)) continue;
    const preview = new Chess();
    preview.loadPgn(game.pgn());
    while (preview.history().length > 10) preview.undo();
    const practicalScore = leaf.path.reduce((sum, move) => sum + (Number(move.stats?.practicalScore) || 0), 0) / 4;
    const averageRating = Math.round(leaf.path.reduce((sum, move) => sum + (Number(move.stats?.performance) || 1800), 0) / 4);
    const firstStats = leaf.firstStats || leaf.path[0].stats || {};
    const opponentSteps = leaf.path.filter((move, index) => index % 2 === 0);
    const opponentMistakes = opponentSteps.filter(move => Number(move.stats?.moverWinRate) <= 0.42 && Number(move.stats?.total) >= 10).length;
    const practiceType = opponentMistakes ? "punish-mistake" :
      opponentSteps.some(move => Number(move.stats?.total) >= 30) ? "common-reply" : "human-sideline";
    unique.set(continuationKey, {
      id: "lichess-" + continuationKey,
      key: "practice-" + unique.size,
      lineKey: opening.id + ":" + key + ":" + continuationKey,
      name: practiceType === "punish-mistake" ? "Punish a common opponent mistake" :
        practiceType === "common-reply" ? "Common human reply" : "Practical human sideline",
      practiceType,
      opponentMistakes,
      moves: game.pgn(),
      previewFen: preview.fen(),
      moveText: history.map((move, index) => (index % 2 === 0 ? Math.floor(index / 2) + 1 + ". " : "") + (index % 2 === 1 ? " " : "") + move.san).join(" "),
      tactical: leaf.path.some(move => /[x+#]/.test(move.san)),
      games: Number(firstStats.total) || 0,
      averageRating,
      humanWinRate: Number.isFinite(firstStats.moverWinRate) ? firstStats.moverWinRate : null,
      practicalScore,
      personalGames: 0,
      source: "lichess-aggregate-1800",
      review: {},
      engineScore: null,
      engineDepth: 0,
      engineBestMove: null,
      description: practiceType === "punish-mistake"
        ? "A frequent human reply that scores poorly for the opponent, followed by a practical Black response selected from real-game results."
        : practiceType === "common-reply"
          ? "A common human continuation with Black's reply selected using practical game results rather than engine preference."
          : "A less common but legal human continuation, included to prepare for realistic sideline choices.",
      validatedUci: uci,
    });
  }

  const rankedLines = [...unique.values()]
    .sort((a, b) => b.practicalScore - a.practicalScore || b.games - a.games);
  let lines;
  if (curatedPetrov) {
    // Round-robin across distinct first replies so 20 exercises cover the
    // practical continuation grid instead of overfilling the first branch.
    const prefix = new Chess();
    prefix.loadPgn(variation.moves);
    const prefixLength = prefix.history({ verbose: true }).length;
    const branches = new Map();
    for (const line of rankedLines) {
      const firstReply = line.validatedUci[prefixLength];
      if (!branches.has(firstReply)) branches.set(firstReply, []);
      branches.get(firstReply).push(line);
    }
    const queues = [...branches.values()];
    lines = [];
    for (let depth = 0; lines.length < expectedCount; depth++) {
      let added = false;
      for (const queue of queues) {
        if (queue[depth] && lines.length < expectedCount) {
          lines.push(queue[depth]);
          added = true;
        }
      }
      if (!added) break;
    }
    lines.sort((a, b) => b.practicalScore - a.practicalScore || b.games - a.games);
  } else {
    lines = rankedLines.slice(0, expectedCount);
  }
  if (lines.length !== expectedCount) {
    throw new Error(opening.name + " / " + variation.name + ": only " + lines.length + " unique legal lines were found; refusing to publish fewer than " + expectedCount + ".");
  }
  for (const line of lines) {
    const game = new Chess();
    game.loadPgn(line.moves);
    const actual = game.history({ verbose: true }).map(move => move.from + move.to + (move.promotion || ""));
    if (actual.join(" ") !== line.validatedUci.join(" ")) throw new Error("Final move-by-move validation failed for " + opening.name + ".");
    delete line.validatedUci;
  }
  return lines;
}

let built = 0, skipped = 0;
for (const opening of openings) {
  const output = join(outDir, opening.id + "-all.json");
  if (process.env.FORCE_REBUILD_OPENING_CATALOGUES !== "true") {
    try {
      const old = JSON.parse(await readFile(output, "utf8"));
      const expectedVariations = opening.id === "petrov" ? 13 : 2;
      const expectedSchemaVersion = opening.id === "petrov" ? 5 : 3;
      const expectedTotalLines = opening.id === "petrov" ? 20 : 100;
      const valid = old.schemaVersion === expectedSchemaVersion && old.openingId === opening.id && old.ratingBand === "all" &&
        old.variations?.length === expectedVariations && old.variations.every(variation =>
          validateOpeningPracticeLines(variation.lines, variation.moves, opening.id === "petrov" ? Number(variation.lineCount) : 50).valid) &&
        old.variations.reduce((sum, variation) => sum + variation.lines.length, 0) === expectedTotalLines;
      if (valid) { skipped++; console.log("Verified existing catalogue:", opening.name); continue; }
      console.log("Rebuilding stale or invalid catalogue:", opening.name);
    } catch {}
  }

  let selectedCandidates;
  if (opening.id === "petrov") {
    selectedCandidates = [];
    for (const variation of PETROV_VARIATIONS) {
      const position = new Chess();
      position.loadPgn(variation.moves);
      if (position.history().length < 6 || position.turn() !== "w") {
        throw new Error("Petrov variation " + variation.key + " has an invalid or incomplete starting position.");
      }
      const stats = await explorer(position.fen());
      selectedCandidates.push({
        ...variation,
        games: moveTotal(stats),
        practicalScore: 0,
      });
    }
  } else {
    const base = new Chess();
    base.loadPgn(opening.moves);
    if (!base.history().length) throw new Error(opening.name + " has an invalid starting PGN.");
    const rootStats = await explorer(base.fen());
    const roots = rankedMoves(rootStats.moves, base.turn()).slice(0, 3);
    const candidates = [];
    for (const rootMove of roots) {
      const afterRoot = new Chess(base.fen());
      if (!playExplorerMove(afterRoot, rootMove.uci)) continue;
      const replies = await explorer(afterRoot.fen());
      for (const reply of rankedMoves(replies.moves, afterRoot.turn()).slice(0, 4)) {
        const position = new Chess();
        position.loadPgn(opening.moves);
        if (!playExplorerMove(position, rootMove.uci) || !playExplorerMove(position, reply.uci)) continue;
        const moves = position.pgn();
        if (candidates.some(candidate => candidate.moves === moves)) continue;
        candidates.push({
          key: String(candidates.length),
          name: opening.name + " · " + rootMove.san + " " + reply.san,
          moves,
          games: rootMove.total,
          practicalScore: (rootMove.practicalScore + reply.practicalScore) / 2,
          lineCount: 50,
          description: "A distinct variation selected from shared human-game frequency and results.",
        });
      }
    }
    candidates.sort((a, b) => b.practicalScore - a.practicalScore || b.games - a.games);
    if (candidates.length < 2) throw new Error(opening.name + ": Lichess did not provide two distinct legal variations.");
    selectedCandidates = candidates.slice(0, 2);
  }

  const variations = [];
  for (const candidate of selectedCandidates) {
    const expectedCount = Number(candidate.lineCount) || 50;
    const lines = await buildLines(opening, candidate, candidate.key, expectedCount);
    const validation = validateOpeningPracticeLines(lines, candidate.moves, expectedCount);
    if (!validation.valid) {
      throw new Error(opening.name + " / " + candidate.name + ": generated catalogue failed legal-line validation: " + validation.reason);
    }
    variations.push({ ...candidate, lines: validation.lines });
  }
  const expectedVariationCount = opening.id === "petrov" ? 13 : 2;
  if (variations.length !== expectedVariationCount || variations.some(variation =>
    variation.lines.length !== (opening.id === "petrov" ? Number(variation.lineCount) : 50)) ||
    (opening.id === "petrov" && variations.reduce((sum, variation) => sum + variation.lines.length, 0) !== 20)) {
    throw new Error(opening.name + ": final catalogue validation failed.");
  }
  const catalogue = {
    // Only the Petrov catalogue changes shape; leave unrelated catalogues on schema 3.
    schemaVersion: opening.id === "petrov" ? 5 : 3,
    openingId: opening.id,
    openingName: opening.name,
    ratingBand: "all",
    source: "Lichess aggregate Opening Explorer",
    generatedAt: new Date().toISOString(),
    validation: {
      variations: variations.length,
      legalLines: variations.reduce((sum, variation) => sum + variation.lines.length, 0),
      uniqueLineKeys: variations.reduce((sum, variation) => sum + new Set(variation.lines.map(line => line.lineKey)).size, 0),
    },
    variations,
  };
  await writeFile(output, JSON.stringify(catalogue, null, 2) + "\n", "utf8");
  built++;
  console.log("Built " + opening.name + ": " + variations.length + " variations and " + variations.reduce((sum, variation) => sum + variation.lines.length, 0) + " verified exercises total.");
}
await persistCache();
console.log("Shared opening catalogue build complete. Built:", built, "verified existing:", skipped, "total:", openings.length);
