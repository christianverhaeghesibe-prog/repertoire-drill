// ZeroHeroChess game review: read-only proxy for the public Lichess Cloud Evaluation database.
// Lichess Cloud contains precomputed Stockfish analyses for some positions. A cache miss is
// reported as found:false so the browser can fall back to its bundled Stockfish engine.
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const fen = String(req.query?.fen || "").trim().slice(0, 200);
  const fields = fen.split(/\s+/);
  if (!fen || fields.length < 4 || !/^[1-8prnbqkPRNBQK\/]+$/.test(fields[0]) || !/^[wb]$/.test(fields[1])) {
    return res.status(400).json({ found: false, error: "A valid standard chess FEN is required." });
  }

  const requested = Number(req.query?.multiPv || 3);
  const multiPv = Number.isFinite(requested) ? Math.max(1, Math.min(3, Math.floor(requested))) : 3;
  const url = new URL("https://lichess.org/api/cloud-eval");
  url.searchParams.set("fen", fen);
  url.searchParams.set("multiPv", String(multiPv));
  url.searchParams.set("variant", "standard");

  try {
    const upstream = await fetch(url.toString(), {
      headers: {
        Accept: "application/json",
        "User-Agent": "ZeroHeroChess game review"
      },
      signal: AbortSignal.timeout(9000)
    });

    if (upstream.status === 404) {
      res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=1800");
      return res.status(200).json({ found: false, source: "Lichess Cloud" });
    }
    if (!upstream.ok) {
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json({ found: false, source: "Lichess Cloud", unavailable: true });
    }

    const data = await upstream.json();
    if (!Array.isArray(data?.pvs) || !data.pvs.length) {
      res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=1800");
      return res.status(200).json({ found: false, source: "Lichess Cloud" });
    }

    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).json({
      found: true,
      depth: Number(data.depth) || 0,
      knodes: Number(data.knodes) || 0,
      pvs: data.pvs.slice(0, multiPv).map(line => ({
        cp: line.cp !== null && line.cp !== undefined && Number.isFinite(Number(line.cp)) ? Number(line.cp) : null,
        mate: line.mate !== null && line.mate !== undefined && Number.isFinite(Number(line.mate)) ? Number(line.mate) : null,
        moves: String(line.moves || "").slice(0, 1200)
      }))
    });
  } catch (error) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ found: false, source: "Lichess Cloud", unavailable: true });
  }
}
