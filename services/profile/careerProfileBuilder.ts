import type { CareerProfile } from "@/types/profile";

export type ResumeDraft = { profile: CareerProfile; rawText: string; warnings: string[]; report?: import("@/services/profile/ollamaResumeExtractor").ResumeExtractionReport };
export type SourceReference = { line: number; text: string };
export type ResumeExtraction = {
  name: SourceReference | null;
  graduationYear: SourceReference | null;
  educationLines: number[];
  skillLines: number[];
  headingLines: number[];
  contactLines: number[];
  entries: {
    kind: "experience" | "project" | "leadership";
    title: SourceReference | null;
    organization: SourceReference | null;
    dates: SourceReference | null;
    location: SourceReference | null;
    headerLines: number[];
    descriptionLines: number[];
  }[];
};
export const MAX_RESUME_CHARACTERS = 40_000;
export const MAX_RESUME_LINES = 600;
export function resumeSourceLines(rawText: string): string[] {
  if (!rawText.trim() || rawText.length > MAX_RESUME_CHARACTERS) throw new Error("Resume text is empty or exceeds the 40,000-character import limit.");
  const lines = rawText.replace(/\r/g, "").split("\n").map(line => line.trim()).filter(Boolean);
  if (lines.length > MAX_RESUME_LINES) throw new Error("Resume exceeds the 600-line import limit. Split it before importing.");
  return lines;
}
const bullet = /^[\u2022\u25cf\u25aa\u25e6\u2023*-]\s*/;
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function exactKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every(key => key in value);
}

/** Validate source selections, then copy source text. The model never writes descriptions. */
export function buildResumeDraft(rawText: string, output: unknown): ResumeDraft {
  const lines = resumeSourceLines(rawText);
  const used = new Set<number>();
  const owners = new Map<number, string>();
  const warnings: string[] = [];
  function ids(value: unknown): number[] {
    if (!Array.isArray(value) || value.some(id => !Number.isInteger(id) || id < 1 || id > lines.length)
      || new Set(value).size !== value.length) throw new Error("Extraction contains invalid or duplicate source line IDs.");
    return [...value].sort((a, b) => a - b);
  }
  function claim(list: number[], owner: string): string {
    for (const id of list) {
      if (owners.has(id)) throw new Error("Extraction assigns a source line to multiple sections or entries.");
      owners.set(id, owner); used.add(id);
    }
    return list.map(id => lines[id - 1]).join("\n");
  }
  function reference(value: unknown, allowed?: number[]): string {
    if (value === null) return "";
    if (!record(value) || !exactKeys(value, ["line", "text"]) || !Number.isInteger(value.line)
      || typeof value.text !== "string" || !value.text.trim()) throw new Error("Extraction contains an invalid field reference.");
    const line = value.line as number;
    if (!lines[line - 1]?.includes(value.text) || (allowed && !allowed.includes(line))) {
      throw new Error("Extraction contains a field unsupported by its source header.");
    }
    used.add(line);
    return value.text;
  }
  if (!record(output) || !exactKeys(output, ["name", "graduationYear", "educationLines", "skillLines", "headingLines", "contactLines", "entries"])
    || !Array.isArray(output.entries) || output.entries.length > lines.length) throw new Error("Resume extraction did not match the required structure.");
  const educationIds = ids(output.educationLines);
  const education = claim(educationIds, "education");
  const skillIds = ids(output.skillLines);
  claim(skillIds, "skills");
  const headingIds = ids(output.headingLines);
  const contactIds = ids(output.contactLines);
  for (const id of [...headingIds, ...contactIds]) {
    if (bullet.test(lines[id - 1])) throw new Error("Extraction classified a bullet as a heading or contact detail.");
  }
  claim(headingIds, "headings"); claim(contactIds, "contact");
  const skills = [...new Map(skillIds.flatMap(id => lines[id - 1].replace(bullet, "")
    .replace(/^[^:]+:\s*/, "").split(/[,;|]/).map(item => item.trim()).filter(Boolean))
    .map(skill => [skill.toLowerCase(), skill])).values()];
  function mentioned(text: string): string[] {
    return skills.filter(skill => new RegExp(`(?:^|[^\\w])${skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[^\\w])`, "i").test(text));
  }
  const experiences: CareerProfile["experiences"] = [];
  const projects: CareerProfile["projects"] = [];
  output.entries.forEach((entry, index) => {
    if (!record(entry) || !exactKeys(entry, ["kind", "title", "organization", "dates", "location", "headerLines", "descriptionLines"])
      || !["experience", "project", "leadership"].includes(String(entry.kind))) throw new Error("Extraction contains an invalid entry.");
    const headerIds = ids(entry.headerLines);
    const sourceHeader = claim(headerIds, `entry ${index} header`);
    const description = claim(ids(entry.descriptionLines), `entry ${index} description`);
    const title = reference(entry.title, headerIds);
    const organization = reference(entry.organization, headerIds);
    const dates = reference(entry.dates, headerIds) || undefined;
    const location = reference(entry.location, headerIds) || undefined;
    if (!title || !description || (entry.kind !== "project" && !organization)) warnings.push(`Entry ${index + 1} has missing fields. Review its source.`);
    const entrySkills = mentioned(`${sourceHeader}\n${description}`);
    if (entry.kind === "project") projects.push({ id: projects.length + 1, name: title, description, dates, sourceHeader, skills: entrySkills });
    else experiences.push({ id: experiences.length + 1, title, organization, description, dates, location, sourceHeader,
      skills: entrySkills, kind: entry.kind as "experience" | "leadership" });
  });
  const name = reference(output.name);
  const year = reference(output.graduationYear, educationIds);
  if (year && !/^(19|20)\d{2}$/.test(year)) throw new Error("Graduation year must reference a four-digit year in education.");
  const unassigned = lines.map((line, index) => ({ line, id: index + 1 })).filter(item => !used.has(item.id));
  if (unassigned.length) warnings.push(`Partial extraction: ${unassigned.length} unassigned source lines:\n${unassigned.map(item => `${item.id}: ${item.line}`).join("\n")}`);
  if (!name || !education || !year) warnings.push("Name, education, or graduation year needs review. Missing values were not inferred.");
  if (!experiences.length && !projects.length) warnings.push("No career entries were extracted. Review the full source before replacing career evidence.");
  if (!skills.length) warnings.push("No listed skills were extracted.");
  warnings.push("Local model classification requires review. Source references prevent invented text but cannot prove correct grouping, skill-section classification, or completeness.");
  return { rawText, warnings, profile: { name, education, graduationYear: year ? Number(year) : 0,
    interests: [], targetRoles: [], skills, experiences, projects } };
}
export function buildCareerProfile(rawText: string, output: unknown): CareerProfile {
  return buildResumeDraft(rawText, output).profile;
}
