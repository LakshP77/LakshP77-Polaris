import "server-only";

import OpenAI from "openai";

import { assembleTailoredApplication } from "@/services/tailoring/tailoredApplicationAssembler";
import { TAILORING_MODEL } from "@/services/tailoring/tailoringConfig";
import { buildTailoringInput, buildTailoringInstructions } from "@/services/tailoring/promptBuilder";
import { isGeneratedTailoringOutput, validateGroundedApplication } from "@/services/tailoring/tailoringValidation";
import type { TailoredApplication, TailoringContext, TailoringProvider } from "@/types/tailoring";

const OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["resume", "coverLetter"],
  properties: {
    resume: {
      type: "object",
      additionalProperties: false,
      required: ["skills", "experiences", "projects"],
      properties: {
        skills: { type: "array", items: { type: "string" } },
        experiences: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "description"],
            properties: { id: { type: "integer" }, description: { type: "string" } },
          },
        },
        projects: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "description"],
            properties: { id: { type: "integer" }, description: { type: "string" } },
          },
        },
      },
    },
    coverLetter: {
      type: "object",
      additionalProperties: false,
      required: ["body"],
      properties: { body: { type: "string" } },
    },
  },
} as const;

export const openAITailoringProvider: TailoringProvider = {
  async generate(context: TailoringContext): Promise<TailoredApplication> {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) throw new Error("OPENAI_API_KEY is not configured.");

    const openai = new OpenAI({ apiKey, maxRetries: 0 });
    const response = await openai.responses.create({
      model: TAILORING_MODEL,
      instructions: buildTailoringInstructions(),
      input: buildTailoringInput(context),
      reasoning: { effort: "low" },
      max_output_tokens: 4000,
      store: false,
      text: {
        format: {
          type: "json_schema",
          name: "tailored_application",
          strict: true,
          schema: OUTPUT_SCHEMA,
        },
      },
    });

    if (!response.output_text) throw new Error("The model returned no application content.");

    let output: unknown;
    try {
      output = JSON.parse(response.output_text);
    } catch {
      throw new Error("The model returned malformed application content.");
    }

    if (!isGeneratedTailoringOutput(output, context)) throw new Error("The model returned an invalid application structure.");

    const application = assembleTailoredApplication(output, context);
    if (!validateGroundedApplication(application, context)) throw new Error("The generated application failed grounding validation.");
    return application;
  },
};
