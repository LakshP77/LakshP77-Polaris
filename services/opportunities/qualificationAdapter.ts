import type { JobAnalysis, JobQualification, Requirement } from "@/types/jobAnalysis";
import type { Posting } from "@/services/opportunities/postings";
import { extractQualifications } from "@/services/opportunities/jobExtraction";

type Extraction = ReturnType<typeof extractQualifications>;

// Only the saved posting's user-entered/confirmed list is trusted. Free text
// from an extractor (including edited suggestions) has no recorded confirmation.
export function postingAnalysis(posting: Posting, extraction?: Extraction): JobAnalysis {
  const suggestions = extraction ?? extractQualifications(posting.description);
  let sourceText = posting.description;
  const qualifications: JobQualification[] = [];
  const seen = new Set<string>();
  function append(text: string, section: string) {
    // Keep edited fields as distinct sources, even if absent from the original.
    sourceText += "\n" + section + "\n";
    const start = sourceText.length;
    sourceText += text;
    return { section, quote: text, start };
  }
  for (const raw of posting.requiredSkills) {
    const skill = raw.trim();
    if (!skill || seen.has(skill.toLowerCase())) continue;
    seen.add(skill.toLowerCase());
    const leaf = (value: string): Requirement => ({ kind: "technicalSkill", value });
    const choices = skill.split(/\s+or\s+/i);
    const value: Requirement = choices.length === 2 && !/[,;]|\band\b/i.test(skill)
      ? { kind: "anyOf", items: [leaf(choices[0]), leaf(choices[1])] }
      : leaf(skill);
    qualifications.push({
      id: "skill-" + seen.size, priority: "required", value,
      evidence: [append(skill, "Confirmed required skills")],
      classification: "explicit", review: "confirmed", confirmedBy: "user",
    });
  }
  for (const field of ["required", "preferred", "eligibility"] as const) {
    const text = posting[field] ?? suggestions[field];
    for (const line of text.split(/\r?\n/).map(item => item.trim()).filter(Boolean)) {
      qualifications.push({
        id: field + "-" + qualifications.length,
        priority: field === "eligibility" ? "unspecified" : field,
        value: { kind: field === "eligibility" ? "eligibility" : "other", value: line },
        classification: "inferred", review: "unreviewed",
        evidence: [append(line, "Suggested " + field)],
      });
    }
  }
  return {
    schemaVersion: 1, postingId: posting.id, sourceText,
    opportunity: {}, qualifications, role: {}, employer: {},
  };
}
