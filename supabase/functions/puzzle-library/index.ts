const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});
const allowed = new Set(["mix","opening","middlegame","endgame","rookEndgame","bishopEndgame","pawnEndgame","knightEndgame","queenEndgame","queenRookEndgame","oppositeBishops","sameBishops"]);
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "GET") return json({ error: "Method not allowed." }, 405);
  const url = new URL(req.url);
  const theme = url.searchParams.get("theme") || "mix";
  if (!/^[A-Za-z][A-Za-z0-9]{0,40}$/.test(theme)) return json({ error: "Unsupported puzzle category." }, 400);
  const limit = Math.max(1, Math.min(50, Number(url.searchParams.get("limit")) || 24));
  const excluded = (url.searchParams.get("exclude") || "").split(",").filter(Boolean).slice(0, 500);
  const minRating = Math.max(0, Number(url.searchParams.get("minRating")) || 0);
  const maxRating = Math.min(4000, Number(url.searchParams.get("maxRating")) || 4000);
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ error: "Puzzle library database credentials are not configured." }, 503);
  try {
    const response = await fetch(supabaseUrl + "/rest/v1/rpc/select_lichess_puzzle_batch", {
      method: "POST",
      headers: { apikey: serviceKey, Authorization: "Bearer " + serviceKey, "Content-Type": "application/json" },
      body: JSON.stringify({ p_theme: theme, p_limit: limit, p_excluded_ids: excluded, p_min_rating: minRating, p_max_rating: maxRating }),
    });
    const data = await response.json();
    if (!response.ok) return json({ error: "The local puzzle database could not provide a puzzle batch.", detail: data?.message || null }, 502);
    if (!Array.isArray(data) || data.length === 0) return json({ puzzles: [], exhausted: true });
    const puzzles = data.map((row: any) => ({
      puzzle: {
        id: row.id, rating: row.rating, plays: row.nb_plays, themes: row.themes,
        solution: row.solution, fen: row.fen, endgameTypes: row.endgame_types,
      },
      position: row.fen,
    }));
    return json({ puzzles, exhausted: false });
  } catch {
    return json({ error: "Could not reach the local puzzle database." }, 502);
  }
});
