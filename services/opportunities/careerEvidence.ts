import type { CareerProfile } from "@/types/profile";
import type { Requirement } from "@/types/jobAnalysis";

// Research and leadership already live in experiences or projects. Callers can
// supply separately recorded credentials without a storage migration.
export type EvidenceProfile = CareerProfile & { certifications?: readonly string[] };
export type EvidenceSource = {
  key: string;
  kind: "education" | "skill" | "experience" | "leadership" | "project" | "certification";
  label: string;
};

export type CareerEvidence = {
  source: EvidenceSource;
  field: "education" | "skills" | "description" | "title" | "certifications";
  quote: string;
  relation: "direct" | "related technology" | "limited";
};

export function normalize(value: string) {
  return value.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");
}

// Direction matters. No inference across adjacent technologies or job titles.
const supports = new Map([
  ["postgresql", "sql"], ["sqlite", "sql"], ["mysql", "sql"],
]);

function contains(text: string, term: string) {
  const literal = term.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");
  return new RegExp("(?<![\\p{L}\\p{N}+#.])" + literal + "(?![\\p{L}\\p{N}+#]|\\.[a-z])", "u").test(normalize(text));
}

type Leaf = Extract<Requirement, { value: string }>;

export function evidenceFor(leaf: Leaf, profile: EvidenceProfile): CareerEvidence[] {
  const { kind } = leaf;
  const raw = normalize(leaf.value);
  const threshold = /^(?:at least )?(?:\d+\+?|one|two|three|four|five) (?:years?|months?) (?:of )?/;
  const term = raw.replace(threshold, "").replace(/^(?:experience|proficiency|knowledge) (?:in|with|using) /, "");
  const limited = threshold.test(raw);
  const results = new Map<string, CareerEvidence>();

  function add(source: EvidenceSource, field: CareerEvidence["field"], quote: string,
    relation: CareerEvidence["relation"] = "direct") {
    const existing = results.get(source.key);
    if (existing && (existing.relation === "direct" || relation === "limited")) return;
    results.set(source.key, { source, field, quote, relation: limited ? "limited" : relation });
  }

  if (kind === "education") {
    if (profile.education && contains(profile.education, term) &&
        !/\b(?:no|not|planned|incomplete)\b/i.test(profile.education)) {
      add({ key: "education", kind, label: "Education" }, "education", profile.education);
    }
  } else if (kind === "certification") {
    for (const credential of profile.certifications ?? []) {
      if (normalize(credential) === term) {
        add({ key: "certification:" + term, kind, label: credential }, "certifications", credential);
      }
    }
  } else {
    function checkSkills(source: EvidenceSource, skills: string[]) {
      for (const quote of skills) {
        const skill = normalize(quote);
        if (skill !== term && supports.get(skill) !== term) continue;
        const weak = kind === "experience" && source.kind !== "experience";
        add(source, "skills", quote, weak ? "limited" : skill === term ? "direct" : "related technology");
      }
    }
    checkSkills({ key: "skills", kind: "skill", label: "Profile skills" }, profile.skills);
    for (const entry of [...profile.experiences, ...profile.projects]) {
      const source: EvidenceSource = "title" in entry
        ? { key: "experience:" + entry.id, kind: entry.kind ?? "experience", label: entry.title + " — " + entry.organization }
        : { key: "project:" + entry.id, kind: "project", label: entry.name };
      checkSkills(source, entry.skills);
      if (kind === "experience" && "title" in entry && normalize(entry.title) === term) {
        add(source, "title", entry.title, source.kind === "leadership" ? "limited" : "direct");
      }
      // An action in prose is a lead for review, not a verified competency.
      for (const clause of entry.description.split(/[\n;]|(?<=[.!?])\s+/)) {
        if (term.length < 2 || !contains(clause, term) ||
            !/^\s*[•*-]?\s*(?:i )?(?:used|built|implemented|analyzed|developed|conducted|designed|led|delivered|managed|deployed|wrote|created|presented|maintained)\b/i.test(clause) ||
            /\b(?:without|never|not|no|planned|considered|avoided|instead|unlike|another team|might|would)\b/i.test(clause)) continue;
        add(source, "description", clause, "limited");
      }
    }
  }
  return [...results.values()];
}
