import { existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import { validateLichessCsvPuzzle } from "../src/puzzle-library-logic.js";

const DATASET_VERSION = process.env.LICHESS_PUZZLE_DATASET_VERSION || "lichess-puzzle-2026-12";
const DATABASE_URL = process.env.SUPABASE_DB_URL;
const DATASET_PATH = process.argv[2] || "/tmp/lichess_db_puzzle.csv.zst";
const BATCH_SIZE = Math.max(100, Math.min(2000, Number(process.env.PUZZLE_IMPORT_BATCH_SIZE) || 1000));
const DATASET_URL = "https://database.lichess.org/lichess_db_puzzle.csv.zst";

function parseCsvLine(line) {
  const cells = []; let value = ""; let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { value += '"'; i += 1; }
      else quoted = !quoted;
    } else if (ch === "," && !quoted) { cells.push(value); value = ""; }
    else value += ch;
  }
  cells.push(value);
  return cells;
}

async function main() {
  if (!DATABASE_URL) throw new Error("SUPABASE_DB_URL is required. Set it to the Supabase PostgreSQL connection string.");
  const { Client } = await import("pg");
  const client = new Client({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false }, statement_timeout: 120000 });
  await client.connect();
  try {
    const existing = await client.query("select 1 from public.lichess_puzzle_imports where dataset_version=$1 limit 1", [DATASET_VERSION]);
    if (existing.rowCount && process.env.FORCE_PUZZLE_IMPORT !== "1") {
      process.stdout.write("Dataset version "+DATASET_VERSION+" is already imported; skipping the download. Set FORCE_PUZZLE_IMPORT=1 to rebuild it.\n");
      await client.end();
      return;
    }
  } catch (error) {
    await client.end();
    throw new Error("The puzzle-library migration must be applied before importing: "+error.message);
  }
  if (!existsSync(DATASET_PATH)) {
    process.stdout.write("Downloading the official Lichess CC0 puzzle database…\n");
    const curl = spawn("curl", ["--fail","--location","--retry","5","--retry-all-errors","--output",DATASET_PATH,DATASET_URL], { stdio: "inherit" });
    const [curlCode] = await once(curl, "close");
    if (curlCode !== 0) { await client.end(); throw new Error("Could not download the official Lichess puzzle database."); }
  }
  let imported = 0, rejected = 0, batch = [];
  const zstd = spawn("zstd", ["-dc", DATASET_PATH], { stdio: ["ignore", "pipe", "inherit"] });
  const zstdClosed = once(zstd, "close");
  const input = createInterface({ input: zstd.stdout, crlfDelay: Infinity });
  const insertBatch = async () => {
    if (!batch.length) return;
    const columns = ["id","fen","side_to_move","solution","rating","rating_deviation","popularity","nb_plays","themes","endgame_types","game_url","opening_tags"];
    const values = []; const params = [];
    for (const row of batch) {
      const base = params.length;
      params.push(row.id,row.fen,row.side_to_move,row.solution,row.rating,row.rating_deviation,row.popularity,row.nb_plays,row.themes,row.endgame_types,row.game_url,row.opening_tags);
      values.push("(" + columns.map((_,i)=>"$"+(base+i+1)).join(",") + ",random())");
    }
    await client.query(
      "insert into public.lichess_puzzles ("+columns.join(",")+",selection_key) values "+values.join(",")+
      " on conflict (id) do update set fen=excluded.fen,side_to_move=excluded.side_to_move,solution=excluded.solution,rating=excluded.rating,rating_deviation=excluded.rating_deviation,popularity=excluded.popularity,nb_plays=excluded.nb_plays,themes=excluded.themes,endgame_types=excluded.endgame_types,game_url=excluded.game_url,opening_tags=excluded.opening_tags,selection_key=random()",
      params
    );
    imported += batch.length; batch = [];
    if (imported % 100000 < BATCH_SIZE) process.stdout.write("Imported "+imported+" verified puzzles; rejected "+rejected+"\n");
  };
  try {
    let first = true;
    for await (const line of input) {
      if (first) { first = false; if (line.startsWith("PuzzleId,")) continue; }
      try {
        const row = validateLichessCsvPuzzle(parseCsvLine(line));
        batch.push(row);
        if (batch.length >= BATCH_SIZE) await insertBatch();
      } catch { rejected += 1; }
    }
    await insertBatch();
    const [exitCode] = await zstdClosed;
    if (exitCode !== 0) throw new Error("Zstandard decompression failed; the import is incomplete.");
    await client.query("analyze public.lichess_puzzles");
    await client.query(
      "insert into public.lichess_puzzle_imports(dataset_version,imported_rows,rejected_rows,completed_at) values($1,$2,$3,now()) on conflict(dataset_version) do update set imported_rows=excluded.imported_rows,rejected_rows=excluded.rejected_rows,completed_at=now()",
      [DATASET_VERSION, imported, rejected]
    );
    const result = await client.query("select count(*)::bigint as total from public.lichess_puzzles");
    process.stdout.write("Import complete. Verified rows in this run: "+imported+"; rejected: "+rejected+"; database total: "+result.rows[0].total+"\n");
  } finally {
    input.close(); zstd.kill(); await client.end();
  }
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  main().catch(error => { console.error(error); process.exitCode = 1; });
}
export { parseCsvLine };
