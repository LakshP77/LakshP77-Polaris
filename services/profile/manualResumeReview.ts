import type { CareerProfile } from "@/types/profile";
import { resumeSourceLines } from "@/services/profile/careerProfileBuilder";
import { headingCandidates, sectionsFromHeadings } from "@/services/profile/resumeSections";
import { validateProfile } from "@/services/profile/profileService";

export function createManualResumeReview(rawText: string, fileName: string, existing?: CareerProfile): CareerProfile {
  const lines = resumeSourceLines(rawText);
  const candidates = headingCandidates(rawText);
  const sections = sectionsFromHeadings(lines, candidates.map(item => ({ id: item.id, kind: item.kind ?? "other" })));
  const sourceReview = [
    ...(sections[0]?.headingId !== 1 ? [{ id: "header", heading: sections.length ? "Resume header" : "Entire resume (section boundaries not recognized)", startLine: 1, endLine: (sections[0]?.headingId ?? lines.length + 1) - 1, reviewed: false }] : []),
    ...sections.map(section => ({ id: `section-${section.headingId}`, heading: section.heading, startLine: section.start, endLine: section.end, reviewed: false })),
  ];
  const profile: CareerProfile = existing ? JSON.parse(JSON.stringify(existing)) : {
    name: "", education: "", graduationYear: 0, targetRoles: [], interests: [], skills: [], experiences: [], projects: [],
  };
  return { ...profile, resumeImport: { fileName, importedAt: new Date().toISOString(), rawText, sourceReview, warnings: [] } };
}

export function manualReviewWarnings(profile: CareerProfile): string[] {
  const warnings = (profile.resumeImport?.sourceReview ?? []).filter(section => !section.reviewed).map(section => `Not reviewed / unprocessed: ${section.heading} (lines ${section.startLine}-${section.endLine}).`);
  if (!profile.name.trim()) warnings.push("Missing candidate name.");
  if (!profile.education.trim()) warnings.push("Missing education.");
  if (!profile.graduationYear) warnings.push("Missing graduation year.");
  if (!profile.skills.length) warnings.push("No skills added.");
  if (!profile.experiences.some(entry => entry.kind !== "leadership")) warnings.push("No work/research experiences added.");
  if (!profile.experiences.some(entry => entry.kind === "leadership")) warnings.push("No leadership entries added.");
  if (!profile.projects.length) warnings.push("No projects added.");
  for (const [field, message] of Object.entries(validateProfile(profile))) {
    if (field.startsWith("experiences.") || field.startsWith("projects.")) warnings.push(`Incomplete ${field}: ${message}`);
  }
  return warnings;
}

/** Only split user-selected list text. No skill inference or synonym expansion. */
export function splitSelectedSkills(source: string): string[] {
  return [...new Set(source.split(/\r?\n/).flatMap(line => line.replace(/^[\u2022\u25cf\u25aa\u25e6\u2023*-]\s*/, "").replace(/^[^:]+:\s*/, "").split(/[,;|]/)).map(item => item.trim()).filter(Boolean))];
}
export function appendSource(current: string, selected: string): string {
  return current ? `${current}\n${selected}` : selected;
}
