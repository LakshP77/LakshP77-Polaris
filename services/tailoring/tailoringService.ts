import { apiTailoringProvider } from "@/services/tailoring/apiTailoringProvider";
import { buildTailoringContext } from "@/services/tailoring/tailoringContextBuilder";
import type { Opportunity } from "@/types/opportunity";
import type { CareerProfile } from "@/types/profile";
import type { TailoredApplication, TailoringProvider } from "@/types/tailoring";

let activeProvider: TailoringProvider = apiTailoringProvider;
const activeRequests = new Map<string, Promise<TailoredApplication>>();

/** Builds grounded context and delegates generation through the provider boundary. */
export async function generateTailoredApplication(
  profile: CareerProfile,
  opportunity: Opportunity,
): Promise<TailoredApplication> {
  const context = buildTailoringContext(profile, opportunity);
  const requestKey = JSON.stringify(context);
  const existingRequest = activeRequests.get(requestKey);
  if (existingRequest) return existingRequest;

  const request = activeProvider.generate(context);
  activeRequests.set(requestKey, request);
  void request.finally(() => {
    if (activeRequests.get(requestKey) === request) activeRequests.delete(requestKey);
  }).catch(() => undefined);
  return request;
}

/** Allows a future Sprint 4B provider to replace the deterministic provider. */
export function setTailoringProvider(provider: TailoringProvider): void {
  activeProvider = provider;
}
