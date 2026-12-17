export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const authorization = req.headers.authorization || "";
  if (!authorization.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Please sign in to use Coach voice." });
  }

  const supabaseUrl = "https://yfhzcuwzxzwntvvixfaz.supabase.co";
  const supabaseKey = "sb_publishable_CLKVYlelV2WSgIl583qieQ_kpsRntxO";
  let coachUser;
  try {
    const identity = await fetch(supabaseUrl + "/auth/v1/user", {
      headers: { apikey: supabaseKey, Authorization: authorization }
    });
    if (!identity.ok) return res.status(401).json({ error: "Your session expired. Please sign in again." });
    coachUser = await identity.json();
    const access = await fetch(supabaseUrl + "/rest/v1/workspace_access?email=eq." + encodeURIComponent(String(coachUser.email || "").toLowerCase()) + "&select=email", {
      headers: { apikey: supabaseKey, Authorization: authorization }
    });
    const accessRows = access.ok ? await access.json() : [];
    if (!Array.isArray(accessRows) || accessRows.length === 0) {
      return res.status(403).json({ error: "This account is not approved to use MiracleWizard Coach." });
    }
  } catch (error) {
    console.error("Coach authentication failed:", error);
    return res.status(503).json({ error: "Could not verify your Coach session." });
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: "AI voice is not configured on the deployment yet."
    });
  }

  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!text || text.length > 4000) {
    return res.status(400).json({
      error: "Voice text must contain between 1 and 4,000 characters."
    });
  }

  try {
    const upstream = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "gpt-4o-mini-tts",
        voice: "coral",
        input: text,
        instructions: "Speak like a clear, encouraging chess coach. Use a natural pace, confident but calm delivery, and pronounce chess notation clearly.",
        response_format: "mp3"
      })
    });

    if (!upstream.ok) {
      const detail = await upstream.text();
      console.error("OpenAI speech request failed:", upstream.status, detail.slice(0, 500));
      return res.status(502).json({
        error: upstream.status === 401
          ? "The AI voice service credentials are not valid."
          : "The AI voice service is temporarily unavailable."
      });
    }

    const audio = Buffer.from(await upstream.arrayBuffer());
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Length", String(audio.length));
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.status(200).send(audio);
  } catch (error) {
    console.error("Coach voice error:", error);
    return res.status(500).json({ error: "Could not generate Coach audio." });
  }
}
