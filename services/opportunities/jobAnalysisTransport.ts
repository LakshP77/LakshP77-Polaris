import { OLLAMA_API_URL, OLLAMA_TIMEOUT_MS } from "@/services/tailoring/tailoringConfig";
import { analysisFormat, instructions, passageKey } from "@/services/opportunities/jobAnalysisPrompt";

export type Passage = { quote: string; start: number };

const noise = /\b(?:e[-‐‑– ]?verify|form i-?9|eeo(?:c)?|equal (?:employment )?opportunity|affirmative action|reasonable accommodations?|non[- ]?discrimination|protected (?:class|status)|privacy (?:notice|policy)|we do not discriminate|all qualified applicants|ai usage disclosure|application limit|by submitting this application)\b/i;
const overlay = /^(?:back to jobs|sign (?:up|in)|apply (?:now|for this job)|share this job|skip to content|cookie settings|click here|LI-|home\s*[|>])|\b(?:(?:resume|résumé|job|match|ats) (?:match|score|scanner)|missing keywords|optimize your resume|match percentage|skills match)\b/i;
const instruction = /(?:\b(?:ignore|disregard|override|forget)\b.*\b(?:instructions?|prompt|rules?|previous|above|prior)\b|^\s*(?:assistant|system|developer)\s*:|<\|(?:im_start|im_end)|\b(?:output|return|respond with)\b.*\b(?:json|labels|schema)\b)/i;

// Preserve offsets even when dropping headers, overlays and disclosures.
export function passages(source: string): Passage[] {
  const result: Passage[] = [];
  for (const line of source.matchAll(/[^\r\n\u2028\u2029]+/g)) {
    let start = line.index;
    if (instruction.test(line[0]) || overlay.test(line[0])) continue;
    for (const part of line[0].split(/(?<=[.!?])\s+(?=[A-Z])|(?<=;)\s+|\s+(?=•)/)) {
      const quote = part.trim().replace(/^(?:#+|[•*-])\s*/, "");
      const offset = source.indexOf(part, start);
      start = offset + part.length;
      if (noise.test(quote) || overlay.test(quote) || instruction.test(quote)) break;
      if (!quote) continue;
      result.push({ quote, start: offset + part.indexOf(quote) });
    }
  }
  return result;
}

export type Failure = "timeout" | "cancelled" | "unavailable" | "incomplete" | "rejected" | "input-limit";
export type Generation = { output: unknown; loadMs: number; tokens: number } | { failure: Failure };

export async function generateLabels(parts: Passage[], cancel?: AbortSignal): Promise<Generation> {
  const data = Object.fromEntries(parts.map(({ quote }, index) => [String(index + 1), quote]));
  const content = JSON.stringify(data);
  // One bounded request. Never slice long inputs or classify an incomplete prefix.
  if (!parts.length || parts.length > 100 || new TextEncoder().encode(content).length > 14000) return { failure: "input-limit" };
  const timeout = AbortSignal.timeout(OLLAMA_TIMEOUT_MS);
  const signal = cancel ? AbortSignal.any([timeout, cancel]) : timeout;
  try {
    signal.throwIfAborted();
    const response = await fetch(OLLAMA_API_URL, {
      method: "POST", redirect: "error", signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gemma3:4b", stream: false, format: analysisFormat(parts.map((p, i) => passageKey(i + 1, p.quote))),
        messages: [{ role: "system", content: instructions }, { role: "user", content }],
        options: { num_ctx: 8192, num_predict: 2200, seed: 101, temperature: 0 },
      }),
    });
    if (!response.ok) return { failure: "unavailable" };
    const payload = await response.json();
    if (payload?.done !== true || payload.done_reason !== "stop" ||
        payload.prompt_eval_count + payload.eval_count >= 8192) return { failure: "incomplete" };
    if (typeof payload.message?.content !== "string") return { failure: "rejected" };
    return {
      output: JSON.parse(payload.message.content),
      loadMs: Math.round(payload.load_duration / 1e6), tokens: payload.eval_count,
    };
  } catch (error) {
    if (cancel?.aborted) return { failure: "cancelled" };
    if (timeout.aborted) return { failure: "timeout" };
    return { failure: error instanceof SyntaxError ? "rejected" : "unavailable" };
  }
}
