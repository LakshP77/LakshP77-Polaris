"use client";

import { useState } from "react";

import { DashboardStats } from "@/components/dashboard/DashboardStats";
import { ProfileStatusCard } from "@/components/dashboard/ProfileStatusCard";
import { ResumeUploadCard } from "@/components/dashboard/ResumeUploadCard";
import { WorkflowSteps } from "@/components/dashboard/WorkflowSteps";
import { useCareerProfile, useProfileHydrated } from "@/components/profile/useCareerProfile";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { OpportunityList } from "@/components/opportunities/OpportunityList";
import { getMatchedOpportunities } from "@/services/opportunities/matchingService";
import { getOpportunities } from "@/services/opportunities/opportunityService";
import { buildCareerProfile } from "@/services/profile/careerProfileBuilder";
import { setProfile } from "@/services/profile/profileService";
import { parseResume } from "@/services/profile/resumeParserService";

export function DashboardClient() {
  const profile = useCareerProfile();
  const hydrated = useProfileHydrated();
  const resumeUploaded = Boolean(profile);
  const resumeName = profile?.resumeImport?.fileName
    ?? (profile ? "Saved career profile (source filename unavailable)" : "No resume imported");
  const [profileStatus, setProfileStatus] = useState(
    "Waiting for resume upload",
  );
  const [, setSearchRevision] = useState(0);
  // Local matching is derived from persisted profile data, never upload/component state.
  const jobs = profile ? getMatchedOpportunities(profile, getOpportunities()) : [];
  const searchStatus = !hydrated ? "loading"
    : !profile ? "not-searched"
    : jobs.length === 0 ? "no-matches" : "ready";
  const [savedJobs, setSavedJobs] = useState<number>(0);

  function discoverOpportunities() {
    if (!profile) return;
    setSearchRevision((revision) => revision + 1);
  }

  async function handleResumeUpload(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];

    if (!file) return;

    setProfileStatus("Extracting resume text");

    try {
      const rawResumeText = await parseResume(file);
      const profile = buildCareerProfile(rawResumeText);

      setProfile({
        ...profile,
        resumeImport: { fileName: file.name, importedAt: new Date().toISOString() },
      });
      setProfileStatus("Career profile generated");
    } catch (error) {
      setProfileStatus(
        error instanceof Error
          ? error.message
          : "The resume could not be processed.",
      );
    }
  }

  function handleSaveJob() {
    setSavedJobs(savedJobs + 1);
  }

  return (
    <AppShell activeItem="dashboard">
      <PageHeader
        eyebrow="Career operating system"
        title="Command Center"
        description="Upload your master resume and let Polaris discover opportunities automatically."
        action={
          <button
            onClick={discoverOpportunities}
            disabled={!hydrated || !profile}
            className="rounded-xl bg-white px-5 py-3 font-semibold text-black"
          >
            Run Job Search
          </button>
        }
      />

      <WorkflowSteps />

      <div className="mt-10 grid gap-6 lg:grid-cols-2">
        <ResumeUploadCard onUpload={handleResumeUpload} />
        <ProfileStatusCard
          resumeUploaded={resumeUploaded}
          resumeName={resumeName}
          profileStatus={profile && profileStatus === "Waiting for resume upload" ? "Career profile restored" : profileStatus}
        />
      </div>

      <div className="mt-10 rounded-2xl border border-white/10 bg-white/5 p-6">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-2xl font-semibold">
              Recommended Opportunities
            </h3>

            <p className="mt-2 text-gray-400">
              Polaris discovers opportunities from your profile.
            </p>
          </div>

          <button onClick={discoverOpportunities} disabled={!hydrated || !profile} className="rounded-xl border border-white/20 px-5 py-3 font-semibold">
            Refresh
          </button>
        </div>

        {searchStatus !== "ready" ? (
          <div role="status" aria-live="polite" className="mt-10 rounded-2xl border border-dashed border-white/10 p-10 text-center text-gray-400">
            {searchStatus === "loading" ? "Loading saved career profile and recommendations…"
              : searchStatus === "not-searched" ? "Not searched yet. Upload a resume to build a saved career profile and discover opportunities."
              : "No matches found in the current opportunity catalog. Try refreshing or updating your career profile."}
          </div>
        ) : (
          <OpportunityList opportunities={jobs} onSave={handleSaveJob} />
        )}
      </div>

      <DashboardStats
        opportunitiesFound={jobs.length}
        savedJobs={savedJobs}
        resumeUploaded={resumeUploaded}
      />
    </AppShell>
  );
}
