"use client";

import { AppShell } from "@/components/layout/AppShell";
import { OpportunityList } from "@/components/opportunities/OpportunityList";
import { SavedPostings } from "@/components/opportunities/SavedPostings";
import { useCareerProfile } from "@/components/profile/useCareerProfile";
import { getMatchedOpportunities } from "@/services/opportunities/matchingService";
import { getOpportunities } from "@/services/opportunities/opportunityService";

export default function OpportunitiesPage() {
  const profile = useCareerProfile();

  const opportunities = profile
    ? getMatchedOpportunities(profile, getOpportunities())
    : [];

  return (
    <AppShell activeItem="opportunities" contentClassName="flex-1 min-w-0 p-4 md:p-8">
      <SavedPostings>
        {profile && (
          <details className="panel">
            <summary>Sample opportunities · Legacy skill scores</summary>
            <OpportunityList opportunities={opportunities} />
          </details>
        )}
      </SavedPostings>
    </AppShell>
  );
}
