"use client";

import { useSyncExternalStore } from "react";

import { getProfile, isProfileHydrated, subscribeToProfile } from "@/services/profile/profileService";

export function useCareerProfile() {
  return useSyncExternalStore(subscribeToProfile, getProfile, () => undefined);
}

export function useProfileHydrated() {
  return useSyncExternalStore(subscribeToProfile, isProfileHydrated, () => false);
}
