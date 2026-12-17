import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Stockfish browser assets are prepared by scripts/copy-stockfish.mjs
// through the predev/prebuild npm lifecycle hooks. Keep one source of truth
// so Vite does not try to copy the incompatible full-engine filenames.
export default defineConfig({
  plugins: [react()]
});
