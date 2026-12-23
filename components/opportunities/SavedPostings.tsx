"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { ROUTES } from "@/lib/routes";
import {
  applicationStatuses, defaultTracking, saveTracking, type Tracking,
  postingSnapshot, readPostings, subscribeToPostings, type Posting,
} from "@/services/opportunities/postings";

import { savedAnalysis, readFields } from "@/services/opportunities/postingReview";
import { PostingEditor } from "./PostingEditor";
import { AnalysisTabs } from "./AnalysisTabs";
import "./intelligence.css";

const primary = "action";
const field = "mt-2";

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
    <form className="panel space-y-4" onSubmit={event => {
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
        <h2>Application tracking</h2>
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

export function SavedPostings({ id, children }: { id?: string; children?: React.ReactNode }) {
  const raw = useSyncExternalStore(subscribeToPostings, postingSnapshot, () => undefined);
  const [editor, setEditor] = useState<"new" | Posting>();
  if (raw === undefined) return <p>Loading postings…</p>;
  const saved = readPostings(raw);
  if (!saved) return <p role="alert">Saved postings could not be read from this browser.</p>;
  const item = saved.find(p => p.id === id);
  function open(value: Posting | "new") {
    setEditor(value);
    window.scrollTo(0, 0);
  }
  return <div className="jobs">
    <nav className="line md:hidden"><Link href={ROUTES.dashboard}>✦ Polaris</Link><Link href={ROUTES.profile}>Career profile</Link></nav>
    {editor ? <PostingEditor original={editor === "new" ? undefined : editor} close={() => setEditor(undefined)} /> :
      id ? <>
        <Link className="back" href={ROUTES.opportunities}>← All opportunities</Link>
        {item ? <PostingPage item={item} edit={() => open(item)} /> : <p>Posting unavailable in this browser.</p>}
      </> : <>
        <div className="panel hero line">
          <div><div className="eyebrow">Career workspace</div><h1>Opportunities</h1>
            <p>Review qualifications, compare your experience and tailor a resume.</p></div>
          <button className="primary" onClick={() => open("new")}><span aria-hidden>＋ </span>Add posting</button>
        </div>
        <div className="line"><h2>Saved postings · {saved.length}</h2><small>Stored in this browser</small></div>
        {!saved.length && <div className="panel"><h2>Start with a job description</h2>
          <p>Choose Add posting to paste the text or import a Greenhouse link.</p></div>}
        {saved.map(p => <Link key={p.id} className="panel line jobLink" href={ROUTES.opportunity(p.id)}>
          <div className="actions"><span className="avatar">{p.company[0]}</span>
            <div className="term"><strong>{p.title}</strong><p>{p.company}{p.deadline && " · Due " + p.deadline}</p></div>
          </div>
          <span className="pill">{(p.tracking ?? defaultTracking).status} ↗</span>
        </Link>)}
        {children}
      </>}
  </div>;
}


function PostingPage({ item, edit }: { item: Posting; edit: () => void }) {
  const analysis = savedAnalysis(item);
  const { location, arrangement, compensation } = readFields(item);
  const meta = [location, location.toLowerCase().includes(arrangement.toLowerCase()) ? "" : arrangement,
    compensation, item.deadline && "Apply by " + item.deadline].filter(Boolean);
  return <>
    <header className="panel hero">
      <div className="line"><div className="actions"><span className="avatar">{item.company[0]}</span>
        <strong>{item.company}</strong></div><span className="pill">{(item.tracking ?? defaultTracking).status}</span></div>
      <h1>{item.title}</h1>
      {meta.length > 0 && <p>{meta.join("   ·   ")}</p>}
      <div className="actions">
        <Link className="primary" href={ROUTES.tailorOpportunity(item.id)}>Tailor Application <span aria-hidden>→</span></Link>
        <button className="secondary" onClick={edit}>Edit posting</button>
        {item.link && <a target="_blank" rel="noopener noreferrer" href={item.link}>Original posting ↗</a>}
      </div>
    </header>
    <AnalysisTabs analysis={analysis} edit={edit} item={item}>
      <ApplicationTracking posting={item} />
    </AnalysisTabs>
  </>;
}
