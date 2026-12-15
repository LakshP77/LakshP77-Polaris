import type { Opportunity } from "@/types/opportunity";
import type { Experience, Project } from "@/types/profile";

export type EvidenceKind =
  | "skill"
  | "experience"
  | "project"
  | "education"
  | "interest"
  | "targetRole";

export type EvidenceReference = {
  sourceText?: string;
  kind: EvidenceKind;
  sourceId?: number;
  label: string;
};

export type TailoringContext = {
  candidateName: string;
  opportunity: Opportunity;
  skills: string[];
  experiences: Experience[];
  projects: Project[];
  education?: string;
  graduationYear?: number;
  interests: string[];
  targetRoles: string[];
  evidence: EvidenceReference[];
};

export type TailoredResumeExperience = Experience & {
  evidence: EvidenceReference[];
};

export type TailoredResumeProject = Project & {
  evidence: EvidenceReference[];
};

export type TailoredResume = {
  summary?: string;
  name: string;
  education?: string;
  graduationYear?: number;
  skills: string[];
  experiences: TailoredResumeExperience[];
  projects: TailoredResumeProject[];
};

export type TailoredCoverLetter = {
  body: string;
  evidence: EvidenceReference[];
};

export type TailoredApplication = {
  opportunity: Opportunity;
  resume: TailoredResume;
  coverLetter: TailoredCoverLetter;
  evidence: EvidenceReference[];
};

export interface TailoringProvider {
  generate(context: TailoringContext): Promise<TailoredApplication>;
}
