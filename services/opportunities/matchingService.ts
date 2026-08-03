import type {
  MatchedOpportunity,
  Opportunity,
} from "@/types/opportunity";
import type { CareerProfile } from "@/types/profile";

const SCORE = {
  requiredSkill: 12,
  preferredSkill: 5,
  targetRole: 15,
  interestAlignment: 8,
  minimum: 25,
  maximum: 100,
} as const;

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase();
}

function getProfileSkills(profile: CareerProfile): Map<string, string> {
  const skills = [
    ...profile.skills,
    ...profile.experiences.flatMap((experience) => experience.skills),
    ...profile.projects.flatMap((project) => project.skills),
  ];

  return new Map(skills.map((skill) => [normalize(skill), skill]));
}

function matchOpportunity(
  profile: CareerProfile,
  opportunity: Opportunity,
): MatchedOpportunity {
  const profileSkills = getProfileSkills(profile);
  const targetRoles = new Set(profile.targetRoles.map(normalize));
  const interests = new Set(profile.interests.map(normalize));
  const matchedRequiredSkills = opportunity.requiredSkills.filter((skill) =>
    profileSkills.has(normalize(skill)),
  );
  const matchedPreferredSkills = opportunity.preferredSkills.filter((skill) =>
    profileSkills.has(normalize(skill)),
  );
  const matchedTargetRole = opportunity.targetRoles.find((role) =>
    targetRoles.has(normalize(role)),
  );
  const matchedInterests = opportunity.interests.filter((interest) =>
    interests.has(normalize(interest)),
  );

  const rawScore =
    matchedRequiredSkills.length * SCORE.requiredSkill +
    matchedPreferredSkills.length * SCORE.preferredSkill +
    (matchedTargetRole ? SCORE.targetRole : 0) +
    (matchedInterests.length > 0 ? SCORE.interestAlignment : 0);
  const matchScore = Math.min(
    SCORE.maximum,
    Math.max(SCORE.minimum, rawScore),
  );
  const matchedSkills = [
    ...matchedRequiredSkills,
    ...matchedPreferredSkills,
  ];
  const matchReasons = matchedSkills.map((skill) => `${skill} experience`);

  if (matchedTargetRole) {
    matchReasons.push(`${matchedTargetRole} target role`);
  }

  matchReasons.push(
    ...matchedInterests.map((interest) => `${interest} interest`),
  );

  return {
    ...opportunity,
    matchScore,
    matchReasons,
    missingSkills: opportunity.requiredSkills.filter(
      (skill) => !profileSkills.has(normalize(skill)),
    ),
  };
}

/** Returns deterministically scored opportunities from strongest to weakest. */
export function getMatchedOpportunities(
  profile: CareerProfile,
  opportunities: Opportunity[],
): MatchedOpportunity[] {
  return opportunities
    .map((opportunity) => matchOpportunity(profile, opportunity))
    .sort((left, right) => right.matchScore - left.matchScore);
}
