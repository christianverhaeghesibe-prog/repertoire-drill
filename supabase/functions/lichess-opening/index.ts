const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};
const freshMs = 6 * 60 * 60 * 1000;
const staleMs = 7 * 24 * 60 * 60 * 1000;
const cache = new Map<string, { savedAt: number; data: any }>();
const inFlight = new Map<string, Promise<any>>();
const json = (body: unknown, status = 200, cacheControl = "no-store", extra: Record<string,string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": cacheControl, ...extra } });
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "GET") return json({ error: "Method not allowed." }, 405, "no-store", { Allow: "GET, OPTIONS" });
  const params = new URL(req.url).searchParams;
  const fen = String(params.get("fen") || "").slice(0, 200).trim();
  if (!fen) return json({ error: "A chess position is required." }, 400);
  const player = String(params.get("player") || "").trim().slice(0, 40);
  const color = params.get("color") === "black" ? "black" : "white";
  const catalogueMode = params.get("catalogue") === "true";
  const forceMasters = params.get("source") === "masters";
  const token = Deno.env.get("LICHESS_API_TOKEN");
  if (!token) return json({ error: "The Lichess API token is not configured on the server." }, 503);
  const key = [fen, player, color, "1800", "standard", catalogueMode ? "catalogue" : "normal", forceMasters ? "masters" : "default"].join("|");
  const cached = cache.get(key);
  if (cached && Date.now() - cached.savedAt < freshMs) return json({ ...cached.data, cached: true }, 200, "public, s-maxage=21600, stale-while-revalidate=86400");
  let request = inFlight.get(key);
  if (!request) {
    request = (async () => {
      const endpoint = forceMasters ? "masters" : player ? "player" : "lichess";
      const upstreamUrl = new URL("https://explorer.lichess.org/" + endpoint);
      upstreamUrl.searchParams.set("fen", fen);
      upstreamUrl.searchParams.set("variant", "standard");
      upstreamUrl.searchParams.set("moves", "8");
      upstreamUrl.searchParams.set("topGames", "0");
      if (player) {
        upstreamUrl.searchParams.set("player", player);
        upstreamUrl.searchParams.set("color", color);
        upstreamUrl.searchParams.set("recentGames", "0");
      } else if (endpoint === "lichess") {
        upstreamUrl.searchParams.set("ratings", "1800");
        upstreamUrl.searchParams.set("speeds", "blitz,rapid,classical");
      }
      let lastStatus = 502;
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          const upstream = await fetch(upstreamUrl, {
            headers: { Accept: "application/json", Authorization: "Bearer " + token },
            signal: AbortSignal.timeout(12000),
          });
          if (upstream.ok) {
            let body = await upstream.json();
            let source = player ? "player" : forceMasters ? "lichess-masters" : "lichess-1800";
            // Rare opening branches can have too few 1800-band replies to build
            // a complete 50-line set. In catalogue mode only, supplement those
            // positions from Lichess Masters rather than inventing continuations.
            if (catalogueMode && !forceMasters && !player && (body.moves || []).filter((move: any) =>
              (Number(move.white) || 0) + (Number(move.draws) || 0) + (Number(move.black) || 0) > 0
            ).length < 3) {
              try {
                const mastersUrl = new URL("https://explorer.lichess.org/masters");
                mastersUrl.searchParams.set("fen", fen);
                mastersUrl.searchParams.set("variant", "standard");
                mastersUrl.searchParams.set("moves", "8");
                mastersUrl.searchParams.set("topGames", "0");
                const masters = await fetch(mastersUrl, {
                  headers: { Accept: "application/json", Authorization: "Bearer " + token },
                  signal: AbortSignal.timeout(12000),
                });
                if (masters.ok) {
                  const masterBody = await masters.json();
                  if (Array.isArray(masterBody.moves) && masterBody.moves.length >= 3) {
                    body = masterBody;
                    source = "lichess-masters-fallback";
                  }
                }
              } catch {
                // Keep the usable 1800-band data if the Masters fallback is unavailable.
              }
            }
            const data = { ...body, source, ratingBracket: source === "lichess-1800" ? "1800" : null, player: player || null };
            cache.set(key, { savedAt: Date.now(), data });
            return data;
          }
          lastStatus = upstream.status;
          if (upstream.status === 429) throw Object.assign(new Error("Lichess is rate-limiting opening statistics."), { status: 429, retryAfter: Number(upstream.headers.get("Retry-After")) || 60 });
          if (upstream.status < 500) throw Object.assign(new Error(upstream.status === 401 || upstream.status === 403 ? "Lichess rejected the configured API token." : "Lichess could not provide opening statistics."), { status: upstream.status });
          if (attempt < 3) await sleep(900 * (2 ** attempt));
        } catch (error: any) {
          if (error.status) throw error;
          if (attempt === 3) throw error;
          await sleep(700 * (2 ** attempt));
        }
      }
      throw Object.assign(new Error("Lichess is rate-limiting opening statistics."), { status: lastStatus });
    })();
    inFlight.set(key, request);
  }
  try {
    const data = await request;
    return json(data, 200, "public, s-maxage=21600, stale-while-revalidate=86400");
  } catch (error: any) {
    const stale = cache.get(key);
    if (stale && Date.now() - stale.savedAt < staleMs) return json({ ...stale.data, cached: true, stale: true }, 200, "public, s-maxage=300, stale-while-revalidate=3600");
    const status = error.status === 429 ? 429 : error.status === 401 || error.status === 403 ? 502 : 503;
    return json({
      error: status === 502 ? "Lichess rejected the configured API token. Check its API access." :
        status === 429 ? "Lichess asked ZeroHeroChess to wait before requesting more opening statistics." :
        "Lichess opening statistics are temporarily unavailable. Please retry shortly.",
    }, status, "no-store", status === 429 ? { "Retry-After": String(error.retryAfter || 60) } : {});
  } finally {
    inFlight.delete(key);
  }
});
