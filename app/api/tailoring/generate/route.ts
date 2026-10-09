import { openAITailoringProvider } from "@/services/tailoring/openAITailoringProvider";
import { ollamaTailoringProvider, OllamaTailoringError } from "@/services/tailoring/ollamaTailoringProvider";
import { isTailoringContext } from "@/services/tailoring/tailoringValidation";
import { getOpportunities } from "@/services/opportunities/opportunityService";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid generation request." }, { status: 400 });
  }

  const context = typeof body === "object" && body !== null && "context" in body ? body.context : undefined;
  if (!isTailoringContext(context)) {
    return Response.json({ error: "The tailoring context is invalid." }, { status: 400 });
  }

  const isSupportedOpportunity = getOpportunities().some(
    (opportunity) => JSON.stringify(opportunity) === JSON.stringify(context.opportunity),
  );
  if (!isSupportedOpportunity) {
    return Response.json({ error: "The selected opportunity is not supported." }, { status: 400 });
  }

  if (!context.education && context.skills.length === 0 && context.experiences.length === 0 && context.projects.length === 0) {
    return Response.json({ error: "There is not enough Career Knowledge Base evidence to tailor this application." }, { status: 400 });
  }

  const provider = process.env.TAILORING_PROVIDER?.trim().toLowerCase() || "ollama";
  if (provider === "ollama") {
    try {
      const application = await ollamaTailoringProvider.generate(context);
      return Response.json({ application });
    } catch (error) {
      if (error instanceof OllamaTailoringError) {
        return Response.json({ error: error.message }, { status: error.status });
      }
      console.error("Ollama tailoring generation failed", error instanceof Error ? error.message : "Unknown error");
      return Response.json({ error: "Ollama generation failed unexpectedly. Check the local server and retry." }, { status: 502 });
    }
  }

  if (provider !== "openai") {
    return Response.json({ error: "TAILORING_PROVIDER must be set to ollama or openai." }, { status: 503 });
  }

  if (!process.env.OPENAI_API_KEY) {
    return Response.json({ error: "OpenAI tailoring is selected but OPENAI_API_KEY is not configured on the server." }, { status: 503 });
  }

  try {
    const application = await openAITailoringProvider.generate(context);
    return Response.json({ application });
  } catch (error) {
    console.error("Tailoring generation failed", error instanceof Error ? error.message : "Unknown error");
    return Response.json({ error: "Application generation failed. Please try again." }, { status: 502 });
  }
}
