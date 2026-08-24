"use client";

import { OpportunityCard } from "@/components/opportunities/OpportunityCard";
import { useCareerProfile } from "@/components/profile/useCareerProfile";
import { getMatchedOpportunities } from "@/services/opportunities/matchingService";
import { getOpportunityById } from "@/services/opportunities/opportunityService";

type OpportunityDetailClientProps = {
  id: string;
};

export function OpportunityDetailClient({ id }: OpportunityDetailClientProps) {
  const profile = useCareerProfile();
  const opportunity = getOpportunityById(id);

  if (!profile || !opportunity) return null;

  const [matchedOpportunity] = getMatchedOpportunities(profile, [opportunity]);

  return <OpportunityCard opportunity={matchedOpportunity} />;
}
