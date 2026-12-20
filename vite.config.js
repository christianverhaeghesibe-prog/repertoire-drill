import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import lichessPuzzleHandler from "./api/lichess-puzzle.js";

// Use the same server-side token-protected puzzle endpoint in development
// and production. The token is never included in the browser bundle.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  if (env.LICHESS_API_TOKEN) process.env.LICHESS_API_TOKEN = env.LICHESS_API_TOKEN;
  return {
    plugins: [
      react(),
      {
        name: "zerohero-lichess-puzzle-api",
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            if (!req.url?.startsWith("/api/lichess-puzzle")) return next();
            return lichessPuzzleHandler(req, res);
          });
        }
      }
    ]
  };
});