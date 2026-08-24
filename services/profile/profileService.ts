import type { CareerProfile } from "@/types/profile";

let currentProfile: CareerProfile | undefined;

export type ProfileValidationErrors = Record<string, string>;

export function getProfile(): CareerProfile | undefined {
  return currentProfile;
}

export function setProfile(profile: CareerProfile): void {
  currentProfile = profile;
}

export function hasProfile(): boolean {
  return currentProfile !== undefined;
}

function hasBlankItem(items: string[]): boolean {
  return items.some((item) => item.trim().length === 0);
}

function normalizeList(items: string[]): string[] {
  const seen = new Set<string>();

  return items.reduce<string[]>((normalized, item) => {
    const trimmed = item.trim();
    const key = trimmed.toLocaleLowerCase();

    if (trimmed && !seen.has(key)) {
      seen.add(key);
      normalized.push(trimmed);
    }

    return normalized;
  }, []);
}

/** Trims editable text and de-duplicates list values before validation/storage. */
export function normalizeProfile(profile: CareerProfile): CareerProfile {
  return {
    ...profile,
    name: profile.name.trim(),
    education: profile.education.trim(),
    targetRoles: normalizeList(profile.targetRoles),
    interests: normalizeList(profile.interests),
    skills: normalizeList(profile.skills),
    experiences: profile.experiences.map((experience) => ({
      ...experience,
      title: experience.title.trim(),
      organization: experience.organization.trim(),
      description: experience.description.trim(),
      skills: normalizeList(experience.skills),
    })),
    projects: profile.projects.map((project) => ({
      ...project,
      name: project.name.trim(),
      description: project.description.trim(),
      skills: normalizeList(project.skills),
    })),
  };
}

/** Validates the editable fields before a profile replaces the active profile. */
export function validateProfile(profile: CareerProfile): ProfileValidationErrors {
  const errors: ProfileValidationErrors = {};

  if (!profile.name.trim()) errors.name = "Name is required.";
  if (!profile.education.trim()) errors.education = "Education is required.";
  if (!Number.isInteger(profile.graduationYear) || profile.graduationYear <= 0) {
    errors.graduationYear = "Enter a valid graduation year.";
  }

  const lists = [
    ["targetRoles", profile.targetRoles],
    ["interests", profile.interests],
    ["skills", profile.skills],
  ] as const;

  for (const [key, items] of lists) {
    if (hasBlankItem(items)) errors[key] = "List items cannot be blank.";
  }

  profile.experiences.forEach((experience, index) => {
    if (!experience.title.trim()) errors[`experiences.${index}.title`] = "Title is required.";
    if (!experience.organization.trim()) errors[`experiences.${index}.organization`] = "Organization is required.";
    if (!experience.description.trim()) errors[`experiences.${index}.description`] = "Description is required.";
    if (hasBlankItem(experience.skills)) errors[`experiences.${index}.skills`] = "Skills cannot be blank.";
  });

  profile.projects.forEach((project, index) => {
    if (!project.name.trim()) errors[`projects.${index}.name`] = "Name is required.";
    if (!project.description.trim()) errors[`projects.${index}.description`] = "Description is required.";
    if (hasBlankItem(project.skills)) errors[`projects.${index}.skills`] = "Skills cannot be blank.";
  });

  return errors;
}
