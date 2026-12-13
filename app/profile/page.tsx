"use client";

import { ResumeSourceSections } from "@/components/profile/ResumeSourceSections";
import Link from "next/link";
import { useState } from "react";

import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { ExperienceList } from "@/components/profile/ExperienceList";
import { ProfileOverview } from "@/components/profile/ProfileOverview";
import { ProfileEditor } from "@/components/profile/ProfileEditor";
import { ProjectGrid } from "@/components/profile/ProjectGrid";
import { SkillsSection } from "@/components/profile/SkillsSection";
import { TargetRoles } from "@/components/profile/TargetRoles";
import { useCareerProfile } from "@/components/profile/useCareerProfile";
import { ROUTES } from "@/lib/routes";
import { getProfile, normalizeProfile, setProfile, validateProfile, profileFieldsChanged } from "@/services/profile/profileService";
import type { CareerProfile } from "@/types/profile";

function cloneProfile(profile: CareerProfile): CareerProfile {
  return structuredClone(profile);
}

export default function ProfilePage() {
  const [draft, setDraft] = useState<CareerProfile>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const profile = useCareerProfile();

  function beginEditing() {
    const storedProfile = getProfile();
    if (!storedProfile) return;
    setDraft(cloneProfile(storedProfile));
    setErrors({});
  }

  function cancelEditing() {
    setDraft(undefined);
    setErrors({});
  }

  function saveProfile() {
    if (!draft) return;
    const normalizedDraft = normalizeProfile(draft);
    const validationErrors = validateProfile(normalizedDraft);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    const committedProfile = cloneProfile(normalizedDraft);
    if (committedProfile.resumeImport && profileFieldsChanged(profile, committedProfile)) {
      committedProfile.resumeImport.outcome = "profile-updated";
    }
    setProfile(committedProfile);
    setDraft(undefined);
  }

  return (
    <AppShell activeItem="profile" contentClassName="flex-1 px-6 py-8">
      <div className="mx-auto max-w-6xl">
        <PageHeader
          variant="profile"
          eyebrow="Polaris"
          title="Career Knowledge Base"
          action={draft ? (
            <div className="flex gap-3">
              <button type="button" onClick={cancelEditing} className="rounded-xl border border-white/20 px-5 py-3">Cancel</button>
              <button type="button" onClick={saveProfile} className="rounded-xl bg-white px-5 py-3 font-semibold text-black">Save</button>
            </div>
          ) : profile ? (
            <button type="button" onClick={beginEditing} className="rounded-xl bg-white px-5 py-3 font-semibold text-black">Edit</button>
          ) : (
            <Link
              href={ROUTES.dashboard}
              className="rounded-xl border border-white/20 px-5 py-3"
            >
              Back to Dashboard
            </Link>
          )}
        />

        {!profile ? (
          <div className="mt-10 rounded-2xl border border-dashed border-white/10 p-10 text-center text-gray-400">
            Upload a resume to build your Career Knowledge Base.
          </div>
        ) : draft ? (
          <><ResumeSourceSections draft={draft} onChange={setDraft} /><ProfileEditor existing={profile} draft={draft} errors={errors} onChange={setDraft} /></>
        ) : (
          <>
            <section className="mt-10 grid gap-6 lg:grid-cols-2">
              <ProfileOverview profile={profile} />
              <TargetRoles roles={profile.targetRoles} />
            </section>

            <section className="mt-6 grid gap-6 lg:grid-cols-2">
              <SkillsSection title="Skills" items={profile.skills} />
              <SkillsSection title="Interests" items={profile.interests} />
            </section>

            <ResumeSourceSections draft={profile} onChange={next => { setDraft(cloneProfile(next)); setErrors({}); }} />
            <p className="mt-6 text-sm text-gray-400">Existing saved entries: these are saved profile records, not newly extracted from the attached PDF.</p>
            <ExperienceList experiences={profile.experiences} />
            <ProjectGrid projects={profile.projects} />
          </>
        )}
      </div>
    </AppShell>
  );
}
