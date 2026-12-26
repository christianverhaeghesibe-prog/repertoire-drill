const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};
const json = (body: unknown, status = 200, cache = "no-store") =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": cache } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "GET") return json({ error: "Method not allowed." }, 405);
  const params = new URL(req.url).searchParams;
  const fen = String(params.get("fen") || "").trim().slice(0, 200);
  const fields = fen.split(/\s+/);
  if (!fen || fields.length < 4 || !/^[1-8prnbqkPRNBQK/]+$/.test(fields[0]) || !/^[wb]$/.test(fields[1])) {
    return json({ found: false, error: "A valid standard chess FEN is required." }, 400);
  }
  const requested = Number(params.get("multiPv") || 3);
  const multiPv = Number.isFinite(requested) ? Math.max(1, Math.min(3, Math.floor(requested))) : 3;
  const upstreamUrl = new URL("https://lichess.org/api/cloud-eval");
  upstreamUrl.searchParams.set("fen", fen);
  upstreamUrl.searchParams.set("multiPv", String(multiPv));
  upstreamUrl.searchParams.set("variant", "standard");
  try {
    const upstream = await fetch(upstreamUrl, {
      headers: { Accept: "application/json", "User-Agent": "ZeroHeroChess game review" },
      signal: AbortSignal.timeout(9000),
    });
    if (upstream.status === 404) return json({ found: false, source: "Lichess Cloud" }, 200, "public, s-maxage=300, stale-while-revalidate=1800");
    if (!upstream.ok) return json({ found: false, source: "Lichess Cloud", unavailable: true });
    const data = await upstream.json();
    if (!Array.isArray(data?.pvs) || !data.pvs.length) return json({ found: false, source: "Lichess Cloud" }, 200, "public, s-maxage=300, stale-while-revalidate=1800");
    return json({
      found: true,
      depth: Number(data.depth) || 0,
      knodes: Number(data.knodes) || 0,
      pvs: data.pvs.slice(0, multiPv).map((line: any) => ({
        cp: line.cp !== null && line.cp !== undefined && Number.isFinite(Number(line.cp)) ? Number(line.cp) : null,
        mate: line.mate !== null && line.mate !== undefined && Number.isFinite(Number(line.mate)) ? Number(line.mate) : null,
        moves: String(line.moves || "").slice(0, 1200),
      })),
    }, 200, "public, s-maxage=3600, stale-while-revalidate=86400");
  } catch {
    return json({ found: false, source: "Lichess Cloud", unavailable: true });
  }
});
