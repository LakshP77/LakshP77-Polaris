import type { Opportunity } from "@/types/opportunity";
import type { CareerProfile } from "@/types/profile";
import type { TailoredApplication } from "@/types/tailoring";
import { buildTailoringContext } from "@/services/tailoring/tailoringContextBuilder";
import { assembleTailoredApplication } from "@/services/tailoring/tailoredApplicationAssembler";

export function manualDraft(profile: CareerProfile, opportunity: Opportunity) {
  const context = buildTailoringContext(profile, opportunity, true);
  return assembleTailoredApplication({
    resume: { skills: context.skills, experiences: context.experiences, projects: context.projects },
    coverLetter: { body: "" },
  }, context);
}

// Freeze the original descriptions for the selected resume entries before editing.
export function withResumeSources(application: TailoredApplication, profile: CareerProfile) {
  const { resume } = application;
  const evidence = application.evidence.filter(item => {
    switch (item.kind) {
      case "experience": return resume.experiences.some(entry => entry.id === item.sourceId);
      case "project": return resume.projects.some(entry => entry.id === item.sourceId);
      case "skill": return resume.skills.some(skill => skill.toLowerCase() === item.label.toLowerCase());
      case "education": return Boolean(item.label);
      default: return false;
    }
  }).map(item => {
    if (item.kind !== "experience" && item.kind !== "project") return item;
    const entries = item.kind === "experience" ? profile.experiences : profile.projects;
    return { ...item, sourceText: entries.find(entry => entry.id === item.sourceId)?.description };
  });
  return { ...application, evidence };
}

export function loadDraft(id: string) {
  const key = `polaris.draft.v1.${id}`;
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return { key, raw, application: undefined };
    const application: TailoredApplication = JSON.parse(raw);
    const { resume, opportunity, coverLetter, evidence } = application;
    // Editable fields can be empty, unlike model responses.
    if (opportunity.postingId === id && typeof resume.name === "string" &&
        typeof coverLetter.body === "string" && Array.isArray(resume.skills) &&
        resume.skills.every(skill => typeof skill === "string") &&
        Array.isArray(resume.experiences) && Array.isArray(resume.projects) &&
        [...resume.experiences, ...resume.projects].every(entry => typeof entry.description === "string") &&
        Array.isArray(evidence) && evidence.every(item => typeof item.label === "string")) {
      return { key, raw, application };
    }
  } catch {
    // Keep unavailable or damaged drafts intact.
  }
  return null;
}
