import type { CareerProfile } from "@/types/profile";

let currentProfile: CareerProfile | undefined;
const PROFILE_STORAGE_KEY = "polaris.careerProfile";
const profileListeners = new Set<() => void>();

export type ProfileValidationErrors = Record<string, string>;

export function getProfile(): CareerProfile | undefined {
  return currentProfile;
}

export function setProfile(profile: CareerProfile): void {
  currentProfile = profile;

  if (canUseStorage()) {
    try {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // Runtime state remains usable if storage is unavailable or full.
    }
  }

  profileListeners.forEach((listener) => listener());
}

export function hasProfile(): boolean {
  return currentProfile !== undefined;
}

function canUseStorage(): boolean {
  return typeof window !== "undefined";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isExperience(value: unknown): boolean {
  return isRecord(value)
    && Number.isInteger(value.id)
    && typeof value.title === "string"
    && typeof value.organization === "string"
    && typeof value.description === "string"
    && isStringArray(value.skills);
}

function isProject(value: unknown): boolean {
  return isRecord(value)
    && Number.isInteger(value.id)
    && typeof value.name === "string"
    && typeof value.description === "string"
    && isStringArray(value.skills);
}

function isCareerProfile(value: unknown): value is CareerProfile {
  return isRecord(value)
    && typeof value.name === "string"
    && typeof value.education === "string"
    && Number.isInteger(value.graduationYear)
    && isStringArray(value.targetRoles)
    && isStringArray(value.interests)
    && isStringArray(value.skills)
    && Array.isArray(value.experiences)
    && value.experiences.every(isExperience)
    && Array.isArray(value.projects)
    && value.projects.every(isProject);
}

function removeCorruptedProfile(): void {
  try {
    window.localStorage.removeItem(PROFILE_STORAGE_KEY);
  } catch {
    // Ignore browsers that deny access to local storage.
  }
}

/** Restores the browser-local profile after a client component has mounted. */
function restoreProfile(): CareerProfile | undefined {
  if (currentProfile || !canUseStorage()) return currentProfile;

  try {
    const storedProfile = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!storedProfile) return undefined;

    const parsedProfile: unknown = JSON.parse(storedProfile);
    if (!isCareerProfile(parsedProfile)) {
      removeCorruptedProfile();
      return undefined;
    }

    currentProfile = parsedProfile;
    return currentProfile;
  } catch {
    removeCorruptedProfile();
    return undefined;
  }
}

/** Subscribes React consumers and restores persisted state on client mount. */
export function subscribeToProfile(listener: () => void): () => void {
  profileListeners.add(listener);
  const previousProfile = currentProfile;
  restoreProfile();

  if (currentProfile !== previousProfile) listener();

  return () => profileListeners.delete(listener);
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
