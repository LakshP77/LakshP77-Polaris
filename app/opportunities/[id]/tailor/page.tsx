import { notFound } from "next/navigation";

import { TailoringStudio } from "@/components/tailoring/TailoringStudio";
import { getOpportunities, getOpportunityById, getOpportunityId } from "@/services/opportunities/opportunityService";

export function generateStaticParams() {
  return getOpportunities().map((opportunity) => ({ id: getOpportunityId(opportunity) }));
}

export default async function TailorOpportunityPage(props: PageProps<"/opportunities/[id]/tailor">) {
  const { id } = await props.params;
  const opportunity = getOpportunityById(id);

  if (!opportunity) notFound();

  return <TailoringStudio opportunity={opportunity} />;
}
