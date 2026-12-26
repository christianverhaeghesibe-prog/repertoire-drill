const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};
const allowedThemes = new Set([
  "mix","opening","middlegame","endgame","rookEndgame","bishopEndgame","pawnEndgame","knightEndgame","queenEndgame","queenRookEndgame",
  "advancedPawn","attackingF2F7","capturingDefender","discoveredAttack","doubleCheck","exposedKing","fork","hangingPiece","kingsideAttack","pin","queensideAttack","sacrifice","skewer","trappedPiece",
  "attraction","clearance","collinearMove","discoveredCheck","defensiveMove","deflection","interference","intermezzo","quietMove","xRayAttack","zugzwang",
  "mate","mateIn1","mateIn2","mateIn3","mateIn4","mateIn5","anastasiaMate","arabianMate","backRankMate","balestraMate","blindSwineMate","bodenMate","cornerMate","doubleBishopMate","dovetailMate","epauletteMate","hookMate","killBoxMate","pillsburysMate","morphysMate","operaMate","swallowstailMate","triangleMate","vukovicMate","smotheredMate",
  "castling","enPassant","promotion","underPromotion","equality","advantage","crushing","oneMove","short","long","veryLong","master","masterVsMaster","superGM"
]);
const json = (body: unknown, status = 200, extra: Record<string,string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "GET") return json({ error: "Method not allowed." }, 405, { Allow: "GET, OPTIONS" });
  const url = new URL(req.url);
  const mode = url.searchParams.get("mode") || "next";
  const angle = url.searchParams.get("angle") || "mix";
  const difficulty = url.searchParams.get("difficulty") || "normal";
  if (!["next", "storm", "daily"].includes(mode)) return json({ error: "Unsupported puzzle feed." }, 400);
  if (mode === "next" && !allowedThemes.has(angle)) return json({ error: "That tactical theme is not supported by the puzzle library." }, 400);
  if (["next", "storm"].includes(mode) && !["easiest", "easier", "normal", "harder", "hardest"].includes(difficulty)) return json({ error: "Invalid puzzle difficulty." }, 400);
  const token = Deno.env.get("LICHESS_API_TOKEN");
  if (!token && mode !== "daily") return json({ error: "The ZeroHero puzzle service is not configured yet. The site administrator must configure its puzzle data connection." }, 503);
  const upstream = new URL(mode === "storm" ? "https://lichess.org/api/puzzle/batch/mix" : mode === "daily" ? "https://lichess.org/api/puzzle/daily" : "https://lichess.org/api/puzzle/next");
  if (mode === "storm") {
    upstream.searchParams.set("nb", "50");
    upstream.searchParams.set("difficulty", difficulty);
  } else if (mode === "next") {
    upstream.searchParams.set("angle", angle);
    upstream.searchParams.set("difficulty", difficulty);
  }
  const requestKey = url.searchParams.get("_");
  if (requestKey) upstream.searchParams.set("_", requestKey);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), mode === "storm" ? 20000 : 10000);
  try {
    const response = await fetch(upstream, {
      headers: { Accept: "application/json", ...(token ? { Authorization: "Bearer " + token } : {}), "User-Agent": "ZeroHeroChess" },
      signal: controller.signal,
    });
    const raw = await response.text();
    if (!response.ok) {
      if (response.status === 429) return json({ error: "Puzzle requests are temporarily limited. Please wait before loading another puzzle." }, 429, { "Retry-After": response.headers.get("Retry-After") || "60" });
      if (response.status === 401 || response.status === 403) return json({ error: "The puzzle data connection is unavailable or missing permission." }, 502);
      return json({ error: "The puzzle service could not provide a puzzle right now. Please try again shortly." }, 502);
    }
    let data: any;
    try { data = JSON.parse(raw); } catch { return json({ error: "The puzzle service returned an unreadable response." }, 502); }
    if (mode === "storm") {
      const puzzles = Array.isArray(data?.puzzles) ? data.puzzles.filter((item: any) => {
        const p = item?.puzzle;
        const hasGameHistory = typeof item?.game?.pgn === "string" && Number.isInteger(p?.initialPly) && p.initialPly >= 0;
        const hasPositionFallback = typeof p?.fen === "string" && typeof p?.lastMove === "string";
        return !!p?.id && Array.isArray(p.solution) && p.solution.length > 0 && Number.isFinite(Number(p.rating)) && Number(p.rating) > 0 && (hasGameHistory || hasPositionFallback);
      }) : [];
      if (!puzzles.length) return json({ error: "The puzzle service returned no complete puzzles. Please try again." }, 502);
      return json({ puzzles, glicko: data?.glicko || null });
    }
    const hasLegacyPosition = typeof data?.puzzle?.fen === "string" && typeof data?.puzzle?.lastMove === "string";
    const hasStandardLichessPosition = typeof data?.game?.pgn === "string" && Number.isInteger(data?.puzzle?.initialPly) && data.puzzle.initialPly >= 0;
    if (!data?.puzzle?.id || !Array.isArray(data.puzzle.solution) || !data.puzzle.solution.length || (!hasLegacyPosition && !hasStandardLichessPosition)) {
      return json({ error: "The puzzle service sent a puzzle without a usable position. Please try another puzzle." }, 502);
    }
    return json(data);
  } catch (error) {
    return json({ error: error?.name === "AbortError" ? "The puzzle service timed out. Please try again." : "Could not connect to the puzzle service." }, 502);
  } finally {
    clearTimeout(timeout);
  }
});
