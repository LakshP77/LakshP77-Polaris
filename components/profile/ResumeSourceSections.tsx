import { useState } from "react";
import type { CareerProfile } from "@/types/profile";

type Kind = "experience" | "leadership" | "project";
export function ResumeSourceSections({ draft, onChange, onSelect }: {
  draft: CareerProfile; onChange: (draft: CareerProfile) => void; onSelect?: (source: string) => void;
}) {
  const [kinds, setKinds] = useState<Record<string, Kind>>({});
  const lines = (draft.resumeImport?.rawText ?? "").replace(/\r/g, "").split("\n").map(line => line.trim()).filter(Boolean);
  function add(section: NonNullable<NonNullable<CareerProfile["resumeImport"]>["sourceReview"]>[number]) {
    const kind = kinds[section.id] ?? "experience";
    const source = lines.slice(section.startLine - 1, section.endLine).join("\n");
    onSelect?.(source);
    const items = kind === "project" ? draft.projects : draft.experiences;
    const id = items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
    const sourceSectionId = `${draft.resumeImport?.importedAt}:${section.id}`;
    onChange(kind === "project"
      ? { ...draft, projects: [...draft.projects, { id, name: "", description: source, skills: [], sourceSectionId }] }
      : { ...draft, experiences: [...draft.experiences, { id, kind, title: "", organization: "", description: source, skills: [], sourceSectionId }] });
    requestAnimationFrame(() => {
      const entry = document.getElementById(`${kind === "project" ? "project" : "experience"}-${id}`);
      entry?.scrollIntoView({ behavior: "smooth", block: "center" });
      entry?.querySelector("input")?.focus({ preventScroll: true });
    });
  }
  return <section aria-label="Resume source sections" className="mt-5 space-y-3">
    <h3 className="font-semibold">Resume sections awaiting manual conversion</h3>
    <p className="text-sm text-gray-400">Source text is not a profile entry. Add Entry copies the section into the manual editor; fill in its fields and remove unrelated text. Review checkboxes only record that you read the section.</p>
    {draft.resumeImport?.sourceReview?.map(section => {
      const source = lines.slice(section.startLine - 1, section.endLine).join("\n");
      const linked = [...draft.experiences, ...draft.projects].filter(entry => entry.sourceSectionId === `${draft.resumeImport?.importedAt}:${section.id}`);
      return <div key={section.id} className="rounded-xl border border-white/10 p-3">
        <h4 className="font-semibold">{section.heading}</h4>
        <p className="mt-1 text-sm text-amber-200">{linked.length ? `${linked.length} manually added entry/entries linked; review remaining source for omissions.` : "Not yet converted into entries. Existing saved entries do not establish conversion."}</p>
        <details className="mt-2"><summary>View section text</summary><pre className="whitespace-pre-wrap text-sm">{source}</pre></details>
        <label className="mt-2 block text-sm"><input type="checkbox" checked={section.reviewed} onChange={event => onChange({ ...draft, resumeImport: { ...draft.resumeImport!, sourceReview: draft.resumeImport!.sourceReview!.map(item => item.id === section.id ? { ...item, reviewed: event.target.checked } : item) } })} /> Reviewed section: {section.heading}</label>
        <label className="mt-2 block text-sm">Entry type for {section.heading}<select className="ml-2 rounded bg-gray-900 p-2" value={kinds[section.id] ?? "experience"} onChange={event => setKinds({ ...kinds, [section.id]: event.target.value as Kind })}><option value="experience">Experience</option><option value="leadership">Leadership</option><option value="project">Project</option></select></label>
        <button type="button" onClick={() => add(section)} className="mt-2 rounded-lg border border-white/30 px-3 py-2">Add Entry: {section.heading}</button>
        {onSelect && <button type="button" onClick={() => onSelect(source)} className="ml-2 mt-2 rounded-lg border border-white/20 px-3 py-2 text-sm">Select source: {section.heading}</button>}
      </div>;
    })}
  </section>;
}
