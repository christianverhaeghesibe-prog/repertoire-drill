import { copyFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const sourceDir = resolve("node_modules/stockfish/bin");
const targetDir = resolve("public/engine");
const files = [
  "stockfish-19-lite-single.js",
  "stockfish-19-lite-single.wasm"
];

mkdirSync(targetDir, { recursive: true });
for (const file of files) {
  const source = resolve(sourceDir, file);
  const target = resolve(targetDir, file);
  if (!existsSync(source)) {
    throw new Error("Stockfish asset missing: " + source + ". Ensure the stockfish dependency is installed.");
  }
  copyFileSync(source, target);
}
console.log("Prepared Stockfish 19 lite single-threaded browser engine assets.");
