import type { EvidenceReference, TailoredApplication, TailoringContext } from "@/types/tailoring";
import type { GeneratedTailoringOutput } from "@/services/tailoring/tailoringValidation";

function evidenceFor(context: TailoringContext, kind: EvidenceReference["kind"], sourceId?: number) {
  return context.evidence.filter((evidence) =>
    evidence.kind === kind && (sourceId === undefined || evidence.sourceId === sourceId),
  );
}

export function assembleTailoredApplication(
  output: GeneratedTailoringOutput,
  context: TailoringContext,
): TailoredApplication {
  const experiences = output.resume.experiences.map((generated) => {
    const source = context.experiences.find((item) => item.id === generated.id);
    if (!source) throw new Error("Unsupported experience reference.");
    return { ...source, description: generated.description, evidence: evidenceFor(context, "experience", source.id) };
  });
  const projects = output.resume.projects.map((generated) => {
    const source = context.projects.find((item) => item.id === generated.id);
    if (!source) throw new Error("Unsupported project reference.");
    return { ...source, description: generated.description, evidence: evidenceFor(context, "project", source.id) };
  });

  return {
    opportunity: context.opportunity,
    resume: {
      name: context.candidateName,
      education: context.education,
      graduationYear: context.graduationYear,
      skills: output.resume.skills,
      experiences,
      projects,
    },
    coverLetter: { body: output.coverLetter.body, evidence: [...context.evidence] },
    evidence: [...context.evidence],
  };
}