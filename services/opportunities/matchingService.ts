import type { Opportunity } from "@/types/opportunity";
import type { CareerProfile } from "@/types/profile";

/**
 * Returns opportunities ranked for a career profile.
 *
 * Sprint 1 intentionally preserves the match scores, reasons, and ordering
 * supplied by the opportunity source. This boundary can be replaced with a
 * real ranking implementation without changing its consumers.
 */
export function getMatchedOpportunities(
  profile: CareerProfile,
  opportunities: Opportunity[],
): Opportunity[] {
  void profile;

  return [...opportunities];
}
