import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

function copyStockfishAssets() {
  const source = resolve(process.cwd(), "node_modules/stockfish/bin");
  const packageRoot = resolve(process.cwd(), "node_modules/stockfish");
  const destination = resolve(process.cwd(), "public/engine");
  const files = ["stockfish-19-lite-single.js", "stockfish-19-lite-single.wasm", "Copying.txt"];
  mkdirSync(destination, { recursive: true });
  for (const file of files) {
    const from = file === "Copying.txt" ? resolve(packageRoot, file) : resolve(source, file);
    if (!existsSync(from)) throw new Error("Stockfish 19 asset missing: " + from);
    copyFileSync(from, resolve(destination, file));
  }
}

export default defineConfig({
  plugins: [
    react(),
    {
      name: "copy-stockfish-19-wasm",
      buildStart() {
        copyStockfishAssets();
      },
      configureServer() {
        copyStockfishAssets();
      }
    }
  ]
});
