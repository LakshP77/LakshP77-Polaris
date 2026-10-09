"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { useCareerProfile } from "@/components/profile/useCareerProfile";
import { ROUTES } from "@/lib/routes";
import { generateTailoredApplication } from "@/services/tailoring/tailoringService";
import type { Opportunity } from "@/types/opportunity";
import type { TailoredApplication } from "@/types/tailoring";

type GenerationStatus = "preparing" | "generating" | "generated" | "error";

export function TailoringStudio({ opportunity }: { opportunity: Opportunity }) {
  const profile = useCareerProfile();
  const [status, setStatus] = useState<GenerationStatus>("preparing");
  const [application, setApplication] = useState<TailoredApplication>();
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<"resume" | "coverLetter">("resume");
  const generationInFlight = useRef(false);

  async function generateApplication() {
    if (!profile || generationInFlight.current) return;

    generationInFlight.current = true;
    setError("");
    setStatus("generating");

    try {
      const generatedApplication = await generateTailoredApplication(profile, opportunity);
      setApplication(generatedApplication);
      setStatus("generated");
    } catch (generationError) {
      setError(generationError instanceof Error ? generationError.message : "The application could not be generated.");
      setStatus("error");
    } finally {
      generationInFlight.current = false;
    }
  }

  return (
    <AppShell activeItem="opportunities">
      <PageHeader
        eyebrow="Tailoring Studio"
        title={`${opportunity.title} — ${opportunity.company}`}
        description={`${opportunity.type} · ${opportunity.location}`}
        action={<Link href={ROUTES.opportunities} className="rounded-xl border border-white/20 px-5 py-3">Back to Opportunities</Link>}
      />

      {!profile ? (
        <div className="mt-10 rounded-2xl border border-dashed border-white/10 p-10 text-center text-gray-400">
          <p>Upload a resume or build your Career Knowledge Base before tailoring an application.</p>
          <Link href={ROUTES.dashboard} className="mt-5 inline-block rounded-xl border border-white/20 px-5 py-3 text-white">Go to Command Center</Link>
        </div>
      ) : status !== "generated" || !application ? (
        <div className="mt-10 rounded-2xl border border-white/10 bg-white/5 p-10 text-center text-gray-400" role="status">
          {status === "preparing" && <><p>Ready to prepare grounded career context.</p><button type="button" onClick={generateApplication} className="mt-5 rounded-xl bg-white px-5 py-3 font-semibold text-black">Generate Application</button></>}
          {status === "generating" && "Generating evidence-grounded application drafts…"}
          {status === "error" && <><p>{error}</p><button type="button" onClick={generateApplication} className="mt-5 rounded-xl border border-white/20 px-5 py-3 font-semibold text-white">Retry Generation</button></>}
        </div>
      ) : (
        <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
          <section className="rounded-2xl border border-white/10 bg-white/5 p-6">
            <div className="flex gap-2 border-b border-white/10 pb-4">
              <TabButton active={activeTab === "resume"} onClick={() => setActiveTab("resume")}>Tailored Resume</TabButton>
              <TabButton active={activeTab === "coverLetter"} onClick={() => setActiveTab("coverLetter")}>Cover Letter</TabButton>
            </div>

            {activeTab === "resume" ? (
              <ResumeEditor application={application} onChange={setApplication} />
            ) : (
              <div className="mt-6">
                <label className="text-sm text-gray-400" htmlFor="cover-letter">Editable cover letter draft</label>
                <textarea id="cover-letter" rows={18} value={application.coverLetter.body} onChange={(event) => setApplication({ ...application, coverLetter: { ...application.coverLetter, body: event.target.value } })} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-4 leading-7 outline-none focus:border-white/30" />
              </div>
            )}
          </section>

          <EvidencePanel application={application} />
        </div>
      )}
    </AppShell>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={`rounded-lg px-4 py-2 text-sm font-semibold ${active ? "bg-white text-black" : "border border-white/10 text-gray-300"}`}>{children}</button>;
}

function ResumeEditor({ application, onChange }: { application: TailoredApplication; onChange: (application: TailoredApplication) => void }) {
  const { resume } = application;
  return (
    <div className="mt-6 space-y-6">
      <div><h2 className="text-2xl font-semibold">{resume.name}</h2>{resume.education && <p className="mt-1 text-gray-400">{resume.education}{resume.graduationYear ? ` · ${resume.graduationYear}` : ""}</p>}</div>
      {resume.skills.length > 0 && <div><h3 className="text-lg font-semibold">Prioritized Skills</h3><p className="mt-2 text-gray-300">{resume.skills.join(" · ")}</p></div>}
      {resume.experiences.length > 0 && <div><h3 className="text-lg font-semibold">Experience</h3><div className="mt-3 space-y-4">{resume.experiences.map((experience, index) => <div key={experience.id} className="rounded-xl border border-white/10 p-4"><p className="font-semibold">{experience.title} — {experience.organization}</p><textarea aria-label={`Description for ${experience.title}`} rows={4} value={experience.description} onChange={(event) => { const experiences = [...resume.experiences]; experiences[index] = { ...experience, description: event.target.value }; onChange({ ...application, resume: { ...resume, experiences } }); }} className="mt-3 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm outline-none focus:border-white/30" /></div>)}</div></div>}
      {resume.projects.length > 0 && <div><h3 className="text-lg font-semibold">Projects</h3><div className="mt-3 space-y-4">{resume.projects.map((project, index) => <div key={project.id} className="rounded-xl border border-white/10 p-4"><p className="font-semibold">{project.name}</p><textarea aria-label={`Description for ${project.name}`} rows={4} value={project.description} onChange={(event) => { const projects = [...resume.projects]; projects[index] = { ...project, description: event.target.value }; onChange({ ...application, resume: { ...resume, projects } }); }} className="mt-3 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm outline-none focus:border-white/30" /></div>)}</div></div>}
    </div>
  );
}

function EvidencePanel({ application }: { application: TailoredApplication }) {
  const groups = [
    ["Skills used", "skill"], ["Experiences used", "experience"], ["Projects used", "project"],
    ["Education used", "education"], ["Interests used", "interest"], ["Target roles used", "targetRole"],
  ] as const;

  return <aside className="rounded-2xl border border-white/10 bg-white/5 p-6"><h2 className="text-xl font-semibold">Evidence Used</h2><p className="mt-2 text-sm text-gray-400">Selected from your Career Knowledge Base.</p><div className="mt-6 space-y-5">{groups.map(([title, kind]) => { const items = application.evidence.filter((item) => item.kind === kind); return items.length ? <div key={kind}><h3 className="text-sm font-semibold text-gray-300">{title}</h3><ul className="mt-2 space-y-1 text-sm text-gray-400">{items.map((item) => <li key={`${item.kind}-${item.sourceId ?? item.label}`}>• {item.label}</li>)}</ul></div> : null; })}</div></aside>;
}
