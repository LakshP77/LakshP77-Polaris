import { buildResumeDraft, resumeSourceLines, type ResumeDraft } from "@/services/profile/careerProfileBuilder";
import type { ExtractionProgress, ResumeExtractionReport } from "@/services/profile/ollamaResumeExtractor";

/** Extraction never writes the active profile; source references are revalidated here. */
export async function extractResumeDraft(rawText: string, onProgress?: (message: string) => void, signal?: AbortSignal): Promise<ResumeDraft> {
  resumeSourceLines(rawText);
  const response = await fetch("/api/profile/extract", {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" }, body: JSON.stringify({ rawText }), signal,
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(payload?.error ?? "Resume extraction failed. Your saved profile is unchanged.");
  }
  let result: unknown;
  if (response.headers.get("Content-Type")?.includes("application/x-ndjson")) {
    const reader = response.body?.getReader();
    if (!reader) throw new Error("Extraction progress stream is unavailable. Retry; saved profile unchanged.");
    const decoder = new TextDecoder();
    let pending = "";
    let received = 0;
    function event(line: string) {
      if (!line.trim()) return;
      const item = JSON.parse(line);
      if (item.type === "progress") {
        const progress = item.progress as ExtractionProgress;
        onProgress?.(`${progress.message} | ${progress.calls}/${progress.maxCalls} calls | ${Math.round(progress.elapsedMs / 1000)}/${progress.totalMs / 1000}s`);
      } else if (item.type === "error") throw new Error(item.message);
      else if (item.type === "result") result = item;
    }
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > 1_000_000) throw new Error("Extraction response exceeded its limit. Nothing saved.");
        pending += decoder.decode(value, { stream: true });
        let newline;
        while ((newline = pending.indexOf("\n")) >= 0) { event(pending.slice(0, newline)); pending = pending.slice(newline + 1); }
      }
      pending += decoder.decode();
      if (pending.trim()) event(pending);
    } catch (error) { await reader.cancel().catch(() => {}); throw error; }
  } else result = await response.json();
  if (typeof result !== "object" || result === null || !("extraction" in result)) throw new Error("Extraction ended without a valid review result. Nothing saved.");
  const draft = buildResumeDraft(rawText, result.extraction);
  const warnings = "warnings" in result && Array.isArray(result.warnings) ? result.warnings.filter((value): value is string => typeof value === "string") : [];
  return { ...draft, warnings: [...new Set([...draft.warnings, ...warnings])], report: "report" in result ? result.report as ResumeExtractionReport : undefined };
}
