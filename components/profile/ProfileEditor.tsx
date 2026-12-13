import { EditableTagList } from "@/components/profile/EditableTagList";
import { appendSource, splitSelectedSkills } from "@/services/profile/manualResumeReview";
import type { CareerProfile, Experience, Project } from "@/types/profile";

type ProfileEditorProps = {
  draft: CareerProfile;
  errors: Record<string, string>;
  onChange: (draft: CareerProfile) => void;
  selectedSource?: string;
  showPreferences?: boolean;
  existing?: CareerProfile;
};
const inputClass = "mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 outline-none focus:border-white/30";
function ErrorMessage({ message }: { message?: string }) {
  return message ? <p className="mt-2 text-sm text-red-300">{message}</p> : null;
}
function nextId(items: { id: number }[]): number {
  return items.reduce((maximum, item) => Math.max(maximum, item.id), 0) + 1;
}
function SourceButton({ source, onUse, children }: { source?: string; onUse: () => void; children: React.ReactNode }) {
  return source === undefined ? null : <button type="button" disabled={!source.trim()} onClick={onUse} className="mt-2 rounded-lg border border-white/20 px-3 py-2 text-sm disabled:opacity-40">{children}</button>;
}
function TextField({ label, value, onChange, multiline, error }: { label: string; value: string; onChange: (value: string) => void; multiline?: boolean; error?: string }) {
  return <div className="mt-4"><label className="block text-sm text-gray-300">{label}{multiline
    ? <textarea value={value} onChange={event => onChange(event.target.value)} rows={4} className={inputClass} />
    : <input value={value} onChange={event => onChange(event.target.value)} className={inputClass} />}</label><ErrorMessage message={error} /></div>;
}
export function ProfileEditor({ draft, errors, onChange, selectedSource, showPreferences = true, existing }: ProfileEditorProps) {
  function updateExperience(index: number, experience: Experience) {
    const experiences = [...draft.experiences]; experiences[index] = experience; onChange({ ...draft, experiences });
  }
  function updateProject(index: number, project: Project) {
    const projects = [...draft.projects]; projects[index] = project; onChange({ ...draft, projects });
  }
  function addExperience(kind: "experience" | "leadership") {
    onChange({ ...draft, experiences: [...draft.experiences, { id: nextId(draft.experiences), kind, title: "", organization: "", description: "", skills: [] }] });
  }
  function entryStatus(entry: { id: number }, saved: { id: number }[]) {
    const previous = saved.find(item => item.id === entry.id);
    return !previous ? "New draft entry" : JSON.stringify(previous) === JSON.stringify(entry) ? "Existing saved entry - unchanged" : "Changed draft entry";
  }
  return <div className="mt-6 space-y-6">
    <section className="rounded-2xl border border-white/10 bg-white/5 p-6">
      <TextField label="Name" value={draft.name} onChange={name => onChange({ ...draft, name })} error={errors.name} />
      <TextField label="Education" multiline value={draft.education} onChange={education => onChange({ ...draft, education })} error={errors.education} />
      <SourceButton source={selectedSource} onUse={() => onChange({ ...draft, education: selectedSource ?? "" })}>Use selected source for education</SourceButton>
      <label className="mt-4 block text-sm text-gray-300">Graduation year<input type="number" value={draft.graduationYear || ""} onChange={event => onChange({ ...draft, graduationYear: Number(event.target.value) })} className={inputClass} /></label><ErrorMessage message={errors.graduationYear} />
    </section>
    <section className="rounded-2xl border border-white/10 bg-white/5 p-6">
      <h2 className="mb-4 text-xl font-semibold">Skills</h2>
      <EditableTagList label="skill" items={draft.skills} onChange={skills => onChange({ ...draft, skills })} />
      <SourceButton source={selectedSource} onUse={() => onChange({ ...draft, skills: [...new Set([...draft.skills, ...splitSelectedSkills(selectedSource ?? "")])] })}>Add selected source skills</SourceButton>
      {selectedSource !== undefined && <p className="mt-2 text-sm text-gray-400">Select only a listed skills block. Category labels and commas are removed; no skills are inferred.</p>}
    </section>
    {showPreferences && <section className="grid gap-6 lg:grid-cols-2">
      <ListCard title="Target Roles" items={draft.targetRoles} onChange={targetRoles => onChange({ ...draft, targetRoles })} />
      <ListCard title="Interests" items={draft.interests} onChange={interests => onChange({ ...draft, interests })} />
    </section>}
    <EditorSection title="Experience & leadership" addLabel="Add Experience" onAdd={() => addExperience("experience")} secondaryAction={<button type="button" onClick={() => addExperience("leadership")} className="rounded-xl border border-white/20 px-4 py-2 font-semibold">Add Leadership</button>}>
      {draft.experiences.map((experience, index) => <article id={`experience-${experience.id}`} key={experience.id} aria-label={`Career entry ${index + 1}`} data-career-kind={experience.kind ?? "experience"} className="rounded-xl border border-white/10 p-5">
        <div className="flex justify-between"><span>{experience.kind === "leadership" ? "Leadership" : "Experience"}</span><button type="button" onClick={() => onChange({ ...draft, experiences: draft.experiences.filter(item => item.id !== experience.id) })} className="text-sm text-red-300">Delete</button></div>
        {existing && <p className="mt-2 text-sm text-amber-200">{entryStatus(experience, existing.experiences)}</p>}
        <TextField label="Title" value={experience.title} onChange={title => updateExperience(index, { ...experience, title })} error={errors[`experiences.${index}.title`]} />
        <TextField label="Organization" value={experience.organization} onChange={organization => updateExperience(index, { ...experience, organization })} error={errors[`experiences.${index}.organization`]} />
        <TextField label="Dates" value={experience.dates ?? ""} onChange={dates => updateExperience(index, { ...experience, dates })} />
        <TextField label="Location" value={experience.location ?? ""} onChange={location => updateExperience(index, { ...experience, location })} />
        <label className="mt-4 block text-sm text-gray-300">Evidence category<select value={experience.kind ?? "experience"} onChange={event => updateExperience(index, { ...experience, kind: event.target.value as "experience" | "leadership" })} className={inputClass}><option value="experience">Experience</option><option value="leadership">Leadership &amp; Involvement</option></select></label>
        <TextField label="Original source header (optional)" multiline value={experience.sourceHeader ?? ""} onChange={sourceHeader => updateExperience(index, { ...experience, sourceHeader })} />
        <SourceButton source={selectedSource} onUse={() => updateExperience(index, { ...experience, sourceHeader: selectedSource })}>Use selected source as header</SourceButton>
        <TextField label="Description" multiline value={experience.description} onChange={description => updateExperience(index, { ...experience, description })} error={errors[`experiences.${index}.description`]} />
        <SourceButton source={selectedSource} onUse={() => updateExperience(index, { ...experience, description: appendSource(experience.description, selectedSource ?? "") })}>Append selected source to description</SourceButton>
        <div className="mt-4"><p className="mb-2 text-sm text-gray-300">Entry skills</p><EditableTagList label="entry skill" items={experience.skills} onChange={skills => updateExperience(index, { ...experience, skills })} /></div>
      </article>)}
    </EditorSection>
    <EditorSection title="Projects" addLabel="Add Project" onAdd={() => onChange({ ...draft, projects: [...draft.projects, { id: nextId(draft.projects), name: "", description: "", skills: [] }] })}>
      {draft.projects.map((project, index) => <article id={`project-${project.id}`} key={project.id} aria-label={`Project entry ${index + 1}`} data-career-kind="project" className="rounded-xl border border-white/10 p-5">
        <div className="flex justify-end"><button type="button" onClick={() => onChange({ ...draft, projects: draft.projects.filter(item => item.id !== project.id) })} className="text-sm text-red-300">Delete</button></div>
        {existing && <p className="mt-2 text-sm text-amber-200">{entryStatus(project, existing.projects)}</p>}
        <TextField label="Name" value={project.name} onChange={name => updateProject(index, { ...project, name })} error={errors[`projects.${index}.name`]} />
        <TextField label="Dates" value={project.dates ?? ""} onChange={dates => updateProject(index, { ...project, dates })} />
        <TextField label="Original source header (optional)" multiline value={project.sourceHeader ?? ""} onChange={sourceHeader => updateProject(index, { ...project, sourceHeader })} />
        <SourceButton source={selectedSource} onUse={() => updateProject(index, { ...project, sourceHeader: selectedSource })}>Use selected source as header</SourceButton>
        <TextField label="Description" multiline value={project.description} onChange={description => updateProject(index, { ...project, description })} error={errors[`projects.${index}.description`]} />
        <SourceButton source={selectedSource} onUse={() => updateProject(index, { ...project, description: appendSource(project.description, selectedSource ?? "") })}>Append selected source to description</SourceButton>
        <div className="mt-4"><p className="mb-2 text-sm text-gray-300">Entry skills</p><EditableTagList label="entry skill" items={project.skills} onChange={skills => updateProject(index, { ...project, skills })} /></div>
      </article>)}
    </EditorSection>
  </div>;
}
function ListCard({ title, items, onChange }: { title: string; items: string[]; onChange: (items: string[]) => void }) {
  return <div className="rounded-2xl border border-white/10 bg-white/5 p-6"><h2 className="mb-4 text-xl font-semibold">{title}</h2><EditableTagList label={title.toLocaleLowerCase().replace(/s$/, "")} items={items} onChange={onChange} /></div>;
}
function EditorSection({ title, addLabel, onAdd, secondaryAction, children }: { title: string; addLabel: string; onAdd: () => void; secondaryAction?: React.ReactNode; children: React.ReactNode }) {
  return <section className="rounded-2xl border border-white/10 bg-white/5 p-6"><div className="flex flex-wrap items-center justify-between gap-4"><h2 className="text-2xl font-semibold">{title}</h2><div className="flex flex-wrap gap-2"><button type="button" onClick={onAdd} className="rounded-xl border border-white/20 px-4 py-2 font-semibold">{addLabel}</button>{secondaryAction}</div></div><div className="mt-6 space-y-4">{children}</div></section>;
}
