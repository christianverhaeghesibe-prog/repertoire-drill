const ALLOWED_THEMES = new Set([
  "mix","opening","middlegame","endgame","rookEndgame","bishopEndgame","pawnEndgame","knightEndgame","queenEndgame","queenRookEndgame",
  "advancedPawn","attackingF2F7","capturingDefender","discoveredAttack","doubleCheck","exposedKing","fork","hangingPiece","kingsideAttack","pin","queensideAttack","sacrifice","skewer","trappedPiece",
  "attraction","clearance","collinearMove","discoveredCheck","defensiveMove","deflection","interference","intermezzo","quietMove","xRayAttack","zugzwang",
  "mate","mateIn1","mateIn2","mateIn3","mateIn4","mateIn5","anastasiaMate","arabianMate","backRankMate","balestraMate","blindSwineMate","bodenMate","cornerMate","doubleBishopMate","dovetailMate","epauletteMate","hookMate","killBoxMate","pillsburysMate","morphysMate","operaMate","swallowstailMate","triangleMate","vukovicMate","smotheredMate",
  "castling","enPassant","promotion","underPromotion","equality","advantage","crushing","oneMove","short","long","veryLong","master","masterVsMaster","superGM"
]);
function send(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  for (const [key, value] of Object.entries(headers)) res.setHeader(key, value);
  res.end(JSON.stringify(body));
}
export default async function handler(req, res) {
  if (req.method !== "GET") return send(res, 405, { error: "Method not allowed." }, { Allow: "GET" });
  const url = new URL(req.url || "/", "http://localhost");
  const mode = url.searchParams.get("mode") || "next";
  const angle = url.searchParams.get("angle") || "mix";
  const difficulty = url.searchParams.get("difficulty") || "normal";
  if (!["next", "storm", "daily"].includes(mode)) return send(res, 400, { error: "Unsupported puzzle feed." });
  if (mode === "next" && !ALLOWED_THEMES.has(angle)) return send(res, 400, { error: "That tactical theme is not supported by the puzzle library." });
  if (["next", "storm"].includes(mode) && !["easiest", "easier", "normal", "harder", "hardest"].includes(difficulty)) return send(res, 400, { error: "Invalid puzzle difficulty." });
  const token = process.env.LICHESS_API_TOKEN;
  if (!token && mode !== "daily") return send(res, 503, { error: "The ZeroHero puzzle service is not configured yet. The site administrator must configure its puzzle data connection." });
  const upstream = new URL(mode === "storm" ? "https://lichess.org/api/puzzle/batch/mix" : mode === "daily" ? "https://lichess.org/api/puzzle/daily" : "https://lichess.org/api/puzzle/next");
  if (mode === "storm") {
    // Request a progressively harder batch as the run score increases. The batch
    // endpoint supports both difficulty and up to 50 puzzles per request.
    upstream.searchParams.set("nb", "50");
    upstream.searchParams.set("difficulty", difficulty);
  } else if (mode === "next") {
    upstream.searchParams.set("angle", angle);
    upstream.searchParams.set("difficulty", difficulty);
  }
  // Forward a unique request key so stale intermediary responses are not reused.
  const requestKey = url.searchParams.get("_");
  if (requestKey) upstream.searchParams.set("_", requestKey);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), mode === "storm" ? 20000 : 10000);
  try {
    const response = await fetch(upstream, {
      headers: { Accept: "application/json", ...(token ? { Authorization: "Bearer " + token } : {}), "User-Agent": "ZeroHeroChess (https://repertoire-drill.vercel.app)" },
      signal: controller.signal,
      cache: "no-store"
    });
    const text = await response.text();
    if (!response.ok) {
      if (response.status === 429) return send(res, 429, { error: "Puzzle requests are temporarily limited. Please wait before loading another puzzle." }, { "Retry-After": response.headers.get("Retry-After") || "60" });
      if (response.status === 401 || response.status === 403) return send(res, 502, { error: "The puzzle data connection is unavailable or missing permission." });
      return send(res, 502, { error: "The puzzle service could not provide a puzzle right now. Please try again shortly." });
    }
    let data;
    try { data = JSON.parse(text); } catch { return send(res, 502, { error: "The puzzle service returned an unreadable response." }); }
    if (mode === "storm") {
      const puzzles = Array.isArray(data?.puzzles) ? data.puzzles.filter(item => {
        const p = item?.puzzle;
        const hasGameHistory = typeof item?.game?.pgn === "string" &&
          Number.isInteger(p?.initialPly) && p.initialPly >= 0;
        const hasPositionFallback = typeof p?.fen === "string" &&
          typeof p?.lastMove === "string";
        return !!p?.id && Array.isArray(p.solution) && p.solution.length > 0 &&
          Number.isFinite(Number(p.rating)) && Number(p.rating) > 0 &&
          (hasGameHistory || hasPositionFallback);
      }) : [];
      if (!puzzles.length) return send(res, 502, { error: "The puzzle service returned no complete puzzles. Please try again." });
      return send(res, 200, { puzzles, glicko: data?.glicko || null });
    }
    const hasLegacyPosition = typeof data?.puzzle?.fen === "string" && typeof data?.puzzle?.lastMove === "string";
    const hasStandardLichessPosition = typeof data?.game?.pgn === "string" && Number.isInteger(data?.puzzle?.initialPly) && data.puzzle.initialPly >= 0;
    if (!data?.puzzle?.id || !Array.isArray(data.puzzle.solution) || !data.puzzle.solution.length || (!hasLegacyPosition && !hasStandardLichessPosition)) {
      return send(res, 502, { error: "The puzzle service sent a puzzle without a usable position. Please try another puzzle." });
    }
    return send(res, 200, data);
  } catch (error) {
    return send(res, 502, { error: error?.name === "AbortError" ? "The puzzle service timed out. Please try again." : "Could not connect to the puzzle service." });
  } finally {
    clearTimeout(timeout);
  }
}