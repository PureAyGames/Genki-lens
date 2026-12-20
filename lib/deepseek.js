import { parseJsonLoose } from "./gemini.js";
import { fetchWithTimeout } from "./http.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function callDeepSeek({ apiBase, apiKey, model, system, imageB64, userText, thinking = "off" }) {
  const body = {
    model,
    messages: [
      { role: "system", content: system },
      {
        role: "user",
        content: imageB64
          ? [
              { type: "text", text: userText },
              { type: "image_url", image_url: { url: `data:image/jpeg;base64,${imageB64}`, detail: "high" } },
            ]
          : userText,
      },
    ],
    response_format: { type: "json_object" },
    temperature: 0.2,
    max_tokens: thinking === "off" ? 6000 : 24000,
  };
  if (thinking === "off") body.thinking = { type: "disabled" };
  else body.reasoning_effort = thinking;
  const timeout = thinking === "off" ? 120000 : 300000;
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetchWithTimeout(`${apiBase}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
    }, timeout);
    if (res.ok) {
      const data = await res.json();
      const choice = data.choices?.[0];
      const text = choice?.message?.content || "";
      if (!text) throw new Error(`Empty response (${choice?.finish_reason || "unknown"})`);
      const u = data.usage || {};
      return {
        json: parseJsonLoose(text),
        usage: {
          promptTokenCount: u.prompt_tokens || 0,
          candidatesTokenCount: u.completion_tokens || 0,
          cachedContentTokenCount: u.prompt_cache_hit_tokens || 0,
        },
      };
    }
    const detail = await res.text().catch(() => "");
    lastErr = new Error(`DeepSeek ${res.status}: ${detail.slice(0, 300)}`);
    if (res.status === 400 && /thinking|reasoning_effort/i.test(detail) && (body.thinking || body.reasoning_effort)) {
      delete body.thinking;
      delete body.reasoning_effort;
      continue;
    }
    if (![429, 500, 502, 503, 504].includes(res.status)) throw lastErr;
    await sleep(1500 * 2 ** attempt);
  }
  throw lastErr;
}
