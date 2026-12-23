import { notFound } from "next/navigation";

import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { OpportunityDetailClient } from "@/components/opportunities/OpportunityDetailClient";
import {
  getOpportunities,
  getOpportunityById,
  getOpportunityId,
  isPostingId,
} from "@/services/opportunities/opportunityService";

export function generateStaticParams() {
  return getOpportunities().map((opportunity) => ({
    id: getOpportunityId(opportunity),
  }));
}

export default async function OpportunityDetailPage(
  props: PageProps<"/opportunities/[id]">,
) {
  const { id } = await props.params;
  const opportunity = getOpportunityById(id);

  if (!opportunity && !isPostingId(id)) {
    notFound();
  }

  return (
    <AppShell activeItem="opportunities" contentClassName="flex-1 min-w-0 p-4 md:p-8">
      {opportunity && <PageHeader
        eyebrow="Career operating system"
        title="Recommended Opportunities"
      />}

      <div className="mt-6">
        <OpportunityDetailClient id={id} />
      </div>
    </AppShell>
  );
}
