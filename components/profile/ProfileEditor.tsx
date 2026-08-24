import { EditableTagList } from "@/components/profile/EditableTagList";
import type { CareerProfile, Experience, Project } from "@/types/profile";

type ProfileEditorProps = {
  draft: CareerProfile;
  errors: Record<string, string>;
  onChange: (draft: CareerProfile) => void;
};

const inputClass = "mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 outline-none focus:border-white/30";

function ErrorMessage({ message }: { message?: string }) {
  return message ? <p className="mt-2 text-sm text-red-300">{message}</p> : null;
}

function nextId(items: { id: number }[]): number {
  return items.reduce((maximum, item) => Math.max(maximum, item.id), 0) + 1;
}

export function ProfileEditor({ draft, errors, onChange }: ProfileEditorProps) {
  function updateExperience(index: number, experience: Experience) {
    const experiences = [...draft.experiences];
    experiences[index] = experience;
    onChange({ ...draft, experiences });
  }

  function updateProject(index: number, project: Project) {
    const projects = [...draft.projects];
    projects[index] = project;
    onChange({ ...draft, projects });
  }

  return (
    <div className="mt-10 space-y-6">
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-white/5 p-6">
          <label className="block text-sm text-gray-300">Name<input value={draft.name} onChange={(event) => onChange({ ...draft, name: event.target.value })} className={inputClass} /></label>
          <ErrorMessage message={errors.name} />
          <label className="mt-4 block text-sm text-gray-300">Education<input value={draft.education} onChange={(event) => onChange({ ...draft, education: event.target.value })} className={inputClass} /></label>
          <ErrorMessage message={errors.education} />
          <label className="mt-4 block text-sm text-gray-300">Graduation year<input type="number" value={draft.graduationYear || ""} onChange={(event) => onChange({ ...draft, graduationYear: Number(event.target.value) })} className={inputClass} /></label>
          <ErrorMessage message={errors.graduationYear} />
        </div>
        <ListCard title="Target Roles" items={draft.targetRoles} onChange={(targetRoles) => onChange({ ...draft, targetRoles })} />
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <ListCard title="Skills" items={draft.skills} onChange={(skills) => onChange({ ...draft, skills })} />
        <ListCard title="Interests" items={draft.interests} onChange={(interests) => onChange({ ...draft, interests })} />
      </section>

      <EditorSection title="Experience" addLabel="Add Experience" onAdd={() => onChange({ ...draft, experiences: [...draft.experiences, { id: nextId(draft.experiences), title: "", organization: "", description: "", skills: [] }] })}>
        {draft.experiences.map((experience, index) => (
          <article key={experience.id} className="rounded-xl border border-white/10 p-5">
            <div className="flex justify-end"><button type="button" onClick={() => onChange({ ...draft, experiences: draft.experiences.filter((item) => item.id !== experience.id) })} className="text-sm text-red-300">Delete</button></div>
            <label className="block text-sm text-gray-300">Title<input value={experience.title} onChange={(event) => updateExperience(index, { ...experience, title: event.target.value })} className={inputClass} /></label><ErrorMessage message={errors[`experiences.${index}.title`]} />
            <label className="mt-4 block text-sm text-gray-300">Organization<input value={experience.organization} onChange={(event) => updateExperience(index, { ...experience, organization: event.target.value })} className={inputClass} /></label><ErrorMessage message={errors[`experiences.${index}.organization`]} />
            <label className="mt-4 block text-sm text-gray-300">Description<textarea value={experience.description} onChange={(event) => updateExperience(index, { ...experience, description: event.target.value })} rows={3} className={inputClass} /></label><ErrorMessage message={errors[`experiences.${index}.description`]} />
            <div className="mt-4"><p className="mb-2 text-sm text-gray-300">Skills</p><EditableTagList label="skill" items={experience.skills} onChange={(skills) => updateExperience(index, { ...experience, skills })} /></div>
          </article>
        ))}
      </EditorSection>

      <EditorSection title="Projects" addLabel="Add Project" grid onAdd={() => onChange({ ...draft, projects: [...draft.projects, { id: nextId(draft.projects), name: "", description: "", skills: [] }] })}>
        {draft.projects.map((project, index) => (
          <article key={project.id} className="rounded-xl border border-white/10 p-5">
            <div className="flex justify-end"><button type="button" onClick={() => onChange({ ...draft, projects: draft.projects.filter((item) => item.id !== project.id) })} className="text-sm text-red-300">Delete</button></div>
            <label className="block text-sm text-gray-300">Name<input value={project.name} onChange={(event) => updateProject(index, { ...project, name: event.target.value })} className={inputClass} /></label><ErrorMessage message={errors[`projects.${index}.name`]} />
            <label className="mt-4 block text-sm text-gray-300">Description<textarea value={project.description} onChange={(event) => updateProject(index, { ...project, description: event.target.value })} rows={3} className={inputClass} /></label><ErrorMessage message={errors[`projects.${index}.description`]} />
            <div className="mt-4"><p className="mb-2 text-sm text-gray-300">Skills</p><EditableTagList label="skill" items={project.skills} onChange={(skills) => updateProject(index, { ...project, skills })} /></div>
          </article>
        ))}
      </EditorSection>
    </div>
  );
}

function ListCard({ title, items, onChange }: { title: string; items: string[]; onChange: (items: string[]) => void }) {
  return <div className="rounded-2xl border border-white/10 bg-white/5 p-6"><h2 className="mb-4 text-xl font-semibold">{title}</h2><EditableTagList label={title.toLocaleLowerCase().replace(/s$/, "")} items={items} onChange={onChange} /></div>;
}

function EditorSection({ title, addLabel, onAdd, grid = false, children }: { title: string; addLabel: string; onAdd: () => void; grid?: boolean; children: React.ReactNode }) {
  return <section className="rounded-2xl border border-white/10 bg-white/5 p-6"><div className="flex items-center justify-between gap-4"><h2 className="text-2xl font-semibold">{title}</h2><button type="button" onClick={onAdd} className="rounded-xl border border-white/20 px-4 py-2 font-semibold">{addLabel}</button></div><div className={`mt-6 ${grid ? "grid gap-4 lg:grid-cols-2" : "space-y-4"}`}>{children}</div></section>;
}
