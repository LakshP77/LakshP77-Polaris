import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ROUTES } from "@/lib/routes";
import { explicitDeadline, jobText } from "@/services/opportunities/jobExtraction";
import { savePosting, type Posting } from "@/services/opportunities/postings";
import { analyzePosting, detectFields, prepareReview, readFields, savedAnalysis, type JobFields } from "@/services/opportunities/postingReview";
import { AnalysisTabs } from "./AnalysisTabs";
import { QualificationReview } from "./QualificationReview";

export function PostingEditor({ original, close }: { original?: Posting; close: () => void }) {
  const router = useRouter();
  const review = useRef<HTMLDetailsElement>(null);
  function refine() {
    if (!review.current) return;
    review.current.open = true;
    review.current.querySelector("summary")?.focus();
    review.current.scrollIntoView();
  }
  const [fields, setFields] = useState(() => readFields(original));
  const [analysis, update] = useState(() => original && savedAnalysis(original));
  const [snapshot, setSnapshot] = useState(original?.description);
  const [revision, setRevision] = useState(0);
  const [analyzed, setAnalyzed] = useState(fields.description);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<string>();

  function input(name: keyof JobFields) {
    return { name, value: fields[name], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setFields({ ...fields, [name]: e.target.value });
      setError("");
    }};
  }
  function analyze(data: JobFields) {
    window.scrollTo(0, 0);
    setError("");
    setFields(detectFields(data));
    setSnapshot(snapshot ?? data.description);
    setRevision(n => n + 1);
    setAnalyzed(data.description);
    update(analyzePosting(data.description, analysis));
  }
  async function readUrl() {
    if (fields.description && !window.confirm("Replace the pasted description with this posting?")) return;
    setBusy(true);
    try {
      const response = await fetch("/api/opportunities/import", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: fields.link.trim() }) });
      const job = await response.json();
      const description = response.ok && jobText(job.content);
      if (!description) throw new Error();
      analyze({ ...fields, company: job.company, title: job.title, location: job.location ?? "",
        description, deadline: explicitDeadline(description, job.deadline) });
    } catch {
      setError("Couldn’t read this link. Paste the description below to continue.");
    } finally {
      setBusy(false);
    }
  }
  function save(tailor = false) {
    if (!analysis) return;
    try {
      const result = prepareReview(fields, analysis, original);
      result.data.set("originalDescription", snapshot ?? fields.description);
      const id = savePosting(result.data, original, result.analysis);
      if (tailor) router.push(ROUTES.tailorOpportunity(id));
      else if (original) close();
      else router.push(ROUTES.opportunity(id));
      window.scrollTo(0, 0);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save.");
    }
  }
  const description = <label>Paste job description<textarea {...input("description")} rows={analysis ? 6 : 10} placeholder="Paste the full posting, including qualifications and responsibilities…" /></label>;
  const changed = analyzed !== fields.description;
  return <>
    {!analysis && <div className="line"><h1>Add posting</h1><button onClick={close}>Cancel</button></div>}
    {!analysis ? <fieldset disabled={busy} className="panel intake">
      <label>Greenhouse posting URL<input type="url" placeholder="https://job-boards.greenhouse.io/…" {...input("link")} /></label>
      <button className="action" disabled={!fields.link.trim()} onClick={readUrl}>{busy ? "Importing…" : "Import from URL"}</button>
      {error && <p role="alert">{error}</p>}
      <div className="divider">or</div>
      {description}
      <div className="line"><small>Analysis runs in this browser.</small>
        <button className="primary" disabled={!fields.description.trim()} onClick={() => analyze(fields)}>Analyze posting</button></div>
    </fieldset> : <>
      <header className="panel hero" id="preview">
        <div className="line"><strong>{fields.company || "Company not specified"}</strong><button onClick={close}>Cancel</button></div>
        <h1>{fields.title || "Posting analysis"}</h1>
        <p>{[fields.location, fields.compensation, fields.deadline].filter(Boolean).join(" · ")}</p>
        <div className="actions">
          <button className="primary" disabled={changed || !!editing} onClick={() => save(true)}>Tailor Application</button>
          <button className="secondary" disabled={changed || !!editing} onClick={() => save()}>{original ? "Save edits" : "Save opportunity"}</button>
          <small>Tailoring saves this posting in your browser.</small>
        </div>
      </header>
      <details className="panel" open={!!original || !fields.company || !fields.title}>
        <summary>Edit posting details</summary>
        <div className="pair">
          <label>Company<input {...input("company")} required /></label>
          <label>Role<input {...input("title")} required /></label>
        </div>
        <details className="proof"><summary>Posting details & description</summary>
          <div className="pair">
            <label>Location<input {...input("location")} /></label>
            <label>Work arrangement<input {...input("arrangement")} /></label>
            <label>Compensation<input {...input("compensation")} /></label>
            <label>Deadline<input type="date" {...input("deadline")} /></label>
          </div>
          <label>Original posting URL<input {...input("link")} /></label>
          {description}
          <button className="action" disabled={!fields.description.trim() || !!editing} onClick={() => analyze(fields)}>Reanalyze</button>
          <small>Confirmed edits and rejected suggestions are kept.</small>
        </details>
      </details>
      <AnalysisTabs analysis={analysis} item={{ description: analyzed, originalDescription: original?.originalDescription ?? snapshot }} edit={refine}>
        <section className="panel"><p>Save this posting to manage status, submission date and notes on its Tracking tab.</p></section>
      </AnalysisTabs>
      <details className="optionalReview" ref={review} open={!!original}>
        <summary>Refine analysis · {analysis.qualifications.filter(q => q.review === "unreviewed").length} unreviewed</summary>
        <QualificationReview key={revision} analysis={analysis} update={update} editing={editing} setEditing={setEditing} />
      </details>
      <div className="line panel dock">
        {error ? <span role="alert">{error}</span> : <small>{editing ? "Finish the qualification edit first." : changed ? "Reanalyze the edited description before saving." :
          analysis.qualifications.filter(q => q.review === "confirmed").length + " confirmed · You can review more later."}</small>}
        <a href="#preview">Back to analysis ↑</a>
        <button className="primary" disabled={changed || !!editing} onClick={() => save()}>{original ? "Save changes" : "Save posting"}</button>
      </div>
    </>}
  </>;
}
