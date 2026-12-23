import type { CareerProfile } from "@/types/profile";

let currentProfile: CareerProfile | undefined;
let hydrated = false;
const PROFILE_STORAGE_KEY = "polaris.careerProfile";
const profileListeners = new Set<() => void>();

export type ProfileValidationErrors = Record<string, string>;

/** Import writes require a reviewed draft and an unchanged base profile. */
export function commitResumeImport(
  draft: CareerProfile,
  baseSnapshot: string,
  decision: "replace-reviewed",
): "source-only" | "profile-updated" {
  if (decision !== "replace-reviewed") throw new Error("Review the import before saving.");
  const existing = getProfile();
  if (JSON.stringify(existing ?? null) !== baseSnapshot) {
    throw new Error("Your saved profile changed during review. Cancel and reimport to review against the latest edits.");
  }
  const normalized = normalizeProfile(draft);
  const errors = validateProfile(normalized);
  if (Object.keys(errors).length) throw new Error("Complete the flagged profile fields before saving.");
  const outcome = profileFieldsChanged(existing, normalized) ? "profile-updated" : "source-only";
  setProfile({ ...(outcome === "source-only" && existing ? existing : normalized),
    resumeImport: normalized.resumeImport ? { ...normalized.resumeImport, outcome } : undefined,
    // Preferences belong to the user, not the resume parser.
    interests: existing?.interests ?? normalized.interests,
    targetRoles: existing?.targetRoles ?? normalized.targetRoles,
  });
  return outcome;
}

export function getProfile(): CareerProfile | undefined {
  restoreProfile();
  return currentProfile;
}

export function setProfile(profile: CareerProfile): void {
  // Read existing storage before any client write; initialization never persists defaults.
  restoreProfile();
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
  return getProfile() !== undefined;
}

export function isProfileHydrated(): boolean {
  return hydrated;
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

/** Restores the browser-local profile after a client component has mounted. */
function restoreProfile(): CareerProfile | undefined {
  if (hydrated || !canUseStorage()) return currentProfile;

  try {
    const storedProfile = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    hydrated = true;
    if (!storedProfile) return undefined;

    const parsedProfile: unknown = JSON.parse(storedProfile);
    if (!isCareerProfile(parsedProfile)) {
      return undefined;
    }

    currentProfile = parsedProfile;
    return currentProfile;
  } catch {
    // Keep the original data intact, including unknown/older schemas.
    return undefined;
  }
}

/** Subscribes React consumers and restores persisted state on client mount. */
function onProfileStorage(event: StorageEvent) {
  if (event.key !== null && event.key !== PROFILE_STORAGE_KEY) return;
  hydrated = false;
  currentProfile = undefined;
  restoreProfile();
  profileListeners.forEach(subscriber => subscriber());
}

export function subscribeToProfile(listener: () => void): () => void {
  profileListeners.add(listener);
  const previousProfile = currentProfile;
  const previouslyHydrated = hydrated;
  restoreProfile();

  if (currentProfile !== previousProfile || hydrated !== previouslyHydrated) {
    profileListeners.forEach((subscriber) => subscriber());
  }

  if (profileListeners.size === 1 && canUseStorage()) window.addEventListener?.("storage", onProfileStorage);

  return () => {
    profileListeners.delete(listener);
    if (!profileListeners.size && canUseStorage()) window.removeEventListener?.("storage", onProfileStorage);
  };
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

/** Source metadata and preserved preferences do not count as imported profile fields. */
export function profileFieldsChanged(existing: CareerProfile | undefined, draft: CareerProfile): boolean {
  const fields = (profile: CareerProfile) => {
    const normalized = normalizeProfile(profile);
    return { name: normalized.name, education: normalized.education, graduationYear: normalized.graduationYear,
      skills: normalized.skills, experiences: normalized.experiences, projects: normalized.projects };
  };
  return JSON.stringify(existing ? fields(existing) : { name: "", education: "", graduationYear: 0, skills: [], experiences: [], projects: [] }) !== JSON.stringify(fields(draft));
}
export function resumeImportMessage(outcome: "source-only" | "profile-updated"): string {
  return outcome === "source-only"
    ? "Only source text was attached. No structured profile fields changed; existing saved entries are unchanged. Resume entries still need to be added."
    : "Reviewed profile changes saved. Source sections may still need entries; existing saved entries were not newly extracted from this PDF.";
}
