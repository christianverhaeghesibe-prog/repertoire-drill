import { defineConfig, loadEnv } from "vite";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import lichessPuzzleHandler from "./api/lichess-puzzle.js";

// Use the same server-side token-protected puzzle endpoint in development
// and production. The token is never included in the browser bundle.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  if (env.LICHESS_API_TOKEN) process.env.LICHESS_API_TOKEN = env.LICHESS_API_TOKEN;
  return {
    build: {
      // Publish source maps so production ReferenceErrors map back to original source files.
      sourcemap: true,
    },
    plugins: [
      react(),
      {
        name: "zerohero-lichess-puzzle-api",
        configureServer(server) {
          // Serve the prepared catalogue explicitly in StackBlitz dev mode.
          // This avoids the SPA fallback returning index.html for a missing
          // or not-yet-indexed public JSON asset.
          server.middlewares.use(async (req, res, next) => {
            const pathname = (req.url || "").split("?")[0];
            if (pathname === "/data/opening-practice/petrov-damiano-1800.json" && (req.method === "GET" || req.method === "HEAD")) {
              try {
                const json = await readFile(resolve(process.cwd(), "public/data/opening-practice/petrov-damiano-1800.json"), "utf8");
                JSON.parse(json);
                res.statusCode = 200;
                res.setHeader("Content-Type", "application/json; charset=utf-8");
                res.setHeader("Cache-Control", "no-store");
                res.end(req.method === "HEAD" ? undefined : json);
                return;
              } catch (error) {
                if (error?.code !== "ENOENT") {
                  res.statusCode = 500;
                  res.setHeader("Content-Type", "application/json; charset=utf-8");
                  res.end(JSON.stringify({ error: "The prepared Petrov–Damiano catalogue could not be read." }));
                  return;
                }
              }
            }
            if (!pathname.startsWith("/api/lichess-puzzle")) return next();
            return lichessPuzzleHandler(req, res);
          });
        }
      }
    ]
  };
});