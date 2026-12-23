import type { JobAnalysis, JobQualification, Requirement } from "@/types/jobAnalysis";
import { isJobAnalysis } from "@/services/opportunities/jobAnalysisValidation";
import {
  evidenceFor, normalize, type CareerEvidence, type EvidenceProfile, type EvidenceSource,
} from "@/services/opportunities/careerEvidence";

export type Support = "supported" | "partial" | "notDemonstrated" | "needsClarification" | "notApplicable";

export type Assessment = {
  requirement: Requirement;
  status: Support;
  reason: string;
  evidence: CareerEvidence[];
  children: Assessment[];
};
export type Finding = Assessment & { qualification: JobQualification };

function assess(requirement: Requirement, profile?: EvidenceProfile): Assessment {
  function result(status: Support, reason: string, evidence: CareerEvidence[] = [], children: Assessment[] = []): Assessment {
    return { requirement, status, reason, evidence, children };
  }
  if ("items" in requirement) {
    const children = requirement.items.map(child => assess(child, profile));
    const any = requirement.kind === "anyOf";
    const has = (status: Support) => children.some(item => item.status === status);
    if (has("notApplicable")) {
      return result("notApplicable", "Review conditions separately without changing the group logic.", [], children);
    }
    const complete = any ? has("supported") : children.every(item => item.status === "supported");
    const contributing = any && complete ? children.filter(item => item.status === "supported") : children;
    const evidence = Array.from(new Map(contributing.flatMap(item => item.evidence)
      .map(ref => [JSON.stringify(ref), ref])).values());
    if (complete) return result("supported", any ? "At least one alternative is supported." : "Every component is supported.", evidence, children);
    if (evidence.length) return result("partial", "Some evidence exists, but the full requirement is unverified.", evidence, children);
    if (has("needsClarification")) return result("needsClarification", "Resolve the uncertain components.", [], children);
    return result("notDemonstrated", "No component has supporting evidence.", [], children);
  }
  if (requirement.kind === "eligibility" || requirement.kind === "workCondition") {
    return result("notApplicable", "Outside career coverage. Confirm directly with the candidate.");
  }
  if (!profile) return result("needsClarification", "No career profile is available.");
  const term = normalize(requirement.value);
  if (requirement.kind === "other" || /^(?:pm|ba|ai|tbd|n\/a|unknown|experience|degree|skills?|certification)$/.test(term) ||
      /\b(?:such as|for example|including)\b/.test(term) ||
      !/[\p{L}]/u.test(term) || /\b(?:with|in|of|using|years?|months?)$/.test(term) || /\b(?:or|and)\b/.test(term)) {
    return result("needsClarification", "Resolve the ambiguous wording or split it into structured components.");
  }
  const evidence = evidenceFor(requirement, profile);
  if (evidence.some(item => item.relation !== "limited")) {
    return result("supported", "A profile field lists this qualification or a defined supporting technology.", evidence);
  }
  if (evidence.length) return result("partial", "Related evidence only. Verify scope, context or duration.", evidence);
  return result("notDemonstrated", "No qualifying evidence was found in the recorded profile.");
}

function coverage(findings: Finding[], priority: "required" | "preferred") {
  const items = findings.filter(item => item.qualification.priority === priority);
  const count = (status: Support) => items.filter(item => item.status === status).length;
  return {
    total: items.length, supported: count("supported"), partial: count("partial"),
    missing: count("notDemonstrated"), uncertain: count("needsClarification"),
  };
}

function highlights(findings: Finding[]) {
  const keywords = new Map<string, string>();
  const entries = new Map<string, { source: EvidenceSource; qualificationIds: Set<string> }>();
  function visit(item: Assessment, id: string) {
    if (item.status !== "supported" && item.status !== "partial") return;
    if ("items" in item.requirement) {
      for (const child of item.children) {
        if (item.requirement.kind === "anyOf" && item.status === "supported" && child.status !== "supported") continue;
        visit(child, id);
      }
      return;
    }
    for (const ref of item.evidence) {
      if (ref.relation === "limited") continue;
      if (ref.field === "skills" || ref.field === "certifications") keywords.set(normalize(ref.quote), ref.quote);
      if (!["leadership", "experience", "project"].includes(ref.source.kind)) continue;
      const entry = entries.get(ref.source.key) ?? { source: ref.source, qualificationIds: new Set<string>() };
      entry.qualificationIds.add(id);
      entries.set(ref.source.key, entry);
    }
  }
  for (const item of findings) {
    if (item.qualification.priority !== "unspecified") visit(item, item.qualification.id);
  }
  const emphasize = Array.from(entries.values(), entry => ({
    source: entry.source, qualificationIds: Array.from(entry.qualificationIds),
  })).sort((a, b) => b.qualificationIds.length - a.qualificationIds.length);
  return { emphasize, strongest: emphasize.filter(item => item.qualificationIds.length === emphasize[0].qualificationIds.length),
    resumeKeywords: Array.from(keywords.values()) };
}

// Provider-independent, read-only comparison. Invalid review states or broken
// evidence spans must never silently affect a coverage denominator.
export function compareQualifications(analysis: JobAnalysis, profile?: EvidenceProfile) {
  if (!isJobAnalysis(analysis)) throw new TypeError("Invalid job analysis or review state.");
  return compareSubset(analysis, "confirmed", profile);
}

// A separate read-only projection. Never synthesize confirmation or write
// provisional findings into the posting, tailoring inputs or saved profile.
export function previewQualifications(analysis: JobAnalysis, profile?: EvidenceProfile) {
  if (!isJobAnalysis(analysis)) throw new TypeError("Invalid job analysis or review state.");
  return compareSubset(analysis, "unreviewed", profile);
}

function compareSubset(analysis: JobAnalysis, state: "confirmed" | "unreviewed", profile?: EvidenceProfile) {
  const selected = analysis.qualifications.filter(item => item.review === state);
  const evaluated = selected.map(qualification => ({ qualification, ...assess(qualification.value, profile) }));
  const conditions = evaluated.filter(item => item.status === "notApplicable");
  const findings = evaluated.filter(item => item.status !== "notApplicable");
  const byStatus = (status: Support) => findings.filter(item => item.status === status);
  const unclear = (item: Assessment): boolean => item.status === "needsClarification" ||
    (item.status === "partial" && item.children.some(unclear));
  return {
    coverage: { required: coverage(findings, "required"), preferred: coverage(findings, "preferred") },
    conditions,
    suggestions: analysis.qualifications.filter(item => item.review === "unreviewed"),
    findings,
    insights: {
      demonstrated: byStatus("supported"), partial: byStatus("partial"),
      missing: byStatus("notDemonstrated"),
      clarify: findings.filter(item => unclear(item) || item.qualification.priority === "unspecified"),
      ...highlights(findings),
    },
  };
}
