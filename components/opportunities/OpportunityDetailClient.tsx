"use client";

import { OpportunityCard } from "@/components/opportunities/OpportunityCard";
import { useCareerProfile } from "@/components/profile/useCareerProfile";
import { getMatchedOpportunities } from "@/services/opportunities/matchingService";
import { getOpportunityById, isPostingId } from "@/services/opportunities/opportunityService";
import { SavedPostings } from "@/components/opportunities/SavedPostings";

type OpportunityDetailClientProps = {
  id: string;
};

export function OpportunityDetailClient({ id }: OpportunityDetailClientProps) {
  const profile = useCareerProfile();
  if (isPostingId(id)) return <SavedPostings key={id} id={id} />;
  const opportunity = getOpportunityById(id);

  if (!profile || !opportunity) return null;

  const [matchedOpportunity] = getMatchedOpportunities(profile, [opportunity]);

  return <OpportunityCard opportunity={matchedOpportunity} />;
}
