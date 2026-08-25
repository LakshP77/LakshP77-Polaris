import { mockTailoringProvider } from "@/services/tailoring/mockTailoringProvider";
import { buildTailoringContext } from "@/services/tailoring/tailoringContextBuilder";
import type { Opportunity } from "@/types/opportunity";
import type { CareerProfile } from "@/types/profile";
import type { TailoredApplication, TailoringProvider } from "@/types/tailoring";

let activeProvider: TailoringProvider = mockTailoringProvider;

/** Builds grounded context and delegates generation through the provider boundary. */
export async function generateTailoredApplication(
  profile: CareerProfile,
  opportunity: Opportunity,
): Promise<TailoredApplication> {
  const context = buildTailoringContext(profile, opportunity);
  return activeProvider.generate(context);
}

/** Allows a future Sprint 4B provider to replace the deterministic provider. */
export function setTailoringProvider(provider: TailoringProvider): void {
  activeProvider = provider;
}
