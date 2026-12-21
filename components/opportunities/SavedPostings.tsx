"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useSyncExternalStore } from "react";
import { explicitDeadline, extractQualifications, jobText, skillsIn } from "@/services/opportunities/jobExtraction";
import { useCareerProfile } from "@/components/profile/useCareerProfile";
import { ROUTES } from "@/lib/routes";
import {
  applicationStatuses, defaultTracking, saveTracking, type Tracking,
  postingMatch, postingSnapshot, readPostings, savePosting, subscribeToPostings, type Posting,
} from "@/services/opportunities/postings";

const primary = "rounded-xl bg-white px-5 py-3 font-semibold text-black";
const field = "mt-2 w-full rounded-xl border border-white/20 bg-black/40 px-4 py-3 text-white";

function PostingForm({ original, close }: { original?: Posting; close: () => void }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const description = useRef<HTMLTextAreaElement>(null);
  const [fields, setFields] = useState({
    title: original?.title ?? "", company: original?.company ?? "",
    description: original?.description ?? "", deadline: original?.deadline ?? "",
    link: original?.link ?? "", skills: original?.requiredSkills.join(", ") ?? "",
    required: original?.required ?? "", preferred: original?.preferred ?? "", keywords: original?.keywords ?? "",
    eligibility: original?.eligibility ?? "",
  });
  function input(name: keyof typeof fields) {
    return { name, className: field, value: fields[name],
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        setFields({ ...fields, [name]: event.target.value });
        setMessage("");
      } };
  }
  const confirmed = fields.skills.split(",").map(skill => skill.trim().toLowerCase());

  async function importPosting() {
    if ([fields.company, fields.title, fields.description, fields.skills, fields.deadline, fields.required,
      fields.preferred, fields.eligibility, fields.keywords].some(Boolean) && !window.confirm("Replace the current posting fields and clear confirmed skills?")) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/opportunities/import", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: fields.link.trim() }),
      });
      const job = await response.json();
      if (!response.ok) throw new Error(job.error);
      const text = jobText(job.content);
      if (!text) throw new Error();
      setFields({ ...fields, title: job.title, company: job.company, description: text,
        deadline: explicitDeadline(text, job.deadline), skills: "", ...extractQualifications(text) });
      setMessage("Imported from Greenhouse. Review the text and confirm required skills before saving.");
    } catch {
      setError("Could not read this link. Choose Paste job description, then Extract from text. You can also enter everything manually.");
    } finally {
      setBusy(false);
    }
  }

  function extractText() {
    if ((fields.required || fields.preferred || fields.eligibility || fields.keywords) &&
        !window.confirm("Replace the qualifications, eligibility and keywords with a fresh extraction?")) return;
    setFields({ ...fields, ...extractQualifications(fields.description),
      deadline: fields.deadline || explicitDeadline(fields.description) });
    setError("");
    setMessage("Review the extracted text and confirm any required skills. Check your existing entries too.");
  }
  return (
    <form className="mt-5 space-y-5 rounded-2xl border border-white/15 p-6" onSubmit={event => {
      event.preventDefault();
      try {
        const id = savePosting(new FormData(event.currentTarget), original);
        close();
        if (!original) router.push(ROUTES.opportunity(id));
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not save this posting.");
      }
    }}>
      <h3 className="text-xl font-semibold">{original ? "Edit posting" : "Add posting"}</h3>
      <fieldset className="min-w-0 space-y-5" disabled={busy}>
      <label className="block">Posting URL (optional)
        <input {...input("link")} type="url" placeholder="https://job-boards.greenhouse.io/company/jobs/…" />
      </label>
      {!original && <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" className={primary} disabled={!fields.link.trim()} onClick={importPosting}>
            {busy ? "Reading posting…" : "Import from URL"}
          </button>
          <button type="button" className="underline" onClick={() => {
            if (!URL.canParse(fields.link)) setFields({ ...fields, link: "" });
            description.current?.focus();
          }}>Paste job description</button>
        </div>
        <p className="text-sm text-gray-400">Import supports public Greenhouse board links. For other sites, paste the description below.</p>
      </div>}
      {error && <p role="alert" className="text-amber-200">{error}</p>}
      {message && <p role="status">{message}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <label>Company<input {...input("company")} required /></label>
        <label>Role<input {...input("title")} required /></label>
        <label>Deadline (optional)<input {...input("deadline")} type="date" /></label>
      </div>
      <label className="block">Job description
        <textarea {...input("description")} ref={description} required rows={9} />
      </label>
      <button className="rounded-xl border border-white/20 px-4 py-2" disabled={!fields.description.trim()}
        type="button" onClick={extractText}>Extract from text</button>
      <p className="text-sm text-gray-400">Suggestions use headings and known terms. Review the source lines below and move or edit any misclassified text.</p>
      {(["required", "preferred"] as const).map(group => (
        <div key={group}>
          <label>{group === "required" ? "Required qualifications" : "Preferred qualifications"}
            <textarea {...input(group)} rows={4} />
          </label>
          <div className="flex flex-wrap gap-2">
            {skillsIn(fields[group]).map(skill => group === "preferred" ?
              <span className="text-sm text-gray-300" key={skill}>{skill}</span> :
              <button key={skill} type="button" className="rounded-lg border border-white/20 px-3 py-2 text-sm disabled:opacity-50"
                disabled={confirmed.includes(skill.toLowerCase())}
                onClick={() => setFields({ ...fields, skills: [fields.skills.trim(), skill].filter(Boolean).join(", ") })}>
                {confirmed.includes(skill.toLowerCase()) ? "Confirmed" : "Confirm"} {skill}
              </button>)}
          </div>
        </div>
      ))}
      <label className="block">Eligibility and work conditions
        <textarea {...input("eligibility")} rows={3} />
        <span className="text-sm text-gray-400">For review only. These conditions do not count toward your match score.</span>
      </label>
      <label className="block">General keywords<input {...input("keywords")} /></label>
      <label className="block">Confirmed required skills (optional)
        <input {...input("skills")} placeholder="Comma-separated skills listed in the posting" />
        <span className="text-sm text-gray-400">Only skills you confirm or type here count as requirements for matching. Remove any you do not want to use.</span>
      </label>
      <button className={primary}>{original ? "Save changes" : "Save posting"}</button>
      </fieldset>
      <button type="button" className="ml-5" onClick={close}>Cancel</button>
    </form>
  );
}

function ApplicationTracking({ posting }: { posting: Posting }) {
  const [edit, setEdit] = useState<{ original: Posting; values: Tracking }>();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const values = edit?.values ?? posting.tracking ?? defaultTracking;

  function change(fields: Partial<Tracking>) {
    setSaved(false);
    setError("");
    setEdit({ original: edit?.original ?? posting, values: { ...values, ...fields } });
  }

  return (
    <form className="space-y-4 border-y border-white/10 py-5" onSubmit={event => {
      event.preventDefault();
      if (!edit) return;
      try {
        saveTracking(edit.original, edit.values);
        setEdit(undefined);
        setError("");
        setSaved(true);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not save tracking.");
      }
    }}>
      <div>
        <h4 className="font-semibold">Application tracking</h4>
        <p className="text-sm text-gray-400">Updates stay in this browser. Submit your application directly to the employer.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>Status
          <select className={field} value={values.status}
            onChange={event => change({ status: event.target.value as Tracking["status"] })}>
            {applicationStatuses.map(status => <option className="bg-black" key={status}>{status}</option>)}
          </select>
        </label>
        <label>Submission date (optional)
          <input className={field} type="date" value={values.submittedOn}
            onChange={event => change({ submittedOn: event.target.value })} />
        </label>
      </div>
      <label className="block">Notes
        <textarea className={field} rows={3} value={values.notes}
          onChange={event => change({ notes: event.target.value })} />
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <button disabled={!edit} className={primary + " disabled:opacity-50"}>Save tracking</button>
        {edit && <button type="button" onClick={() => {
          setEdit(undefined);
          setError("");
        }}>Cancel</button>}
        {saved && <p role="status">Tracking saved.</p>}
        {error && <p role="alert" className="text-amber-200">{error}</p>}
      </div>
    </form>
  );
}

export function SavedPostings({ id }: { id?: string }) {
  const profile = useCareerProfile();
  const raw = useSyncExternalStore(subscribeToPostings, postingSnapshot, () => undefined);
  const [editor, setEditor] = useState<"new" | Posting>();
  if (raw === undefined) return <p>Loading postings…</p>;
  const saved = readPostings(raw);
  if (!saved) return <p role="alert">Saved postings could not be read from this browser.</p>;
  const items = id ? saved.filter(item => item.id === id) : saved;
  return (
    <section className="space-y-4">
      {id ? <Link href={ROUTES.opportunities} className="text-gray-300">← All opportunities</Link> : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-xl font-semibold">Saved postings</h3>
          {!editor && <button className={primary} onClick={() => setEditor("new")}>Add posting</button>}
        </div>
      )}
      {editor && <PostingForm original={editor === "new" ? undefined : editor} close={() => setEditor(undefined)} />}
      {!editor && !items.length && <p className="text-gray-400">
        {id ? "Posting unavailable in this browser." : "No postings saved in this browser yet."}
      </p>}
      {(!id || !editor) && items.map(item => (
        <article key={item.id} className="space-y-3 rounded-2xl border border-white/10 bg-black/30 p-5 wrap-anywhere">
          <h3 className="text-xl font-semibold">{id ? item.title : (
            <Link className="underline underline-offset-4" href={ROUTES.opportunity(item.id)}>{item.title}</Link>
          )}</h3>
          {!id && <span className="inline-block rounded-full bg-white/10 px-3 py-1 text-sm">
            {(item.tracking ?? defaultTracking).status}
          </span>}
          <p>{item.company}{item.deadline && ` · Deadline ${item.deadline}`}</p>
          <p className="text-sm text-gray-300">{postingMatch(item, profile)}</p>
          {id && <>
            <div className="flex flex-wrap items-center gap-5">
              <Link className={primary} href={ROUTES.tailorOpportunity(item.id)}>Tailor Application</Link>
              <button className="rounded-xl border border-white/20 px-5 py-3" onClick={() => setEditor(item)}>Edit posting</button>
              {item.link && <a className="underline" href={item.link} target="_blank" rel="noopener noreferrer">Original posting ↗</a>}
            </div>
            <ApplicationTracking posting={item} />
            {item.requiredSkills.length > 0 && <p>Required skills: {item.requiredSkills.join(", ")}</p>}
            {item.required && <p className="whitespace-pre-wrap"><strong>Required qualifications</strong><br />{item.required}</p>}
            {item.preferred && <p className="whitespace-pre-wrap"><strong>Preferred qualifications</strong><br />{item.preferred}</p>}
            {item.eligibility && <p className="whitespace-pre-wrap"><strong>Eligibility and work conditions</strong><br />{item.eligibility}</p>}
            {item.keywords && <p>General keywords: {item.keywords}</p>}
            <h4 className="pt-3 font-semibold">Job description</h4>
            <p className="whitespace-pre-wrap text-gray-300">{item.description}</p>
          </>}
        </article>
      ))}
    </section>
  );
}
