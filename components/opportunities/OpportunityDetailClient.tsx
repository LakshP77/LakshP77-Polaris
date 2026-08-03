"use client";

import { OpportunityCard } from "@/components/opportunities/OpportunityCard";
import { getMatchedOpportunities } from "@/services/opportunities/matchingService";
import { getOpportunityById } from "@/services/opportunities/opportunityService";
import { getProfile } from "@/services/profile/profileService";

type OpportunityDetailClientProps = {
  id: string;
};

export function OpportunityDetailClient({ id }: OpportunityDetailClientProps) {
  const profile = getProfile();
  const opportunity = getOpportunityById(id);

  if (!profile || !opportunity) return null;

  const [matchedOpportunity] = getMatchedOpportunities(profile, [opportunity]);

  return <OpportunityCard opportunity={matchedOpportunity} />;
}
