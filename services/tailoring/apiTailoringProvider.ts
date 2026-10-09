import { TAILORING_API_ROUTE } from "@/services/tailoring/tailoringConfig";
import { validateGroundedApplication } from "@/services/tailoring/tailoringValidation";
import type { TailoredApplication, TailoringContext, TailoringProvider } from "@/types/tailoring";

export const apiTailoringProvider: TailoringProvider = {
  async generate(context: TailoringContext): Promise<TailoredApplication> {
    const response = await fetch(TAILORING_API_ROUTE, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ context }),
    });
    const payload: unknown = await response.json().catch(() => undefined);

    if (!response.ok) {
      const message = typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : "Application generation failed. Please try again.";
      throw new Error(message);
    }

    if (typeof payload !== "object" || payload === null || !("application" in payload)) {
      throw new Error("The generation service returned an invalid response.");
    }

    if (!validateGroundedApplication(payload.application, context)) {
      throw new Error("The generated application failed grounding validation.");
    }

    return payload.application;
  },
};
