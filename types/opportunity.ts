export type Opportunity = {
  postingId?: string;
  description?: string;
  title: string;
  company: string;
  type: string;
  location: string;
  link: string;
  requiredSkills: string[];
  preferredSkills: string[];
  targetRoles: string[];
  interests: string[];
};

export type MatchedOpportunity = Opportunity & {
  matchScore: number;
  matchReasons: string[];
  missingSkills: string[];
};
