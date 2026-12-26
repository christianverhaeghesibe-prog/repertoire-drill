import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Chess } from "chess.js";

const output = join(process.cwd(), "public/data/opening-practice/petrov-damiano-1800.json");

// Lichess now requires authentication for Opening Explorer requests.
// Read local StackBlitz env files because Vite does not automatically expose
// server-side variables to this standalone Node build script.
for (const file of [".env", ".env.local", ".env.development", ".env.development.local"]) {
  try {
    const source = await readFile(join(process.cwd(), file), "utf8");
    for (const raw of source.split(/\\r?\\n/)) {
      const match = raw.match(/^\\s*(?:export\\s+)?([A-Za-z_][A-Za-z0-9_]*)\\s*=\\s*(.*?)\\s*$/);
      if (!match || process.env[match[1]] !== undefined) continue;
      let value = match[2];
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
      process.env[match[1]] = value;
    }
  } catch {}
}
const token = process.env.LICHESS_API_TOKEN;
if (!token) {
  throw new Error("Lichess now requires an authenticated token for Opening Explorer. Add LICHESS_API_TOKEN=your_token to the project's .env.local file, then restart StackBlitz.");
}
const basePgn = "1. e4 e5 2. Nf3 Nf6 3. Nxe5 Nxe4";
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const countGames = move => (Number(move?.white) || 0) + (Number(move?.draws) || 0) + (Number(move?.black) || 0);

async function existingCatalogueIsValid() {
  try {
    const data = JSON.parse(await readFile(output, "utf8"));
    return Array.isArray(data.lines) && data.lines.length === 50 &&
      data.lines.every(line => {
        try { const game = new Chess(); game.loadPgn(line.moves); return game.history().length > 0; }
        catch { return false; }
      });
  } catch { return false; }
}

if (await existingCatalogueIsValid() && process.env.FORCE_REBUILD_PETROV_CATALOGUE !== "true") {
  console.log("Using the existing verified Petrov–Damiano catalogue (50 legal lines).");
  process.exit(0);
}

const base = new Chess();
base.loadPgn(basePgn);
const prefix = base.history({ verbose: true }).map(move => move.from + move.to + (move.promotion || ""));
if (prefix.length !== 6) throw new Error("Petrov–Damiano starting sequence failed validation.");

async function explorer(fen) {
  const url = new URL("https://explorer.lichess.org/lichess");
  url.searchParams.set("fen", fen);
  url.searchParams.set("variant", "standard");
  url.searchParams.set("ratings", "1800");
  url.searchParams.set("speeds", "blitz,rapid,classical");
  url.searchParams.set("moves", "8");
  url.searchParams.set("topGames", "0");
  let lastError;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { Accept: "application/json", Authorization: "Bearer " + token, "User-Agent": "ZeroHeroChess opening catalogue builder" },
        signal: AbortSignal.timeout(15000)
      });
      if (response.ok) return await response.json();
      const retry = Math.max(1000, (Number(response.headers.get("Retry-After")) || 2) * 1000);
      if (response.status !== 429 && response.status < 500) {
        throw new Error(response.status === 401 ? "Lichess rejected LICHESS_API_TOKEN (HTTP 401). Check that .env.local contains the current, valid token under the exact name LICHESS_API_TOKEN, with no extra spaces or quotes, then restart StackBlitz." : "Lichess Explorer returned HTTP " + response.status + ".");
      }
      lastError = new Error("Lichess Explorer is temporarily rate-limiting catalogue generation.");
      if (attempt < 4) await sleep(Math.min(retry, 15000) * (attempt > 0 ? attempt : 1));
    } catch (error) {
      lastError = error;
      if (attempt < 4) await sleep(1000 * (attempt + 1));
    }
  }
  throw lastError || new Error("Lichess Explorer did not return opening statistics.");
}

const queue = [{ fen: base.fen(), path: [], firstStats: null }];
const leaves = [];
for (let depth = 0; depth < 4 && queue.length; depth++) {
  const next = [];
  for (const node of queue) {
    const data = await explorer(node.fen);
    const mover = new Chess(node.fen).turn();
    const candidates = (data.moves || [])
      .filter(move => move?.uci && countGames(move) > 0)
      .map(move => {
        const total = countGames(move);
        const wins = Number(mover === "w" ? move.white : move.black) || 0;
        const draws = Number(move.draws) || 0;
        const performance = Number(move.performance) || Number(move.averageOpponentRating) || 1800;
        const winRate = total ? (wins + draws / 2) / total : 0.5;
        const fit = Math.max(-1, Math.min(1, (performance - 1800) / 400));
        return { ...move, total, performance, winRate, score: Math.log1p(total) * 2.5 + fit * 0.7 + (winRate - 0.5) * 1.2 };
      })
      .sort((a, b) => b.score - a.score || b.total - a.total)
      .slice(0, 3);

    for (const candidate of candidates) {
      const position = new Chess(node.fen);
      const played = position.move({
        from: candidate.uci.slice(0, 2),
        to: candidate.uci.slice(2, 4),
        promotion: candidate.uci[4] || "q"
      });
      if (!played) continue;
      const step = {
        uci: played.from + played.to + (played.promotion || ""),
        san: played.san,
        stats: { total: candidate.total, performance: candidate.performance, winRate: candidate.winRate, score: candidate.score }
      };
      const path = [...node.path, step];
      if (depth === 3) leaves.push({ path, firstStats: node.firstStats || step.stats });
      else next.push({ fen: position.fen(), path, firstStats: node.firstStats || step.stats });
    }
    await sleep(1200);
  }
  queue.splice(0, queue.length, ...next);
}

const unique = new Map();
for (const leaf of leaves) {
  const game = new Chess();
  let legal = true;
  for (const uci of [...prefix, ...leaf.path.map(move => move.uci)]) {
    const move = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || "q" });
    if (!move) { legal = false; break; }
  }
  if (!legal) continue;
  const history = game.history({ verbose: true });
  const moveUci = history.map(move => move.from + move.to + (move.promotion || ""));
  const lineKey = "petrov:0:" + leaf.path.map(move => move.uci).join("-");
  if (unique.has(lineKey)) continue;
  const preview = new Chess();
  for (const move of history.slice(0, 10)) preview.move({ from: move.from, to: move.to, promotion: move.promotion || "q" });
  const humanWinRate = leaf.path.reduce((sum, move) => sum + move.stats.winRate, 0) / leaf.path.length;
  const averageRating = Math.round(leaf.path.reduce((sum, move) => sum + move.stats.performance, 0) / leaf.path.length);
  const practicalScore = leaf.path.reduce((sum, move) => sum + Math.log1p(move.stats.total), 0) / leaf.path.length + (humanWinRate - 0.5) * 1.2;
  const tactical = leaf.path.some(move => /[x+#]/.test(move.san));
  unique.set(lineKey, {
    id: "lichess-" + leaf.path.map(move => move.uci).join("-"),
    key: "practice-" + unique.size,
    lineKey,
    name: tactical ? "Practical line · tactical idea" : "Practical human continuation",
    moves: game.pgn(),
    previewFen: preview.fen(),
    moveText: history.map((move, i) => (i % 2 === 0 ? Math.floor(i / 2) + 1 + ". " : "") + (i % 2 === 1 ? " " : "") + move.san).join(" "),
    tactical,
    games: leaf.firstStats.total,
    averageRating,
    humanWinRate,
    practicalScore,
    personalGames: 0,
    source: "lichess-aggregate-1800",
    review: {},
    engineScore: null,
    engineDepth: 0,
    engineBestMove: null,
    description: "A legal continuation selected from aggregate human games in the Lichess 1800 rating band. Popularity and engine strength are kept separate.",
    validatedUci: moveUci
  });
}

const lines = [...unique.values()]
  .sort((a, b) => b.practicalScore - a.practicalScore || b.games - a.games)
  .slice(0, 50);

if (lines.length !== 50) {
  throw new Error("Only " + lines.length + " unique legal continuations were found; refusing to publish an incomplete 50-line catalogue.");
}
for (const line of lines) {
  const game = new Chess();
  game.loadPgn(line.moves);
  const actual = game.history({ verbose: true }).map(move => move.from + move.to + (move.promotion || ""));
  if (actual.join(" ") !== line.validatedUci.join(" ")) throw new Error("A saved line failed its final move-by-move validation.");
  delete line.validatedUci;
}

const catalogue = {
  schemaVersion: 1,
  openingId: "petrov",
  variationKey: "0",
  variationName: "Damiano Variation",
  ratingBand: "1800",
  source: "Lichess aggregate opening explorer",
  generatedAt: new Date().toISOString(),
  validation: { legalLines: lines.length, uniqueLines: new Set(lines.map(line => line.lineKey)).size, prefixMoves: prefix.length },
  lines
};
await mkdir(dirname(output), { recursive: true });
await writeFile(output, JSON.stringify(catalogue, null, 2) + "\n", "utf8");
console.log("Built and legally validated " + lines.length + " shared Petrov–Damiano practice lines.");
