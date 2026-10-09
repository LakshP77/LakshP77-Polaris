import "server-only";

import { assembleTailoredApplication } from "@/services/tailoring/tailoredApplicationAssembler";
import {
  OLLAMA_API_URL,
  OLLAMA_MAX_OUTPUT_TOKENS,
  OLLAMA_MODEL,
  OLLAMA_TIMEOUT_MS,
} from "@/services/tailoring/tailoringConfig";
import { buildTailoringInput, buildTailoringInstructions } from "@/services/tailoring/promptBuilder";
import {
  getGeneratedTailoringOutputIssues,
  isGeneratedTailoringOutput,
  validateGroundedApplication,
} from "@/services/tailoring/tailoringValidation";
import type { TailoredApplication, TailoringContext, TailoringProvider } from "@/types/tailoring";

export class OllamaTailoringError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "OllamaTailoringError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function ollamaError(payload: unknown): string | undefined {
  return isRecord(payload) && typeof payload.error === "string" ? payload.error : undefined;
}

function outputSchema(context: TailoringContext) {
  const skillItems = context.skills.length > 0
    ? { type: "string", enum: context.skills }
    : { type: "string" };
  const experienceIds = context.experiences.map((item) => item.id);
  const projectIds = context.projects.map((item) => item.id);
  const idSchema = (ids: number[]) => ids.length > 0
    ? { type: "integer", enum: ids }
    : { type: "integer" };

  return {
    type: "object",
    additionalProperties: false,
    required: ["resume", "coverLetter"],
    properties: {
      resume: {
        type: "object",
        additionalProperties: false,
        required: ["skills", "experiences", "projects"],
        properties: {
          skills: {
            type: "array",
            items: skillItems,
            maxItems: context.skills.length,
            uniqueItems: true,
          },
          experiences: {
            type: "array",
            maxItems: experienceIds.length,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["id", "description"],
              properties: {
                id: idSchema(experienceIds),
                description: { type: "string", minLength: 1 },
              },
            },
          },
          projects: {
            type: "array",
            maxItems: projectIds.length,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["id", "description"],
              properties: {
                id: idSchema(projectIds),
                description: { type: "string", minLength: 1 },
              },
            },
          },
        },
      },
      coverLetter: {
        type: "object",
        additionalProperties: false,
        required: ["body"],
        properties: { body: { type: "string", minLength: 1 } },
      },
    },
  };
}

function completionMetadata(payload: unknown) {
  if (!isRecord(payload)) return {};

  return {
    ...(typeof payload.model === "string" ? { model: payload.model } : {}),
    ...(typeof payload.done_reason === "string" ? { done_reason: payload.done_reason } : {}),
    ...(Number.isInteger(payload.prompt_eval_count) ? { prompt_eval_count: payload.prompt_eval_count } : {}),
    ...(Number.isInteger(payload.eval_count) ? { eval_count: payload.eval_count } : {}),
  };
}

function logOutputFailure(payload: unknown, failure: string, paths: string[]) {
  if (process.env.NODE_ENV !== "production") {
    console.warn("Ollama tailoring output rejected", {
      failure,
      paths,
      completion: completionMetadata(payload),
    });
  }
}

export const ollamaTailoringProvider: TailoringProvider = {
  async generate(context: TailoringContext): Promise<TailoredApplication> {
    let response: Response;
    try {
      response = await fetch(OLLAMA_API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: OLLAMA_MODEL,
          messages: [
            { role: "system", content: buildTailoringInstructions() },
            { role: "user", content: buildTailoringInput(context) },
          ],
          format: outputSchema(context),
          stream: false,
          options: { temperature: 0.2, num_predict: OLLAMA_MAX_OUTPUT_TOKENS },
        }),
        signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS),
      });
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new OllamaTailoringError("Ollama generation timed out. Check the local server and model, then retry.", 504);
      }
      throw new OllamaTailoringError(
        "Ollama is not reachable at 127.0.0.1:11434. Install or start Ollama, then retry.",
        503,
      );
    }

    const payload: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const details = ollamaError(payload) ?? "";
      if (response.status === 404 || /model.*(not found|does not exist)/i.test(details)) {
        throw new OllamaTailoringError(`Ollama model '${OLLAMA_MODEL}' is unavailable. Download it with ollama pull ${OLLAMA_MODEL}, then retry.`, 503);
      }
      throw new OllamaTailoringError("Ollama returned an error. Check the local server and model, then retry.", 502);
    }

    if (!isRecord(payload) || !isRecord(payload.message) || typeof payload.message.content !== "string") {
      throw new OllamaTailoringError("Ollama returned an unreadable response. Check the local server and retry.", 502);
    }

    let output: unknown;
    try {
      output = JSON.parse(payload.message.content);
    } catch {
      const metadata = completionMetadata(payload);
      logOutputFailure(
        payload,
        metadata.done_reason === "length" ? "token_limit_truncation" : "malformed_json",
        ["$"],
      );
      throw new OllamaTailoringError("Ollama returned malformed JSON. Retry generation or check the selected model.", 502);
    }

    const outputIssues = getGeneratedTailoringOutputIssues(output, context);
    if (outputIssues.length > 0 || !isGeneratedTailoringOutput(output, context)) {
      const metadata = completionMetadata(payload);
      const failure = metadata.done_reason === "length"
        ? "token_limit_truncation"
        : outputIssues.some((issue) => issue.category === "evidence")
          ? "unsupported_evidence"
          : "invalid_fields";
      logOutputFailure(payload, failure, outputIssues.map((issue) => issue.path));
      throw new OllamaTailoringError("Ollama output did not match the required application structure. Retry generation.", 502);
    }

    let application: TailoredApplication;
    try {
      application = assembleTailoredApplication(output, context);
    } catch {
      logOutputFailure(payload, "unsupported_evidence", ["resume.experiences", "resume.projects"]);
      throw new OllamaTailoringError("Ollama output referenced unsupported career evidence. Retry generation.", 502);
    }

    if (!validateGroundedApplication(application, context)) {
      logOutputFailure(payload, "grounding_validation", ["application"]);
      throw new OllamaTailoringError("The generated application failed grounding validation. Retry generation.", 502);
    }

    return application;
  },
};