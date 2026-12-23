import { useState } from "react";
import { alternatives, bulkEligible, reviewSelected, leaves, requirementName } from "@/services/opportunities/postingReview";
import { qualificationKinds, type JobAnalysis, type JobQualification, type Requirement } from "@/types/jobAnalysis";

const kinds = {
  technicalSkill: "Technical skill", interpersonalSkill: "Interpersonal", education: "Education",
  experience: "Experience", certification: "Certification", eligibility: "Eligibility",
  workCondition: "Work condition", other: "Other",
};

function category(q: JobQualification) {
  if (q.priority === "unspecified") return "Eligibility and work conditions";
  if (q.value.kind === "other") return "Needs clarification";
  if (q.priority === "preferred") return "Preferred qualifications";
  if (["education", "experience", "certification"].includes(q.value.kind)) return "Education and experience";
  if (q.value.kind === "interpersonalSkill") return "Professional competencies";
  return "Technical skills";
}

function EditRequirement({ item, save, cancel }: {
  item?: JobQualification; save: (value: Requirement, priority: JobQualification["priority"]) => void; cancel: () => void;
}) {
  const parts = item ? leaves(item.value) : [];
  const [kind, setKind] = useState(parts[0]?.kind ?? "technicalSkill");
  const [priority, setPriority] = useState(item?.priority ?? "required");
  const [text, setText] = useState(parts.map(p => p.value).join(" | "));
  const condition = kind === "eligibility" || kind === "workCondition";
  return <div className="edit">
    <label>Qualification · separate alternatives with |
      <input value={text} onChange={e => setText(e.target.value)} placeholder="Python | R" /></label>
    <div className="pair">
      <label>Category<select value={kind} onChange={e => setKind(e.target.value as typeof kind)}>
        {qualificationKinds.map(k => <option value={k} key={k}>{kinds[k]}</option>)}</select></label>
      {!condition && <label>Priority<select value={priority === "unspecified" ? "required" : priority} onChange={e => setPriority(e.target.value as typeof priority)}>
        <option value="required">Required</option><option value="preferred">Preferred</option></select></label>}
    </div>
    <div className="actions">
      <button className="primary" disabled={!text.split("|").every(s => s.trim())}
        onClick={() => save(alternatives(text.split("|"), kind), condition ? "unspecified" : priority === "unspecified" ? "required" : priority)}>Save & confirm</button>
      <button onClick={cancel}>Cancel edit</button>
    </div>
  </div>;
}

export function QualificationReview({ analysis, update, editing, setEditing }: { editing?: string; setEditing: (v?: string) => void; analysis: JobAnalysis; update: (next: JobAnalysis) => void }) {
  const rows = analysis.qualifications;
  const [error, setError] = useState("");
  const [selected, select] = useState(new Set<string>());
  const [lastRejected, remember] = useState<JobQualification[]>([]);
  const pending = rows.filter(q => q.review === "unreviewed");
  const eligible = pending.filter(bulkEligible);
  const categories = ["Education and experience", "Technical skills", "Professional competencies", "Preferred qualifications", "Eligibility and work conditions", "Needs clarification"];
  const chosen = eligible.filter(q => selected.has(q.id));
  const undoable = lastRejected.filter(old => rows.some(q => q.id === old.id && q.review === "rejected"));

  function apply(decision: "confirmed" | "rejected") {
    const qualifications = reviewSelected(rows, selected, decision);
    if (decision === "rejected") remember(chosen);
    setError(chosen.some(q => qualifications.includes(q)) ? "Duplicate qualifications remain for individual review." : "");
    update({ ...analysis, qualifications });
    select(new Set());
  }

  function undo() {
    const previous = new Map(undoable.map(item => [item.id, item]));
    update({ ...analysis, qualifications: rows.map(q => previous.get(q.id) ?? q) });
    remember([]);
  }

  function change(item: JobQualification, sourceText = analysis.sourceText) {
    if (item.review === "confirmed" && rows.some(q => q.id !== item.id && q.review === "confirmed" &&
        requirementName(q.value).toLowerCase() === requirementName(item.value).toLowerCase())) {
      setError("Already confirmed. Edit the existing qualification instead.");
      return;
    }
    setError("");
    if (item.review === "rejected") remember(rows.filter(q => q.id === item.id && q.review === "unreviewed"));
    if (item.review === "unreviewed") remember(lastRejected.filter(q => q.id !== item.id));
    select(new Set([...selected].filter(id => id !== item.id)));
    update({ ...analysis, sourceText, qualifications: rows.some(q => q.id === item.id)
      ? rows.map(q => q.id === item.id ? item : q) : [item, ...rows] });
    if (editing === item.id || !rows.some(q => q.id === item.id)) setEditing(undefined);
  }

  function editor(item?: JobQualification) {
    return <EditRequirement item={item} cancel={() => setEditing(undefined)} save={(value, priority) => {
      let sourceText = analysis.sourceText;
      const quote = requirementName(value);
      if (!item) sourceText += "\n" + quote;
      const evidence: JobQualification["evidence"] = item ? [{...item.evidence[0],
        section: item.evidence[0].section ?? "Edited " + requirementName(item.value).toLowerCase()}, ...item.evidence.slice(1)]
        : [{ start: sourceText.lastIndexOf(quote), quote, section: "Manual entry" }];
      change({ id: item?.id ?? crypto.randomUUID(), value, priority, evidence,
        classification: "explicit", review: "confirmed", confirmedBy: "user" }, sourceText);
    }} />;
  }

  function row(q: JobQualification) {
    const confirmed = q.review === "confirmed";
    const rejected = q.review === "rejected";
    const { id, value, priority, evidence, classification } = q;
    const name = requirementName(value);
    const compact = name.length > 74 ? name.slice(0, 70) + "…" : name;
    return <div key={id} className="reviewRow" role="group" aria-label={name}>
      {editing === id ? editor(q) : <>
        <div className="line">
          {bulkEligible(q) && <input type="checkbox" aria-label={"Select " + name} checked={selected.has(id)}
            onChange={event => {
              const next = new Set(selected);
              if (event.target.checked) next.add(id);
              else next.delete(id);
              select(next);
            }} />}
          <div className="term"><strong>{compact}</strong>
            <small>{priority !== "unspecified" && (priority === "required" ? (confirmed ? "Required · " : "") : "Preferred · ")}
              {classification === "inferred" ? "Inferred" : "Explicit"}{value.kind === "anyOf" && " · Any one"}
              {confirmed && <span className="mint"> · ✓ Confirmed</span>}</small>
            <details><summary>Source</summary>
              {name.length > 74 && <p>{name}</p>}
              {evidence.map((e, i) => <blockquote key={i}>{e.section === "Manual entry" && "Manual entry · "}{e.quote}</blockquote>)}
            </details>
          </div>
          <div className="actions">
            {!confirmed && !rejected && <button className="action" onClick={() => change({ ...q, classification: "explicit", review: "confirmed", confirmedBy: "user" })}>Confirm</button>}
            {!rejected && <button disabled={!!editing} onClick={() => setEditing(id)}>Edit</button>}
            <button onClick={() => change({ id, value, evidence, priority, classification, review: rejected ? "unreviewed" : "rejected" })}>
              {rejected ? "Restore" : "Reject"}</button>
          </div>
        </div>
      </>}
    </div>;
  }
  const rejected = rows.filter(q => q.review === "rejected");
  return <section id="review" className="panel">
    <div className="line"><h2>Review qualifications</h2><button className="action" disabled={!!editing} onClick={() => setEditing("new")}>+ Add qualification</button></div>
    <p role="status">{pending.length ? pending.length + " remaining" : rows.length ? "Review complete" : "No clear requirements found. Add any the posting mentions."}
      {eligible.length > 0 && " · " + chosen.length + " selected"}</p>
    {!!pending.length && <small>Only literal skills can be selected together. Check the source before confirming interpretations.</small>}
    {error && <p role="alert">{error}</p>}
    {editing === "new" && editor()}
    {undoable.length > 0 && <div className="line notice" role="status">
      {undoable.length} rejected <button onClick={undo}>Undo</button>
    </div>}
    {eligible.length > 0 && <>
      <div className="line toolbar">
        <label><input type="checkbox" checked={chosen.length === eligible.length}
          ref={box => { if (box) box.indeterminate = chosen.length > 0 && chosen.length < eligible.length; }}
          onChange={event => select(new Set(event.target.checked ? eligible.map(q => q.id) : []))} />
          Select all explicit ({eligible.length})</label>
        <div className="actions">
          <button className="action" disabled={!chosen.length || !!editing} onClick={() => apply("confirmed")}>Confirm selected</button>
          <button disabled={!chosen.length || !!editing} onClick={() => apply("rejected")}>Reject selected</button>
        </div>
      </div>

    </>}
    {categories.map(label => {
      const items = pending.filter(q => category(q) === label);
      return items.length > 0 && <div key={label}><h3>{label} · {items.length}</h3>{items.map(row)}</div>;
    })}
    {rows.some(q => q.review === "confirmed") && <details className="proof">
      <summary>Confirmed ({rows.filter(q => q.review === "confirmed").length})</summary>
      {rows.filter(q => q.review === "confirmed").map(row)}
    </details>}
    {!!rejected.length && <details className="proof"><summary>Rejected ({rejected.length})</summary>{rejected.map(row)}</details>}
  </section>;
}
