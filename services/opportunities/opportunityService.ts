import { mockOpportunities } from "@/data/mockOpportunities";
import type { Opportunity } from "@/types/opportunity";

export function isPostingId(id: string) {
  return /^local-[a-f0-9]{32}$/.test(id);
}

export function getOpportunities(): Opportunity[] {
  return mockOpportunities;
}

export function getOpportunityById(id: string): Opportunity | undefined {
  const index = Number(id) - 1;

  if (!Number.isInteger(index) || index < 0) {
    return undefined;
  }

  return mockOpportunities[index];
}

export function getOpportunityId(opportunity: Opportunity): string {
  const index = mockOpportunities.findIndex(
    (candidate) =>
      candidate.title === opportunity.title && candidate.company === opportunity.company,
  );

  return String(index + 1);
}
