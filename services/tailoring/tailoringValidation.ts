import type { Opportunity } from "@/types/opportunity";
import type { Experience, Project } from "@/types/profile";
import type { EvidenceReference, TailoredApplication, TailoringContext } from "@/types/tailoring";

type GeneratedTailoringOutput = {
  resume: {
    skills: string[];
    experiences: { id: number; description: string }[];
    projects: { id: number; description: string }[];
  };
  coverLetter: { body: string };
};

type GeneratedOutputIssue = {
  path: string;
  category: "structure" | "evidence";
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isNonBlankString(value: unknown): value is string {
  return isString(value) && value.trim().length > 0;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString);
}

function isOpportunity(value: unknown): value is Opportunity {
  return isRecord(value)
    && isNonBlankString(value.title)
    && isNonBlankString(value.company)
    && isString(value.type)
    && isString(value.location)
    && isString(value.link)
    && isStringArray(value.requiredSkills)
    && isStringArray(value.preferredSkills)
    && isStringArray(value.targetRoles)
    && isStringArray(value.interests);
}

function isExperience(value: unknown): value is Experience {
  return isRecord(value)
    && Number.isInteger(value.id)
    && isNonBlankString(value.title)
    && isNonBlankString(value.organization)
    && isNonBlankString(value.description)
    && isStringArray(value.skills);
}

function isProject(value: unknown): value is Project {
  return isRecord(value)
    && Number.isInteger(value.id)
    && isNonBlankString(value.name)
    && isNonBlankString(value.description)
    && isStringArray(value.skills);
}

function isEvidenceReference(value: unknown): value is EvidenceReference {
  return isRecord(value)
    && ["skill", "experience", "project", "education", "interest", "targetRole"].includes(String(value.kind))
    && (value.sourceId === undefined || Number.isInteger(value.sourceId))
    && isNonBlankString(value.label);
}

export function isTailoringContext(value: unknown): value is TailoringContext {
  if (!isRecord(value)) return false;

  return isNonBlankString(value.candidateName)
    && isOpportunity(value.opportunity)
    && isStringArray(value.skills)
    && Array.isArray(value.experiences)
    && value.experiences.every(isExperience)
    && Array.isArray(value.projects)
    && value.projects.every(isProject)
    && (value.education === undefined || isNonBlankString(value.education))
    && (value.graduationYear === undefined || Number.isInteger(value.graduationYear))
    && isStringArray(value.interests)
    && isStringArray(value.targetRoles)
    && Array.isArray(value.evidence)
    && value.evidence.every(isEvidenceReference);
}

/** Current opportunity records contain no initiative/company-focus facts.
 * Matching interests are not support for named employer claims. This catches
 * explicit attribution patterns, not every possible unsupported paraphrase.
 */
function hasUnsupportedEmployerAttribution(body: string, context: TailoringContext): boolean {
  const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const unsupported = ["focus", "commitment", "initiatives?", "mission", "strategy", "innovation", "innovative work",
    ...context.interests.map(escape), ...context.opportunity.interests.map(escape)];
  const possessive = `${escape(context.opportunity.company)}[\\u2019']s\\s+(?:${unsupported.join("|")})(?=\\b)`;
  return new RegExp(possessive, "iu").test(body);
}

/** Reject clear copied passages from another entry; this is not a semantic verifier. */
function hasForeignSourcePassage(description: string, source: Experience | Project, context: TailoringContext): boolean {
  const passages = (text: string) => {
    const words = text.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    return new Set(words.slice(0, Math.max(0, words.length - 7)).map((_, index) => words.slice(index, index + 8).join(" ")));
  };
  const own = passages(source.description);
  const generated = passages(description);
  return [...context.experiences, ...context.projects].some(other =>
    [...passages(other.description)].some(passage => !own.has(passage) && generated.has(passage)),
  );
}

export function getGeneratedTailoringOutputIssues(
  value: unknown,
  context?: TailoringContext,
): GeneratedOutputIssue[] {
  const issues: GeneratedOutputIssue[] = [];
  const addIssue = (path: string, category: GeneratedOutputIssue["category"] = "structure") => {
    issues.push({ path, category });
  };
  const checkKeys = (record: Record<string, unknown>, path: string, allowed: string[]) => {
    for (const key of Object.keys(record)) {
      if (!allowed.includes(key)) addIssue(`${path}.${key}`);
    }
  };

  if (!isRecord(value)) return [{ path: "$", category: "structure" }];
  checkKeys(value, "$", ["resume", "coverLetter"]);
  if (!isRecord(value.resume)) {
    addIssue("resume");
  } else {
    checkKeys(value.resume, "resume", ["skills", "experiences", "projects"]);
    if (!Array.isArray(value.resume.skills)) {
      addIssue("resume.skills");
    } else {
      const allowedSkills = new Set(context?.skills.map(normalize));
      const returnedSkills = new Set<string>();
      value.resume.skills.forEach((skill, index) => {
        if (!isString(skill)) addIssue(`resume.skills[${index}]`);
        else {
          const normalizedSkill = normalize(skill);
          if (returnedSkills.has(normalizedSkill)) addIssue(`resume.skills[${index}]`);
          returnedSkills.add(normalizedSkill);
          if (context && !allowedSkills.has(normalizedSkill)) addIssue(`resume.skills[${index}]`, "evidence");
        }
      });
    }

    for (const field of ["experiences", "projects"] as const) {
      const items = value.resume[field];
      if (!Array.isArray(items)) {
        addIssue(`resume.${field}`);
        continue;
      }
      const allowedIds = new Set(context?.[field].map((item) => item.id));
      const returnedIds = new Set<number>();
      items.forEach((item, index) => {
        const path = `resume.${field}[${index}]`;
        if (!isRecord(item)) {
          addIssue(path);
          return;
        }
        checkKeys(item, path, ["id", "description"]);
        if (!Number.isInteger(item.id)) addIssue(`${path}.id`);
        else {
          if (returnedIds.has(item.id as number)) addIssue(`${path}.id`);
          returnedIds.add(item.id as number);
          if (context && !allowedIds.has(item.id as number)) addIssue(`${path}.id`, "evidence");
        }
        if (!isNonBlankString(item.description)) addIssue(`${path}.description`);
        else if (context) {
          const source = context[field].find(source => source.id === item.id);
          if (source && hasForeignSourcePassage(item.description, source, context)) addIssue(`${path}.description`, "evidence");
        }
      });
    }
  }

  if (!isRecord(value.coverLetter)) {
    addIssue("coverLetter");
  } else {
    checkKeys(value.coverLetter, "coverLetter", ["body"]);
    if (!isNonBlankString(value.coverLetter.body)) addIssue("coverLetter.body");
    else if (/\}\s*\}/u.test(value.coverLetter.body)) addIssue("coverLetter.body");
    else if (context && hasUnsupportedEmployerAttribution(value.coverLetter.body, context)) addIssue("coverLetter.body", "evidence");
  }

  return issues;
}

export function isGeneratedTailoringOutput(
  value: unknown,
  context?: TailoringContext,
): value is GeneratedTailoringOutput {
  return getGeneratedTailoringOutputIssues(value, context).length === 0;
}

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase();
}

function evidenceKey(evidence: EvidenceReference): string {
  return `${evidence.kind}:${evidence.sourceId ?? ""}:${normalize(evidence.label)}`;
}

function isEvidenceArray(value: unknown): value is EvidenceReference[] {
  return Array.isArray(value) && value.every(isEvidenceReference);
}

function isTailoredApplication(value: unknown): value is TailoredApplication {
  if (!isRecord(value) || !isOpportunity(value.opportunity) || !isRecord(value.resume) || !isRecord(value.coverLetter)) {
    return false;
  }

  return isNonBlankString(value.resume.name)
    && (value.resume.education === undefined || isNonBlankString(value.resume.education))
    && (value.resume.graduationYear === undefined || Number.isInteger(value.resume.graduationYear))
    && isStringArray(value.resume.skills)
    && Array.isArray(value.resume.experiences)
    && value.resume.experiences.every((item) => isRecord(item) && isExperience(item) && isEvidenceArray((item as Record<string, unknown>).evidence))
    && Array.isArray(value.resume.projects)
    && value.resume.projects.every((item) => isRecord(item) && isProject(item) && isEvidenceArray((item as Record<string, unknown>).evidence))
    && isNonBlankString(value.coverLetter.body)
    && !/\}\s*\}/u.test(value.coverLetter.body)
    && isEvidenceArray(value.coverLetter.evidence)
    && isEvidenceArray(value.evidence);
}

export function validateGroundedApplication(application: unknown, context: TailoringContext): application is TailoredApplication {
  if (!isTailoredApplication(application)) return false;

  const allowedSkills = new Set(context.skills.map(normalize));
  const experienceIds = new Set(context.experiences.map((item) => item.id));
  const projectIds = new Set(context.projects.map((item) => item.id));
  const returnedExperienceIds = application.resume.experiences.map((item) => item.id);
  const returnedProjectIds = application.resume.projects.map((item) => item.id);
  const allowedEvidence = new Set(context.evidence.map(evidenceKey));
  const allEvidence = [
    ...application.evidence,
    ...application.coverLetter.evidence,
    ...application.resume.experiences.flatMap((item) => item.evidence),
    ...application.resume.projects.flatMap((item) => item.evidence),
  ];

  return !hasUnsupportedEmployerAttribution(application.coverLetter.body, context)
    && application.resume.name === context.candidateName
    && application.resume.education === context.education
    && application.resume.graduationYear === context.graduationYear
    && application.resume.skills.every((skill) => allowedSkills.has(normalize(skill)))
    && application.resume.experiences.every((item) => experienceIds.has(item.id) && !hasForeignSourcePassage(item.description, context.experiences.find(source => source.id === item.id)!, context))
    && application.resume.projects.every((item) => projectIds.has(item.id) && !hasForeignSourcePassage(item.description, context.projects.find(source => source.id === item.id)!, context))
    && new Set(returnedExperienceIds).size === returnedExperienceIds.length
    && new Set(returnedProjectIds).size === returnedProjectIds.length
    && allEvidence.every((evidence) => allowedEvidence.has(evidenceKey(evidence)));
}

export type { GeneratedTailoringOutput };
