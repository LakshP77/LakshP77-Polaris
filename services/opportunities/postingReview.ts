import { extractQualifications, skillsIn, explicitDeadline } from "@/services/opportunities/jobExtraction";
import { postingAnalysis } from "@/services/opportunities/qualificationAdapter";
import type { Posting } from "@/services/opportunities/postings";
import type { JobAnalysis, JobClaim, JobQualification, Requirement } from "@/types/jobAnalysis";

export type JobFields = {
  company: string; title: string; location: string; arrangement: string;
  compensation: string; deadline: string; description: string; link: string;
};

export function readFields(item?: Posting): JobFields {
  const info = item?.analysis?.opportunity;
  return {
    company: item?.company ?? "", title: item?.title ?? "", location: info?.location?.value ?? "",
    arrangement: info?.workArrangement?.value ?? "", compensation: info?.compensation?.value ?? "",
    deadline: item?.deadline ?? "", description: item?.description ?? "", link: item?.link ?? "",
  };
}

export function detectFields(fields: JobFields) {
  const text = fields.description;
  const label = (pattern: string) => text.match(new RegExp("^(?:" + pattern + ")\\s*:[ \\t]*([^\\r\\n]+)", "im"))?.[1].trim() ?? "";
  return {
    ...fields,
    company: fields.company || label("company|employer"),
    title: fields.title || label("job title|role|title|position"),
    location: fields.location || label("location|office"),
    arrangement: fields.arrangement || label("work arrangement|work model") ||
      (fields.location + "\n" + text).match(/\b(?:hybrid|remote|on[- ]site)\b/i)?.[0] || "",
    compensation: fields.compensation || label("salary|compensation|pay range|pay") ||
      text.match(/^[£$€][\d,.]+(?:\s*[-–—]\s*[£$€]?[\d,.]+)?[^\n]{0,28}$/m)?.[0] || "",
    deadline: fields.deadline || explicitDeadline(text),
  };
}

export function requirementName(value: Requirement): string {
  return "items" in value
    ? value.items.map(item => "items" in item ? "(" + requirementName(item) + ")" : item.value)
      .join(value.kind === "anyOf" ? " or " : " and ")
    : value.value;
}

export function leaves(value: Requirement): Extract<Requirement, { value: string }>[] {
  return "items" in value ? value.items.flatMap(leaves) : [value];
}

export function alternatives(values: string[], kind: Extract<Requirement, { value: string }>["kind"]): Requirement {
  const items = Array.from(new Set(values.map(value => value.trim()).filter(Boolean))).map(value => ({ value, kind }));
  const [first, second, ...rest] = items;
  if (!first) throw new Error("Enter a qualification.");
  return second ? { kind: "anyOf", items: [first, second, ...rest] } : first;
}

// Keep compact bullet headings and their supporting prose together. Use
// original slices (including CRLF) so review evidence remains verifiable.
function passages(value: string, source: string) {
  const blocks: string[] = [];
  for (const raw of value.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const last = blocks.at(-1);
    if (last && /^[•*-]/.test(last) && !/^[•*-]/.test(line) &&
        /^(?:you\b|your\b|whether\b|we expect\b|this\b|passionate\b)/i.test(line) &&
        (last.includes("\n") || last.split(/\s+/).length <= 8)) {
      const start = source.indexOf(last);
      const end = source.indexOf(line, start + last.length);
      if (start >= 0 && end >= 0 && !source.slice(start + last.length, end).trim()) {
        blocks[blocks.length - 1] = source.slice(start, end + line.length);
        continue;
      }
    }
    blocks.push(line);
  }
  return blocks;
}

const competencies: [RegExp, string][] = [
  [/\b(?:communicator|communication skills)\b/i, "Communication"],
  [/\b(?:self[- ]starter|takes? initiative|taking charge|ownership)\b/i, "Initiative and ownership"],
  [/\b(?:adaptability|adaptable|changing routines|quick to learn)\b/i, "Adaptability"],
  [/\b(?:organization(?:al)? (?:skills|&)|time management|manage (?:your|their) time)\b/i, "Organization and time management"],
  [/\b(?:team player|teamwork)\b/i, "Teamwork"],
];

function normalizePassage(text: string): Requirement[] {
  const result: Requirement[] = [];
  const field = text.match(/\b([\w-]+)[ -]related education\b/i);
  if (field) result.push({ kind: "education", value: field[1] + "-related education" });
  for (const [pattern, value] of competencies) {
    if (pattern.test(text)) result.push({ kind: "interpersonalSkill", value });
  }
  for (const line of text.split(/\r?\n/)) {
    if (field && /\beducation\b/i.test(line)) {
      for (const skill of skillsIn(line)) result.push({ kind: social.test(skill) ? "interpersonalSkill" : "technicalSkill", value: skill });
      continue;
    }
    const terms = suggestions(line);
    for (const term of terms) {
      if ("value" in term && term.kind === "other" && (result.length || text.includes("\n"))) continue;
      if ("value" in term && term.kind === "other" && term.value.length > 100) {
        result.push({ ...term, value: term.value.slice(0, 95).replace(/\s+\S*$/, "") + "…" });
      } else result.push(term);
    }
  }
  return result.length ? result : [{ kind: "other", value: text.split("\n")[0].replace(/^[•*\s-]+/, "").trim() || text }];
}

const social = /^(?:communication|leadership|collaboration|problem solving|teamwork)$/i;
function suggestions(line: string): Requirement[] {
  const clean = line.replace(/^[•*\s-]+/, "").replace(/^(?:preferred|required|requirements|minimum qualifications|nice to have)(?: skills| qualifications)?\s*:\s*/i, "");
  if (!clean) return [];
  if (/\b(?:education|degree|diploma|phd|bachelor|master's|enrolled|coursework)\b/i.test(clean)) return [{ kind: "education", value: clean }];
  if (/\b(?:certification|certified|licen[sc]e)\b/i.test(clean)) return [{ kind: "certification", value: clean }];
  if (/\b(?:years?|months?)\b/i.test(clean)) return [{ kind: "experience", value: clean }];
  const simple = clean.replace(/[.!]$/, "").split(/\s+or\s+/i);
  if (simple.length > 1 && simple.every(word => /^[\w.+#-]+$/.test(word))) return [alternatives(simple, "technicalSkill")];
  const skills = skillsIn(clean.replace(/\b(?:a|with)\s+spark\b/gi, ""));
  for (const tool of clean.match(/\b(?:no|low)[- ]code\b/gi) ?? []) skills.push(tool);
  if (/\bteamwork\b/i.test(clean)) skills.push("Teamwork");
  if (/\bcommunicator\b/i.test(clean)) skills.push("communication");
  if (!skills.includes("Teamwork") && /\bteam player\b/i.test(clean)) skills.push("Teamwork");
  // Group only adjacent choices within a list. Other skills on the same line
  // remain independent. Review is always required.
  const tokens = [...skills, ...(/\bR\b/.test(clean) ? ["R"] : [])]
    .map(value => ({ value, at: clean.toLowerCase().search(new RegExp("(?<![\\w+#])" +
      value.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&") + "(?![\\w+#])", "i")) }))
    .sort((a, b) => a.at - b.at);
  if (!tokens.length) {
    return [{ kind: /experience/i.test(clean) ? "experience" : "other", value: clean }];
  }
  const result: Requirement[] = [];
  let pending: string[] = [];
  for (const [index, token] of tokens.entries()) {
    pending.push(token.value);
    const next = tokens[index + 1];
    const between = next ? clean.slice(token.at + token.value.length, next.at).trim() : "";
    const serialOr = between === "," && /^(?:[\w.+#-]+,\s*)+or\s+/i.test(clean.slice(next.at));
    if (next && (serialOr || /^(?:,?\s*or|\/)$/i.test(between))) continue;
    const list = clean.slice(tokens[index + 1 - pending.length].at, token.at + token.value.length);
    if (pending.length > 1 && (/\bor\b/i.test(list) || /^(?:[\w.+#]+\/){2,}/.test(list))) {
      result.push(alternatives(pending, "technicalSkill"));
    } else {
      for (const value of pending) result.push({ kind: social.test(value) ? "interpersonalSkill" : "technicalSkill", value });
    }
    pending = [];
  }
  return result;
}

// Only a complete, literal list can be reviewed in bulk. Prose, inferred
// synonyms, unclear separators and conditions stay in individual review.
function explicitList(line: string, candidates: Requirement[]) {
  const clean = line.replace(/^(?:[•*-]|\d+[.)])\s*/, "")
    .replace(/^(?:required|preferred|minimum qualifications|requirements|nice to have)(?: skills| qualifications)?\s*:\s*/i, "")
    .replace(/\.$/, "").trim().toLowerCase();
  if (!candidates.length || candidates.some(value => leaves(value).some(leaf =>
    leaf.kind !== "technicalSkill" && leaf.kind !== "interpersonalSkill"))) return false;
  const literal = candidates.map(requirementName).join(", ").toLowerCase();
  return clean.replace(/\s+/g, " ").replace(/,\s*/g, ", ") === literal;
}

export function bulkEligible(q: JobQualification) {
  return q.review === "unreviewed" && q.classification === "explicit" && q.priority !== "unspecified" &&
    leaves(q.value).every(v => v.kind === "technicalSkill" || v.kind === "interpersonalSkill");
}

export function reviewSelected(rows: JobQualification[], selected: Set<string>, decision: "confirmed" | "rejected") {
  const taken = new Set(rows.filter(q => q.review === "confirmed").map(q => requirementName(q.value).toLowerCase()));
  return rows.map((q): JobQualification => {
    if (!selected.has(q.id) || !bulkEligible(q)) return q;
    if (decision === "rejected") return { ...q, review: "rejected" };
    const name = requirementName(q.value).toLowerCase();
    if (taken.has(name)) return q;
    taken.add(name);
    return { ...q, classification: "explicit", review: "confirmed", confirmedBy: "user" };
  });
}

function span(text: string, quote: string) {
  return { quote, start: text.indexOf(quote) };
}

function roleData(text: string): JobAnalysis["role"] {
  const role: JobAnalysis["role"] = {};
  let duties = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^#+\s*/, "");
    if (!line) continue;
    if (/^(?:(?:key |primary |job )?responsibilities|duties|(?:engineering )?deliverables|what you(?:.ll| will) (?:do|contribute).*)[:]?$/i.test(line)) {
      duties = true;
      continue;
    }
    if (/^#/.test(raw) || /:$/.test(line) || /^(?:requirements|qualifications|benefits|preferred|minimum|what we|about |equal opportunity|e-verify)/i.test(line)) duties = false;
    if (/\b(?:eeo|e-verify|equal (?:employment )?opportunity|affirmative action)\b/i.test(line)) duties = false;
    if (duties) (role.responsibilities ??= []).push({
      value: line, evidence: [span(text, line)], classification: "explicit", review: "unreviewed",
    });
  }
  const relevant = text.split(/\r?\n/).filter(line => !/\b(?:eeo|e-verify|equal (?:employment )?opportunity|affirmative action)\b/i.test(line)).join("\n");
  for (const [key, re] of [
    ["industryTerminology", /\b(?:fintech|banking|lending|brokerage|regulatory reporting|accounting|telemetry|survey methodology|experimental design|market research|user research|product roadmap|product strategy|customer research|risk management|incident response|observability|clinical trials)\b/gi],
    ["toolsAndTechnologies", /\b(?:BigQuery|Redash|Kafka|Airflow|Excel|Salesforce|GitHub|Docker|Kubernetes|Terraform|Tableau|Power BI|Figma|Jira)\b/gi],
  ] as const) {
    for (const value of new Set(relevant.match(re))) {
      (role[key] ??= []).push({ value, evidence: [span(text, value)], classification: "explicit", review: "unreviewed" });
    }
  }
  for (const [pattern, value] of [
    [/\b(?:product )?roadmap\b/i, "Product roadmapping"],
    [/\bprioritiz(?:e|ing|ation)\b/i, "Prioritization"],
    [/\bcompetitive analys(?:is|es)\b/i, "Competitive analysis"],
    [/\bstakeholders?\b/i, "Stakeholder management"],
  ] as const) {
    const duty = role.responsibilities?.find(r => pattern.test(r.value));
    if (duty) (role.keywords ??= []).push({ evidence: duty.evidence, value, classification: "inferred", review: "unreviewed" });
  }
  return role;
}

export function analyzePosting(description: string, previous?: JobAnalysis, original?: Posting): JobAnalysis {
  const extraction = extractQualifications(description);
  const keep = previous?.qualifications.filter(q => q.review !== "unreviewed") ?? [];
  // Retain original excerpts for decisions even if the description changed.
  let sourceText = description;
  function locate(quote: string) {
    if (!sourceText.includes(quote)) sourceText += "\n\n" + quote;
    return span(sourceText, quote);
  }
  const qualifications = keep.map(q => ({ ...q, evidence: q.evidence.map(e => ({
    ...e, ...locate(e.quote),
  })) as JobQualification["evidence"] }));
  const canonical = (name: string) => name.toLowerCase().replace(/\bno code\b/g, "no-code").replace(/\blow code\b/g, "low-code");
  const seen = new Set(keep.map(q => canonical(requirementName(q.value))));
  const ids = new Set(keep.map(q => q.id));
  let serial = 0;
  for (const section of ["required", "preferred", "eligibility"] as const) {
    const value = original?.[section] ?? extraction[section];
    for (const line of passages(value, description)) {
      const candidates: Requirement[] = section === "eligibility" ? [{
        kind: /authorization|authorized|eligib|sponsorship|citizen/i.test(line) ? "eligibility" : "workCondition",
        value: line.length <= 95 ? line : line.match(/\b\d+\s+hours per week\b/i)?.[0] ?? line.slice(0, 90).replace(/\s+\S*$/, "") + "…",
      }] : normalizePassage(line);
      const sourceList = line.split(/\r?\n/).at(-1)?.split(":").at(-1)?.trim() ?? "";
      const inSource = description.includes(line) && line.split(/\r?\n/).every(part => extraction[section].split("\n").includes(part.trim()));
      const explicit = inSource && explicitList(line, candidates);
      for (const candidate of candidates) {
        const name = canonical(requirementName(candidate));
        const literalTools = inSource && /(?:tools|languages|technologies|skills)\s*:/i.test(line) &&
          leaves(candidate).every(part => part.kind === "technicalSkill" && sourceList.toLowerCase().includes(part.value.toLowerCase())) &&
          (!("items" in candidate) || sourceList.toLowerCase().includes(name));
        if (seen.has(name) || keep.some(q => q.evidence.some(e => e.quote === line && e.section === "Edited " + name))) continue;
        seen.add(name);
        while (ids.has("suggestion-" + serial)) serial++;
        qualifications.push({
          id: "suggestion-" + serial++, priority: section === "eligibility" ? "unspecified" : section,
          value: candidate, evidence: [locate(line)], classification: explicit || literalTools ? "explicit" : "inferred", review: "unreviewed",
        });
      }
    }
  }
  return { schemaVersion: 1, sourceText, opportunity: {}, qualifications, role: roleData(description), employer: {} };
}

export function savedAnalysis(posting: Posting) {
  return posting.analysis ?? analyzePosting(posting.description, postingAnalysis(posting), posting);
}

export function prepareReview(fields: JobFields, analysis: JobAnalysis, original?: Posting) {
  let sourceText = analysis.sourceText;
  const opportunity: JobAnalysis["opportunity"] = {};
  const metadata = { company: fields.company, role: fields.title, location: fields.location,
    workArrangement: fields.arrangement, compensation: fields.compensation, applicationDeadline: fields.deadline };
  for (const [field, raw] of Object.entries(metadata)) {
    const value = raw.trim();
    if (!value) continue;
    if (!sourceText.includes(value)) sourceText += "\n" + value;
    const fact: JobClaim = { value, evidence: [span(sourceText, value)], classification: "explicit", review: "confirmed", confirmedBy: "user" };
    opportunity[field as keyof typeof metadata] = fact;
  }
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  const skills = analysis.qualifications.filter(q => q.review === "confirmed" && q.priority === "required" &&
    (q.value.kind === "technicalSkill" || q.value.kind === "interpersonalSkill")).map(q => requirementName(q.value));
  data.set("skills", skills.filter(skill => !skill.includes(",")).join(", "));
  const extracted = extractQualifications(fields.description);
  for (const name of Object.keys(extracted) as (keyof typeof extracted)[]) {
    const legacy = original?.description === fields.description ? original[name] : undefined;
    data.set(name, legacy ?? extracted[name]);
  }
  return { data, analysis: { ...analysis, opportunity, sourceText } };
}
