export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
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
