// api/guide.js : fonction serverless Vercel
const MAX_QUESTION = 300;

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Méthode non autorisée" });
  }

  const question = String(req.body?.question ?? "").trim();
  if (!question) {
    return res.status(400).json({ error: "Question vide" });
  }
  if (question.length > MAX_QUESTION) {
    return res.status(400).json({ error: "Question trop longue" });
  }

  const cle = process.env.GEMINI_API_KEY;
  const modele = process.env.GEMINI_MODEL;
  if (!cle || !modele) {
    return res.status(500).json({ error: "Configuration manquante" });
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${modele}:generateContent`;

  try {
    const reponse = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": cle,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: question }] }],
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!reponse.ok) {
      return res.status(502).json({ error: "Le Guide est indisponible" });
    }

    const data = await reponse.json();
    const answer = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!answer) {
      return res.status(502).json({ error: "Le Guide est indisponible" });
    }

    return res.status(200).json({ answer });
  } catch {
    return res.status(502).json({ error: "Le Guide est indisponible" });
  }
}