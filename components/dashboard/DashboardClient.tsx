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
import { commitResumeImport, getProfile, validateProfile, resumeImportMessage } from "@/services/profile/profileService";
import { parseResume } from "@/services/profile/resumeParserService";
import { ResumeImportReview } from "@/components/profile/ResumeImportReview";
import { createManualResumeReview, manualReviewWarnings } from "@/services/profile/manualResumeReview";
import type { CareerProfile } from "@/types/profile";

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
  const [pending, setPending] = useState<{ draft: CareerProfile; base: string }>();
  const [importErrors, setImportErrors] = useState<Record<string, string>>({});
  const [importing, setImporting] = useState(false);

  function discoverOpportunities() {
    if (!profile) return;
    setSearchRevision((revision) => revision + 1);
  }

  async function handleResumeUpload(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];

    if (!file) return;
    if (importing) return;
    setImporting(true);
    setPending(undefined);
    setImportErrors({});
    const base = JSON.stringify(getProfile() ?? null);
    setProfileStatus("Extracting resume text");

    try {
      const rawResumeText = await parseResume(file);
      setPending({ base, draft: createManualResumeReview(rawResumeText, file.name, getProfile()) });
      setProfileStatus("PDF text extracted locally. Edit and review your draft; saved profile unchanged.");
    } catch (error) {
      setProfileStatus(
        error instanceof Error
          ? error.message
          : "The resume could not be processed.",
      );
    } finally {
      setImporting(false);
      event.target.value = "";
    }
  }

  function saveImport() {
    if (!pending) return;
    const errors = validateProfile(pending.draft);
    setImportErrors(errors);
    if (Object.keys(errors).length) return;
    try {
      const outcome = commitResumeImport({ ...pending.draft, resumeImport: { ...pending.draft.resumeImport!, warnings: manualReviewWarnings(pending.draft) } }, pending.base, "replace-reviewed");
      setPending(undefined);
      setProfileStatus(resumeImportMessage(outcome));
    } catch (error) {
      setProfileStatus(error instanceof Error ? error.message : "Import was not saved.");
    }
  }

  function cancelImport() {
    setPending(undefined); setImportErrors({});
    setProfileStatus("Import cancelled; saved profile unchanged");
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
        <ResumeUploadCard onUpload={handleResumeUpload} disabled={importing || Boolean(pending)} />
        <ProfileStatusCard
          resumeUploaded={resumeUploaded}
          resumeName={resumeName}
          profileStatus={profile && profileStatus === "Waiting for resume upload" ? "Career profile restored" : profileStatus}
        />
      </div>

      {pending && <ResumeImportReview existing={JSON.parse(pending.base) ?? undefined} draft={pending.draft} errors={importErrors} onChange={draft => setPending({ ...pending, draft })}
        onApply={saveImport} onCancel={cancelImport} />}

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
