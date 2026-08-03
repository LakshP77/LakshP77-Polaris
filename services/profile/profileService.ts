import type { CareerProfile } from "@/types/profile";

let currentProfile: CareerProfile | undefined;

export function getProfile(): CareerProfile | undefined {
  return currentProfile;
}

export function setProfile(profile: CareerProfile): void {
  currentProfile = profile;
}

export function hasProfile(): boolean {
  return currentProfile !== undefined;
}
