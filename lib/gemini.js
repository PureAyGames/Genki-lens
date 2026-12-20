import { fetchWithTimeout } from "./http.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function parseJsonLoose(text) {
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try {
    const v = JSON.parse(cleaned);
    return Array.isArray(v) ? { regions: v } : v;
  } catch {
    const start = cleaned.indexOf("{"), end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new Error("Model returned invalid JSON");
  }
}

export async function callGemini({ apiBase, apiKey, model, system, imageB64, userText }) {
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: imageB64 ? [{ inlineData: { mimeType: "image/jpeg", data: imageB64 } }, { text: userText }] : [{ text: userText }] }],
    generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
  };
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetchWithTimeout(`${apiBase}/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(body),
    }, 180000);
    if (res.ok) {
      const data = await res.json();
      const parts = data.candidates?.[0]?.content?.parts || [];
      const text = parts.filter((p) => !p.thought).map((p) => p.text || "").join("");
      if (!text) throw new Error(`Empty response (${data.candidates?.[0]?.finishReason || data.promptFeedback?.blockReason || "unknown"})`);
      return { json: parseJsonLoose(text), usage: data.usageMetadata || {} };
    }
    const detail = await res.text().catch(() => "");
    lastErr = new Error(`Gemini ${res.status}: ${detail.slice(0, 300)}`);
    if (![429, 500, 502, 503, 504].includes(res.status)) throw lastErr;
    await sleep(1500 * 2 ** attempt);
  }
  throw lastErr;
}
