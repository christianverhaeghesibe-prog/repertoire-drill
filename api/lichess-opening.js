// ZeroHeroChess Practice Lines: private proxy for the Lichess Opening Explorer.
// The Lichess token stays on the server and is never exposed to the browser.
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }
  const token = process.env.LICHESS_API_TOKEN;
  if (!token) return res.status(503).json({ error: "The Lichess opening database token is not configured on the server." });

  const fen = String(req.query?.fen || "").slice(0, 200);
  if (!fen) return res.status(400).json({ error: "A chess position is required." });
  const player = String(req.query?.player || "").trim().slice(0, 40);
  const color = req.query?.color === "black" ? "black" : "white";
  const endpoint = player ? "player" : "lichess";
  const url = new URL("https://explorer.lichess.ovh/" + endpoint);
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

  try {
    const upstream = await fetch(url.toString(), {
      headers: { Accept: "application/json", Authorization: "Bearer " + token },
      signal: AbortSignal.timeout(12000)
    });
    if (!upstream.ok) {
      const status = upstream.status === 401 || upstream.status === 403 ? 502 : upstream.status;
      return res.status(status).json({
        error: upstream.status === 401 || upstream.status === 403
          ? "Lichess did not accept the configured token for opening statistics. Check its API access."
          : "Lichess opening statistics are temporarily unavailable (" + upstream.status + ")."
      });
    }
    const data = await upstream.json();
    return res.status(200).json({ ...data, source: player ? "player" : "lichess", ratingBracket: player ? null : "1800", player: player || null });
  } catch (error) {
    return res.status(502).json({ error: "Could not reach the Lichess opening database. Please try again." });
  }
}
