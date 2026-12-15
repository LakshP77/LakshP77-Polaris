import type { Opportunity } from "@/types/opportunity";
import type { CareerProfile } from "@/types/profile";
import type { EvidenceReference, TailoringContext } from "@/types/tailoring";

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase();
}

function intersects(values: string[], relevantValues: Set<string>): boolean {
  return values.some((value) => relevantValues.has(normalize(value)));
}

/** Selects relevant tagged evidence and keeps untagged manual entries available. No prose generation. */
export function buildTailoringContext(
  profile: CareerProfile,
  opportunity: Opportunity,
  includeAll = false,
): TailoringContext {
  const requestedSkills = new Set(
    [...opportunity.requiredSkills, ...opportunity.preferredSkills].map(normalize),
  );
  const useFullProfile = includeAll || (opportunity.postingId !== undefined && requestedSkills.size === 0);
  const skills = profile.skills.filter((skill) => useFullProfile || requestedSkills.has(normalize(skill)));
  const experiences = profile.experiences.filter((experience) =>
    useFullProfile || experience.kind === "leadership" || experience.skills.length === 0 || intersects(experience.skills, requestedSkills),
  );
  const projects = profile.projects.filter((project) =>
    useFullProfile || project.skills.length === 0 || intersects(project.skills, requestedSkills),
  );
  const opportunityRoles = new Set(opportunity.targetRoles.map(normalize));
  const opportunityInterests = new Set(opportunity.interests.map(normalize));
  const targetRoles = profile.targetRoles.filter((role) => opportunityRoles.has(normalize(role)));
  const interests = profile.interests.filter((interest) => opportunityInterests.has(normalize(interest)));

  const evidence: EvidenceReference[] = [
    ...skills.map((label) => ({ kind: "skill" as const, label })),
    ...experiences.map((experience) => ({ kind: "experience" as const, sourceId: experience.id, label: `${experience.title} — ${experience.organization}` })),
    ...projects.map((project) => ({ kind: "project" as const, sourceId: project.id, label: project.name })),
    { kind: "education", label: profile.education },
    ...interests.map((label) => ({ kind: "interest" as const, label })),
    ...targetRoles.map((label) => ({ kind: "targetRole" as const, label })),
  ];

  return {
    candidateName: profile.name,
    opportunity,
    skills,
    experiences,
    projects,
    education: profile.education,
    graduationYear: profile.graduationYear,
    interests,
    targetRoles,
    evidence,
  };
}
