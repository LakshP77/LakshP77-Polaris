"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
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
      <div className="grid gap-4 sm:grid-cols-2">
        <label>Company<input className={field} name="company" required defaultValue={original?.company} /></label>
        <label>Role<input className={field} name="title" required defaultValue={original?.title} /></label>
      </div>
      <label className="block">Job description
        <textarea className={field} name="description" required rows={9} defaultValue={original?.description} />
      </label>
      <label className="block">Required skills (optional)
        <input className={field} name="skills" placeholder="Comma-separated skills listed in the posting" defaultValue={original?.requiredSkills.join(", ")} />
        <span className="text-sm text-gray-400">Matching uses the skills you enter here.</span>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>Posting URL (optional)<input className={field} name="link" type="url" defaultValue={original?.link} /></label>
        <label>Deadline (optional)<input className={field} name="deadline" type="date" defaultValue={original?.deadline} /></label>
      </div>
      {error && <p role="alert" className="text-amber-200">{error}</p>}
      <button className={primary}>{original ? "Save changes" : "Save posting"}</button>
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
            <h4 className="pt-3 font-semibold">Job description</h4>
            <p className="whitespace-pre-wrap text-gray-300">{item.description}</p>
          </>}
        </article>
      ))}
    </section>
  );
}
