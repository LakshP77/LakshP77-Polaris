import {
  opportunityFields, qualificationKinds, qualificationPriorities, roleFields,
  type JobAnalysis, type JobClaim, type Requirement,
} from "@/types/jobAnalysis";
import { isJobAnalysis } from "@/services/opportunities/jobAnalysisValidation";
import { extractQualifications } from "@/services/opportunities/jobExtraction";
import { facets, labels, passageKey } from "@/services/opportunities/jobAnalysisPrompt";
import { generateLabels, passages, type Failure, type Passage } from "@/services/opportunities/jobAnalysisTransport";

type Kind = typeof qualificationKinds[number];
type Review = {
  status: "review-required" | "partial";
  analysis: JobAnalysis;
  issues: string[];
};
type Rejected = { status: Failure; issues: string[] };
export type AnalysisResult = Review | Rejected;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function claim<T>(value: T, span: Passage, inferred = false): JobClaim<T> {
  return {
    value, evidence: [span], classification: inferred ? "inferred" : "explicit", review: "unreviewed",
  };
}

// A skill can be named verbatim while its priority is only implied.
// Treat the whole group conservatively unless the passage itself states force.
function explicitPriority(priority: string, quote: string) {
  if (priority === "preferred") {
    return /\b(?:prefer(?:red|able)?|optional|desirable|helpful|advantageous|a (?:plus|bonus)|nice to have)\b/i.test(quote);
  }
  return priority === "required" &&
    /\b(?:must|requir(?:e|es|ed|ements?)|mandatory|essential|minimum|need(?:ed)? to)\b/i.test(quote) &&
    !/\b(?:not required|optional|not mandatory)\b/i.test(quote);
}

// Only expand simple disjunctions. Examples, scoped modifiers, or mixed lists
// remain one verbatim requirement. Never distribute a threshold across choices.
function requirement(kind: Kind, quote: string): Requirement {
  const single = { kind, value: quote };
  if (!/\bor\b/i.test(quote) || /\b(?:such as|including|for example|and|years?|months?)\b|\d/i.test(quote)) return single;
  const body = quote.replace(/^.*?\b(?:either|using|know|with|in)\s+/i, "").replace(/[.!]$/, "");
  if (!/\sor\s/i.test(body)) return single;
  const choices = body.split(/\s*,\s*(?:or\s+)?|\s+or\s+/i);
  if (choices.length < 2 || choices.some(value => !value || value.split(/\s+/).length > 4)) return single;
  const [first, second, ...rest] = choices.map(value => ({ kind, value }));
  return { kind: "anyOf", items: [first, second, ...rest] };
}

function addFact(target: JobAnalysis, field: string, fact: JobClaim): boolean {
  const key = opportunityFields.find(name => name === field);
  if (key) {
    if (target.opportunity[key]) return false;
    target.opportunity[key] = fact;
    return true;
  }
  const roleKey = roleFields.find(name => name === field);
  if (roleKey) (target.role[roleKey] ??= []).push(fact);
  else if (field === "information" || field === "priorities") (target.employer[field] ??= []).push(fact);
  else return false;
  return true;
}

// A term appearing in a posting does not establish its use as a deadline.
// Reject dates tied only to education, pay periods or contract duration.
function compatible(field: string, passage: Passage, label: string, quote: string) {
  if (field === "applicationDeadline") {
    return /\b(?:deadline|apply (?:by|before|no later than)|applications? (?:close|due|accepted (?:through|until))|closing date)\b/i.test(passage.quote);
  }
  if (field === "employmentType") {
    return /\b(?:full[- ]time|part[- ]time|casual|permanent|intern(?:ship)?|contract(?:or)?|temporary|freelance|seasonal|apprentice(?:ship)?|fixed[- ]term)\b/i.test(quote);
  }
  if (field === "workArrangement") {
    return /\b(?:hybrid|remote|on[- ]?site|in[- ]person|work from home|in[- ]office|office[- ]based)\b/i.test(quote);
  }
  return field !== "toolsAndTechnologies" || !label.endsWith(".interpersonalSkill");
}

function failure(status: Failure, reason: string): Rejected {
  return { status, issues: [reason] };
}

// Recompute passages on replay. The model never supplies offsets or review state.
export function decodeJobAnalysis(sourceText: string, output: unknown): AnalysisResult {
  const parts = passages(sourceText);
  if (!isRecord(output) || Object.keys(output).length !== 2 || !isRecord(output.labels) ||
      !isRecord(output.facts) || Object.keys(output.facts).length !== facets.length) return failure("rejected", "Invalid envelope");
  const tags = output.labels;
  if (!parts.length || Object.keys(tags).length !== parts.length) return failure("incomplete", "Passage coverage");
  const analysis: JobAnalysis = { schemaVersion: 1, sourceText, opportunity: {}, qualifications: [], role: {}, employer: {} };
  const issues: string[] = [];
  for (const [index, span] of parts.entries()) {
    const id = String(index + 1);
    const tag = tags[passageKey(index + 1, span.quote)];
    if (typeof tag !== "string" || !labels.includes(tag)) return failure("rejected", "Invalid label at " + id);
    if (tag === "skip") continue;
    // Structural headings and metadata-only passages cannot support claims
    // about duties, applicant attributes or organizational goals.
    const prefix = sourceText.slice(0, span.start).split(/\r?\n/).pop() ?? "";
    if (/^\s*#{1,6}\s*$/.test(prefix) || span.quote.endsWith(":")) {
      issues.push("Heading used as evidence at " + id);
      continue;
    }
    if (tag === "priorities" && !/\b(?:mission|goals?|objectives?|values?|prioriti\w+|aim\w*|focus\w*|commit\w*|strategy|purpose|vision|strive\w*)\b/i.test(span.quote)) {
      issues.push("Unsubstantiated employer priority at " + id);
      continue;
    }
    const [level, category] = tag.split(".");
    const kind = qualificationKinds.find(name => name === category);
    const priority = qualificationPriorities.find(name => name === level);
    if (kind && priority) {
      analysis.qualifications.push({
        id, priority, ...claim(requirement(kind, span.quote), span, !explicitPriority(priority, span.quote)),
      });
    } else {
      const inferred = tag === "inferredPriority";
      addFact(analysis, inferred ? "priorities" : tag, claim(span.quote, span, inferred));
    }
  }

  for (const field of facets) {
    const values = output.facts[field];
    const max = opportunityFields.some(key => key === field) ? 1 : 6;
    if (!Array.isArray(values) || values.length > max) return failure("rejected", "Invalid field " + field);
    const seen = new Set<string>();
    for (const quote of values) {
      if (typeof quote !== "string" || !quote.trim() || quote.length > 240) {
        return failure("rejected", "Invalid quote in " + field);
      }
      const start = sourceText.indexOf(quote);
      // Reject ambiguous offsets, excerpts crossing boundaries, and substrings of words.
      const end = start + quote.length;
      const passage = parts.findIndex(span => span.start <= start && span.start + span.quote.length >= end);
      if (passage < 0 || sourceText.lastIndexOf(quote) !== start || seen.has(quote) ||
          /[\p{L}\p{N}]/u.test(sourceText[start - 1] ?? "") ||
          /[\p{L}\p{N}]/u.test(sourceText[end] ?? "") ||
          !compatible(field, parts[passage], String(tags[passageKey(passage + 1, parts[passage].quote)]), quote)) {
        issues.push("Unresolved or conflicting " + field + " quote");
        continue;
      }
      seen.add(quote);
      addFact(analysis, field, claim(quote, { start, quote }));
    }
  }
  if (!isJobAnalysis(analysis, "unreviewed")) return failure("rejected", "Phase 1 validation");
  // A job title or employer name alone is never a candidate qualification.
  // Withhold the entire analysis on this contradiction, not just the title.
  for (const fact of [analysis.opportunity.company, analysis.opportunity.role]) {
    if (fact && analysis.qualifications.some(item => item.evidence[0].start === fact.evidence[0].start &&
        item.evidence[0].quote === fact.value)) return failure("rejected", "Posting metadata classified as a qualification");
  }
  const metadata = Object.values(analysis.opportunity);
  const duties = analysis.role.responsibilities;
  if (duties) {
    analysis.role.responsibilities = duties.filter(duty => {
      let remainder = duty.value;
      for (const fact of metadata) remainder = remainder.replace(fact.value, "");
      if (/[\p{L}\p{N}]/u.test(remainder)) return true;
      issues.push("Metadata used as a responsibility");
      return false;
    });
    if (!analysis.role.responsibilities.length) delete analysis.role.responsibilities;
  }
  if (!analysis.qualifications.length && !Object.keys(analysis.role).length &&
      !Object.keys(analysis.opportunity).length && !Object.keys(analysis.employer).length) {
    return failure("incomplete", "No claims");
  }
  return { status: issues.length ? "partial" : "review-required", issues, analysis };
}

// Opt-in comparison only. This is deliberately not a JobAnalysis.
export function deterministicFallback(source: string) {
  return { method: "deterministic" as const, ...extractQualifications(source) };
}

export async function analyzeJob(source: string, signal?: AbortSignal) {
  const start = Date.now();
  if (source.length > 32000) return { ...failure("input-limit", "Source too long"), elapsedMs: 0 };
  const response = await generateLabels(passages(source), signal);
  const elapsedMs = Date.now() - start;
  if ("failure" in response) return { ...failure(response.failure, "No accepted generation"), elapsedMs };
  return {
    ...decodeJobAnalysis(source, response.output), elapsedMs, loadMs: response.loadMs, tokens: response.tokens,
  };
}
