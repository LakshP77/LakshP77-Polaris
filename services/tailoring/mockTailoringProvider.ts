import type {
  EvidenceReference,
  TailoredApplication,
  TailoringContext,
  TailoringProvider,
} from "@/types/tailoring";

function evidenceFor(kind: EvidenceReference["kind"], sourceId?: number) {
  return (evidence: EvidenceReference) =>
    evidence.kind === kind && (sourceId === undefined || evidence.sourceId === sourceId);
}

export const mockTailoringProvider: TailoringProvider = {
  async generate(context: TailoringContext): Promise<TailoredApplication> {
    const evidenceSummary = [
      context.skills.length ? `My relevant skills include ${context.skills.join(", ")}.` : "",
      context.experiences.length ? `My experience includes ${context.experiences.map((item) => `${item.title} at ${item.organization}`).join(", ")}.` : "",
      context.projects.length ? `My relevant projects include ${context.projects.map((item) => item.name).join(", ")}.` : "",
      context.interests.length ? `My interests include ${context.interests.join(", ")}.` : "",
    ].filter(Boolean).join(" ");

    const body = [
      `Dear ${context.opportunity.company} Hiring Team,`,
      `I am writing to apply for the ${context.opportunity.title} opportunity at ${context.opportunity.company}.`,
      evidenceSummary,
      `Thank you for considering my application.`,
      `Sincerely,\n${context.candidateName}`,
    ].filter(Boolean).join("\n\n");

    return {
      opportunity: context.opportunity,
      resume: {
        name: context.candidateName,
        education: context.education,
        graduationYear: context.graduationYear,
        skills: [...context.skills],
        experiences: context.experiences.map((experience) => ({
          ...experience,
          skills: [...experience.skills],
          evidence: context.evidence.filter(evidenceFor("experience", experience.id)),
        })),
        projects: context.projects.map((project) => ({
          ...project,
          skills: [...project.skills],
          evidence: context.evidence.filter(evidenceFor("project", project.id)),
        })),
      },
      coverLetter: { body, evidence: [...context.evidence] },
      evidence: [...context.evidence],
    };
  },
};
