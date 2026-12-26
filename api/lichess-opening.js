// ZeroHeroChess Practice Lines: cached, rate-limit-aware proxy for Lichess Opening Explorer.
const memoryCache = new Map();
const inFlight = new Map();
const FRESH_MS = 6 * 60 * 60 * 1000;
const STALE_MS = 7 * 24 * 60 * 60 * 1000;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }
  const fen = String(req.query?.fen || "").slice(0, 200).trim();
  if (!fen) return res.status(400).json({ error: "A chess position is required." });
  const player = String(req.query?.player || "").trim().slice(0, 40);
  const color = req.query?.color === "black" ? "black" : "white";
  const token = process.env.LICHESS_API_TOKEN;
  if (!token) return res.status(503).json({ error: "The Lichess API token is not configured on the server." });

  const key = [fen, player, color, "1800", "standard"].join("|");
  const cached = memoryCache.get(key);
  if (cached && Date.now() - cached.savedAt < FRESH_MS) {
    res.setHeader("Cache-Control", "public, s-maxage=21600, stale-while-revalidate=86400");
    return res.status(200).json({ ...cached.data, cached: true });
  }
  if (inFlight.has(key)) {
    try {
      const data = await inFlight.get(key);
      res.setHeader("Cache-Control", "public, s-maxage=21600, stale-while-revalidate=86400");
      return res.status(200).json(data);
    } catch {}
  }

  const request = (async () => {
    const endpoint = player ? "player" : "lichess";
    const url = new URL("https://explorer.lichess.org/" + endpoint);
    url.searchParams.set("fen", fen);
    url.searchParams.set("variant", "standard");
    url.searchParams.set("moves", "8");
    url.searchParams.set("topGames", "0");
    if (player) {
      url.searchParams.set("player", player);
      url.searchParams.set("color", color);
      url.searchParams.set("recentGames", "0");
    } else {
      url.searchParams.set("ratings", "1800");
      url.searchParams.set("speeds", "blitz,rapid,classical");
    }
    let lastStatus = 502;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const upstream = await fetch(url.toString(), {
          headers: { Accept: "application/json", Authorization: "Bearer " + token },
          signal: AbortSignal.timeout(12000)
        });
        if (upstream.ok) {
          const body = await upstream.json();
          const data = { ...body, source: player ? "player" : "lichess", ratingBracket: player ? null : "1800", player: player || null };
          memoryCache.set(key, { savedAt: Date.now(), data });
          return data;
        }
        lastStatus = upstream.status;
        if (upstream.status === 429) {
          throw Object.assign(new Error("Lichess is rate-limiting opening statistics."), {
            status: 429,
            retryAfter: Number(upstream.headers.get("Retry-After")) || 60
          });
        }
        if (upstream.status < 500) {
          throw Object.assign(new Error(upstream.status === 401 || upstream.status === 403
            ? "Lichess rejected the configured API token."
            : "Lichess could not provide opening statistics."), { status: upstream.status });
        }
        if (attempt < 3) await sleep(900 * (2 ** attempt));
      } catch (error) {
        if (error.status) throw error;
        if (attempt === 3) throw error;
        await sleep(700 * (2 ** attempt));
      }
    }
    throw Object.assign(new Error("Lichess is rate-limiting opening statistics."), { status: lastStatus });
  })();
  inFlight.set(key, request);
  try {
    const data = await request;
    res.setHeader("Cache-Control", "public, s-maxage=21600, stale-while-revalidate=86400");
    return res.status(200).json(data);
  } catch (error) {
    const stale = memoryCache.get(key);
    if (stale && Date.now() - stale.savedAt < STALE_MS) {
      res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=3600");
      return res.status(200).json({ ...stale.data, cached: true, stale: true });
    }
    const status = error.status === 429 ? 429 : error.status === 401 || error.status === 403 ? 502 : 503;
    if (status === 429) res.setHeader("Retry-After", String(error.retryAfter || 60));
    return res.status(status).json({
      error: status === 502
        ? "Lichess rejected the configured API token. Check its API access."
        : status === 429
          ? "Lichess asked ZeroHeroChess to wait before requesting more opening statistics."
          : "Lichess opening statistics are temporarily unavailable. Please retry shortly."
    });
  } finally {
    inFlight.delete(key);
  }
}
