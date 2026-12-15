"use client";

import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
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
    <AppShell activeItem="opportunities">
      <PageHeader
        eyebrow="Career operating system"
        title="Opportunities"
        description="Postings are saved in this browser."
      />

      <div className="mt-7"><SavedPostings /></div>
      {profile && <>
        <h3 className="mt-10 text-xl font-semibold">Recommended Opportunities</h3>
        <OpportunityList opportunities={opportunities} />
      </>}
    </AppShell>
  );
}
