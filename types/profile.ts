export type Experience = {
  sourceSectionId?: string;
  kind?: "experience" | "leadership";
  location?: string;
  dates?: string;
  sourceHeader?: string;
  id: number;
  title: string;
  organization: string;
  description: string;
  skills: string[];
};

export type Project = {
  sourceSectionId?: string;
  dates?: string;
  sourceHeader?: string;
  id: number;
  name: string;
  description: string;
  skills: string[];
};

export type CareerProfile = {
  resumeImport?: {
    outcome?: "source-only" | "profile-updated";
    fileName: string;
    importedAt: string;
    rawText?: string;
    warnings?: string[];
    report?: import("@/services/profile/ollamaResumeExtractor").ResumeExtractionReport;
    sourceReview?: { id: string; heading: string; startLine: number; endLine: number; reviewed: boolean }[];
  };
  name: string;
  education: string;
  graduationYear: number;
  targetRoles: string[];
  interests: string[];
  skills: string[];
  experiences: Experience[];
  projects: Project[];
};
