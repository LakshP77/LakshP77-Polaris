"use client";

import { useSyncExternalStore } from "react";

import { getProfile, subscribeToProfile } from "@/services/profile/profileService";

export function useCareerProfile() {
  return useSyncExternalStore(subscribeToProfile, getProfile, () => undefined);
}
