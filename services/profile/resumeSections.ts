import { resumeSourceLines, type ResumeExtraction } from "@/services/profile/careerProfileBuilder";

export type SectionKind = "education" | "skills" | "experience" | "project" | "leadership" | "other";
export type ResumeSection = { heading: string; headingId: number; kind: SectionKind; start: number; end: number };
export type HeadingCandidate = { text: string; id: number; kind?: SectionKind; context: string[] };
const canonical: Record<string, SectionKind> = {
  education: "education", skills: "skills", "technical skills": "skills", experience: "experience",
  "work experience": "experience", "professional experience": "experience", employment: "experience",
  projects: "project", "technical projects": "project", "selected projects": "project",
  leadership: "leadership", "leadership & involvement": "leadership", "leadership and involvement": "leadership",
};
export function headingCandidates(rawText: string): HeadingCandidate[] {
  const lines = resumeSourceLines(rawText);
  return lines.flatMap((text, index) => {
    const kind = canonical[text.toLowerCase().replace(/:$/, "")];
    const uppercase = text.length >= 3 && text.length <= 65 && /^[A-Z][A-Z &/\-]+:?$/.test(text);
    return kind || uppercase ? [{ text, id: index + 1, kind, context: lines.slice(Math.max(0, index - 1), index + 4) }] : [];
  });
}
export function sectionsFromHeadings(lines: string[], headings: { id: number; kind: SectionKind }[]): ResumeSection[] {
  const sorted = [...headings].sort((a, b) => a.id - b.id);
  if (new Set(sorted.map(item => item.id)).size !== sorted.length
    || sorted.some(item => !Number.isInteger(item.id) || item.id < 1 || item.id > lines.length)) throw new Error("Invalid section boundaries.");
  return sorted.map((item, index) => ({ heading: lines[item.id - 1], headingId: item.id, kind: item.kind,
    start: item.id + 1, end: (sorted[index + 1]?.id ?? lines.length + 1) - 1 }));
}
export function emptyExtraction(): ResumeExtraction {
  return { name: null, graduationYear: null, educationLines: [], skillLines: [], headingLines: [], contactLines: [], entries: [] };
}
export function lineRange(start: number, end: number): number[] {
  return end < start ? [] : Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

/** Independent warning heuristic, never a rule that creates or deletes entries. */
export function suspiciousEntryBoundaries(lines: string[], entry: ResumeExtraction["entries"][number]): number[] {
  const ids = entry.descriptionLines;
  const suspected: number[] = [];
  const bullet = /^[\u2022\u25cf\u25aa\u25e6\u2023*-]\s*/;
  let seenBullet = false;
  for (let index = 0; index < ids.length; index++) {
    const text = lines[ids[index] - 1];
    if (bullet.test(text)) seenBullet = true;
    else if (seenBullet && (/\b(?:19|20)\d{2}\b|\s\|\s/.test(text)
      || (text.split(/\s+/).length <= 8 && !/[.!?;:]$/.test(text) && /^[\u2022\u25cf\u25aa\u25e6\u2023*-]\s*/.test(lines[(ids[index + 1] ?? 0) - 1] ?? "")))
      && ids.slice(index + 1).some(id => bullet.test(lines[id - 1]))) suspected.push(ids[index]);
  }
  return suspected;
}
