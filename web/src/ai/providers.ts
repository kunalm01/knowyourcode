// Calls go straight from the browser to the provider. Error text from providers is not shown,
// because some of them echo part of the key back.
import type { AiKey } from "./key";

function fail(status: number | undefined): Error {
  if (status === 401 || status === 403) return new Error("The provider rejected your key. Check it in AI key settings.");
  if (status === 404) return new Error("That model is not available to your key. Pick another one.");
  if (status === 429) return new Error("The provider says you are over your rate limit or quota.");
  if (status === undefined) return new Error("Could not reach the provider from your browser.");
  return new Error(`The provider returned an error (${status}).`);
}

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<any> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      redirect: "error",
      referrerPolicy: "no-referrer",
    });
  } catch {
    throw fail(undefined);
  }
  if (!res.ok) throw fail(res.status);
  return res.json();
}

async function anthropic(ai: AiKey, system: string, prompt: string): Promise<string> {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({
    apiKey: ai.key,
    baseURL: "https://api.anthropic.com",
    dangerouslyAllowBrowser: true, // the user's own key, in the user's own browser
    logLevel: "off",
  });
  // Server-side refusal fallback exists for Opus and Sonnet, not Haiku.
  const fallback = ai.model.startsWith("claude-haiku")
    ? {}
    : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };
  try {
    const message = await client.beta.messages.create({
      model: ai.model,
      max_tokens: 16000,
      system,
      messages: [{ role: "user", content: prompt }],
      ...fallback,
    });
    if (message.stop_reason === "refusal") throw new Error("The model declined this request.");
    return message.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  } catch (e) {
    if (e instanceof Anthropic.APIError) throw fail(e.status);
    throw e;
  }
}

export async function complete(ai: AiKey, system: string, prompt: string): Promise<string> {
  if (ai.provider === "anthropic") return anthropic(ai, system, prompt);
  if (ai.provider === "gemini") {
    const data = await post(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(ai.model)}:generateContent`,
      { "x-goog-api-key": ai.key },
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json" },
      },
    );
    return (data.candidates?.[0]?.content?.parts ?? []).map((p: any) => (p.thought ? "" : (p.text ?? ""))).join("");
  }
  const data = await post(
    "https://api.openai.com/v1/responses",
    { authorization: `Bearer ${ai.key}` },
    { model: ai.model, instructions: system, input: prompt, store: false, text: { format: { type: "json_object" } } },
  );
  return (data.output ?? [])
    .flatMap((o: any) => o.content ?? [])
    .map((c: any) => (c.type === "output_text" ? c.text : ""))
    .join("");
}
