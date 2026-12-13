import { extractResumeSections, ResumeExtractionError } from "@/services/profile/ollamaResumeExtractor";
import { MAX_RESUME_CHARACTERS, resumeSourceLines } from "@/services/profile/careerProfileBuilder";

export const runtime = "nodejs";

export async function POST(request: Request) {
  // Limit the body before JSON parsing rather than trusting Content-Length.
  const reader = request.body?.getReader();
  if (!reader) return Response.json({ error: "Resume text is required." }, { status: 400 });
  const chunks: Uint8Array[] = [];
  let size = 0;
  let rawText: string;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESUME_CHARACTERS * 6 + 1024) {
        await reader.cancel();
        return Response.json({ error: "Resume extraction request is too large." }, { status: 413 });
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    const body: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof body !== "object" || body === null || !("rawText" in body) || typeof body.rawText !== "string") throw new Error();
    rawText = body.rawText;
    resumeSourceLines(rawText);
  } catch {
    return Response.json({ error: "Invalid resume text. Limit imports to 40,000 characters and 600 nonempty lines." }, { status: 400 });
  }
  if (request.headers.get("Accept") === "application/x-ndjson") {
    const encoder = new TextEncoder();
    let cancelled = false;
    const abort = new AbortController();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (value: unknown) => { if (!cancelled) controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`)); };
        try {
          const result = await extractResumeSections(rawText, { signal: AbortSignal.any([request.signal, abort.signal]), onProgress: progress => send({ type: "progress", progress }) });
          send({ type: "result", ...result });
        } catch (error) {
          send({ type: "error", message: error instanceof Error ? error.message : "Extraction failed. Saved profile is unchanged." });
        } finally { if (!cancelled) controller.close(); }
      },
      cancel() { cancelled = true; abort.abort(); },
    });
    return new Response(stream, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
  }
  try {
    return Response.json(await extractResumeSections(rawText, { signal: request.signal }));
  } catch (error) {
    return Response.json({ error: error instanceof ResumeExtractionError ? error.message : "Resume extraction failed. Nothing was saved." },
      { status: error instanceof ResumeExtractionError ? error.status : 502 });
  }
}
