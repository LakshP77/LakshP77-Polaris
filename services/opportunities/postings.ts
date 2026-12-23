import { isPostingId } from "@/services/opportunities/opportunityService";
import { getMatchedOpportunities } from "@/services/opportunities/matchingService";
import type { CareerProfile } from "@/types/profile";
import type { Opportunity } from "@/types/opportunity";
import type { JobAnalysis } from "@/types/jobAnalysis";
import { isJobAnalysis } from "@/services/opportunities/jobAnalysisValidation";

export const applicationStatuses = [
  "Saved", "In progress", "Submitted", "Interviewing", "Offer", "Rejected", "Withdrawn",
] as const;

export type Tracking = {
  status: typeof applicationStatuses[number];
  submittedOn: string;
  notes: string;
};

export const defaultTracking: Tracking = { status: "Saved", submittedOn: "", notes: "" };

function validTracking(value: Tracking) {
  return value && applicationStatuses.includes(value.status) && typeof value.notes === "string" &&
    typeof value.submittedOn === "string" && (!value.submittedOn ||
      (/^\d{4}-\d{2}-\d{2}$/.test(value.submittedOn) &&
       Number.isFinite(Date.parse(value.submittedOn)) &&
       new Date(value.submittedOn).toISOString().startsWith(value.submittedOn)));
}

export type Posting = {
  analysis?: JobAnalysis;
  originalDescription?: string;
  required?: string;
  preferred?: string;
  eligibility?: string;
  keywords?: string;
  tracking?: Tracking;
  id: string;
  company: string;
  title: string;
  description: string;
  link: string;
  deadline: string;
  requiredSkills: string[];
};

const key = "polaris.postings.v1";
const changed = "polaris:postings";

export function subscribeToPostings(refresh: () => void) {
  window.addEventListener("storage", refresh);
  window.addEventListener(changed, refresh);
  return () => {
    window.removeEventListener("storage", refresh);
    window.removeEventListener(changed, refresh);
  };
}

export function postingSnapshot() {
  try {
    return localStorage.getItem(key) ?? "[]";
  } catch {
    return null;
  }
}

function validLink(link: string) {
  return !link || (URL.canParse(link) && ["https:", "http:"].includes(new URL(link).protocol));
}

export function readPostings(raw: string | null): Posting[] | null {
  if (raw === null) return null;
  try {
    const items = JSON.parse(raw);
    if (!Array.isArray(items)) return null;
    for (const item of items) {
      if ((item.analysis !== undefined && (!isJobAnalysis(item.analysis) || item.analysis.postingId !== item.id)) ||
          [item.required, item.preferred, item.eligibility, item.keywords, item.originalDescription].some(value => value !== undefined && typeof value !== "string") ||
          (item.tracking !== undefined && !validTracking(item.tracking)) ||
          !isPostingId(item.id) || !item.company.trim() || !item.title.trim() ||
          !item.description.trim() || typeof item.link !== "string" || !validLink(item.link) ||
          typeof item.deadline !== "string" || !Array.isArray(item.requiredSkills) ||
          !item.requiredSkills.every((skill: unknown) => typeof skill === "string" && skill.trim())) return null;
    }
    return items;
  } catch {
    return null;
  }
}

export function savePosting(data: FormData, original?: Posting, analysis?: JobAnalysis) {
  const value = (field: string) => String(data.get(field) ?? "").trim();
  const company = value("company");
  const title = value("title");
  const description = String(data.get("description") ?? "");
  const link = value("link");
  if (!company || !title || !description.trim()) throw new Error("Enter a company, role and job description.");
  if (!validLink(link)) throw new Error("Enter an http:// or https:// posting URL.");

  const skills = new Map<string, string>();
  for (const entry of value("skills").split(",")) {
    const skill = entry.trim();
    if (skill && !skills.has(skill.toLowerCase())) skills.set(skill.toLowerCase(), skill);
  }
  const id = original?.id ?? "local-" + crypto.randomUUID().replaceAll("-", "");
  if (analysis && (!isJobAnalysis(analysis) || (analysis.postingId && analysis.postingId !== id))) {
    throw new Error("Check your qualification edits before saving.");
  }
  return writePosting({
    ...original,
    id,
    ...(analysis && {
      analysis: { ...analysis, postingId: id },
      originalDescription: original?.originalDescription ?? original?.description ?? String(data.get("originalDescription") || description),
    }),
    company, title, description, link, deadline: value("deadline"),
    required: value("required"), preferred: value("preferred"), keywords: value("keywords"),
    eligibility: value("eligibility"),
    requiredSkills: [...skills.values()],
  }, original);
}

export function saveTracking(original: Posting, tracking: Tracking) {
  if (!validTracking(tracking)) throw new Error("Check the status and submission date.");
  writePosting({ ...original, tracking }, original);
}

function writePosting(posting: Posting, original?: Posting) {
  const items = readPostings(postingSnapshot());
  if (!items) throw new Error("Unable to read saved postings. Check browser storage.");
  const index = items.findIndex(item => item.id === original?.id);
  if (original && JSON.stringify(items[index]) !== JSON.stringify(original)) {
    throw new Error("This posting changed in another tab. Cancel and reopen it to edit the latest version.");
  }
  if (original) items[index] = posting;
  else items.unshift(posting);
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    throw new Error("Unable to save. Check available browser storage and try again.");
  }
  window.dispatchEvent(new Event(changed));
  return posting.id;
}

export function postingOpportunity(posting: Posting): Opportunity {
  return {
    postingId: posting.id, title: posting.title, company: posting.company,
    description: posting.description, requiredSkills: posting.requiredSkills,
    link: posting.link, type: "", location: "", preferredSkills: [], targetRoles: [], interests: [],
  };
}

export function postingMatch(posting: Posting, profile?: CareerProfile) {
  if (!posting.requiredSkills.length) return "No score — add required skills from the posting.";
  if (!profile) return "No score — save a career profile to compare skills.";
  const [match] = getMatchedOpportunities(profile, [postingOpportunity(posting)]);
  return [`${match.matchScore}% Match`, ...match.matchReasons,
    ...(match.missingSkills.length ? [`Missing: ${match.missingSkills.join(", ")}`] : []),
  ].join(" · ");
}
