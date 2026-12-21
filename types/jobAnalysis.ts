// JSON contract independent of the saved Posting and the flat matching inputs.
export const opportunityFields = [
  "company", "role", "location", "employmentType", "workArrangement",
  "compensation", "applicationDeadline",
] as const;

export const roleFields = [
  "responsibilities", "toolsAndTechnologies", "industryTerminology", "keywords",
] as const;

export const qualificationKinds = [
  "education", "experience", "technicalSkill", "interpersonalSkill",
  "certification", "eligibility", "workCondition", "other",
] as const;

export const qualificationPriorities = ["required", "preferred", "unspecified"] as const;

export type JobEvidence = {
  // UTF-16 offset into the exact sourceText snapshot, before any normalization.
  start: number;
  quote: string;
  section?: string;
};

type AnalysisReview =
  | { classification: "explicit" | "inferred"; review: "unreviewed" | "rejected" }
  | { classification: "explicit"; review: "confirmed"; confirmedBy: "user" };

export type JobClaim<T = string> = AnalysisReview & {
  value: T;
  evidence: [JobEvidence, ...JobEvidence[]];
};

// The enclosing claim owns priority, review and evidence for the entire tree.
// Children cannot independently become mandatory or confirmed.
export type Requirement =
  | { kind: typeof qualificationKinds[number]; value: string }
  | { kind: "allOf" | "anyOf"; items: [Requirement, Requirement, ...Requirement[]] };

export type JobQualification = JobClaim<Requirement> & {
  id: string;
  priority: typeof qualificationPriorities[number];
};

export type JobAnalysis = {
  schemaVersion: 1;
  postingId?: string;
  sourceText: string;
  // Omit unknown facts. Preserve ranges, units and deadline wording as given.
  opportunity: Partial<Record<typeof opportunityFields[number], JobClaim>>;
  qualifications: JobQualification[];
  role: Partial<Record<typeof roleFields[number], JobClaim[]>>;
  employer: {
    information?: JobClaim[];
    priorities?: JobClaim[];
  };
};
