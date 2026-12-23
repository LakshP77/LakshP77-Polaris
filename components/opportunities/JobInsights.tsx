import { useState } from "react";
import Link from "next/link";
import { ROUTES } from "@/lib/routes";
import { useCareerProfile } from "@/components/profile/useCareerProfile";
import { compareQualifications, previewQualifications, type Assessment, type Finding } from "@/services/opportunities/qualificationComparison";
import { leaves, requirementName } from "@/services/opportunities/postingReview";
import type { JobAnalysis } from "@/types/jobAnalysis";

const labels = { supported: "Supported", partial: "Partial", missing: "Missing", uncertain: "Uncertain" } as const;

function nextStep(item: Finding) {
  const value = item.requirement;
  const name = requirementName(value);
  if (item.status === "needsClarification") return "Check what “" + name + "” means in the source before revising your profile.";
  if ("items" in value) {
    const gaps = item.children.filter(c => c.status !== "supported").map(c => requirementName(c.requirement));
    return value.kind === "anyOf" ? "If you used one of these options, document a project using it."
      : "Check your records for evidence of " + gaps.join(", ") + ".";
  }
  if (item.status === "partial") return "Check the evidence below for the scope and dates of your work with " + name + ".";
  switch (value.kind) {
    case "education": return "Check your degree or coursework against “" + name + "”.";
    case "certification": return "If earned, record the issuer and date of " + name + ".";
    case "interpersonalSkill": return "If applicable, describe a situation where " + name + " changed a team outcome.";
    case "experience": return "Check whether your role descriptions and dates document “" + name + "”.";
    default: return "If you used " + name + ", identify the project and what you built or improved.";
  }
}

// Trace each supporting leaf to this entry only, including inside alternatives.
function linksFor(item: Assessment, key: string): string[] {
  if (item.children.length) return item.children.flatMap(child => linksFor(child, key));
  if (item.status !== "supported") return [];
  return item.evidence.filter(e => e.source.key === key && e.relation !== "limited")
    .map(e => e.relation === "related technology" ? e.quote + " → " + requirementName(item.requirement) : e.quote);
}

function Evidence({ item }: { item: Finding }) {
  return <details className="proof">
    <summary>{requirementName(item.requirement)} <small>{item.qualification.review === "confirmed" ? item.qualification.priority :
      item.qualification.classification === "inferred" ? "inferred" : "suggested"}</small></summary>
    {item.status !== "supported" && <p>{nextStep(item)} <Link href={ROUTES.profile}>Review profile</Link></p>}
    <small>{item.reason}</small>
    {item.evidence.map(({source, quote, relation}, i) => <blockquote key={i}>
      <strong>{source.label}</strong> · {relation}<br />{quote}
    </blockquote>)}
    {item.children.map((child, i) => <p key={i}>{requirementName(child.requirement)} · {child.reason}</p>)}
    <blockquote>{item.qualification.classification === "inferred" ? "Inferred from" : "Source"} · {item.qualification.evidence[0].quote}</blockquote>
  </details>;
}

function FindingsPanel({ expanded, children }: { expanded: boolean; children: React.ReactNode }) {
  if (expanded) return children;
  return <details className="panel"><summary>Strengths and gaps</summary>{children}</details>;
}

export function JobInsights({ analysis, edit }: { analysis: JobAnalysis; edit?: () => void }) {
  const profile = useCareerProfile();
  const confirmed = compareQualifications(analysis, profile);
  const [preview, setPreview] = useState(false);
  const pending = confirmed.suggestions.length;
  const hasConfirmed = confirmed.coverage.required.total + confirmed.coverage.preferred.total > 0;
  const preliminary = (!hasConfirmed || preview) && confirmed.suggestions.some(q => q.priority !== "unspecified");
  const { coverage, insights, findings } = preliminary ? previewQualifications(analysis, profile) : confirmed;
  const keywords = [...new Set([...(analysis.role.keywords ?? []).map(k => k.value),
    ...insights.resumeKeywords, ...findings.flatMap(f => leaves(f.requirement)).filter(v => v.kind === "technicalSkill").map(v => v.value)])];
  const { demonstrated, missing, partial, clarify, emphasize } = insights;
  const priorities = ["required", "preferred"] as const;
  const unavailable = priorities.find(key => !coverage[key].total);
  return <>
    <section className="panel">
      <div className="line"><h2>{preliminary ? "Preliminary coverage" : hasConfirmed ? "Confirmed coverage" : "Qualification coverage"}</h2>
        {!edit && <a href="#review">Review qualifications ↓</a>}
        {edit && <button className="action" onClick={edit}>{pending ? "Review qualifications (" + pending + ")" : "Edit qualifications"}</button>}
      </div>
      {preliminary && <p>Provisional estimate from unreviewed suggestions only. Inferred skills are possibilities, not requirements.</p>}
      {hasConfirmed && confirmed.suggestions.some(q => q.priority !== "unspecified") &&
        <button className="switchMode" onClick={() => setPreview(!preview)}>{preliminary ? "Show confirmed coverage" : "Preview remaining suggestions"}</button>}
      {!profile ? <p><Link href={ROUTES.profile}>Add a career profile</Link> to see your strengths and gaps.</p> :
        !coverage.required.total && !coverage.preferred.total ?
          <p>No comparable qualifications yet. Check Job Details or add a requirement from the posting.</p> :
        <>
          <div className="pair" aria-live="polite">
            {priorities.filter(priority => coverage[priority].total).map(priority => {
              const counts = coverage[priority];
              const keys = Object.keys(labels) as (keyof typeof labels)[];
              return <div key={priority} className="meter">
                <div className="line"><strong className="capitalize">{preliminary ? (priority === "required" ? "Potential requirements" : "Potential preferences") : priority}</strong>
                  {!!counts.total && <span><b>{counts.supported}</b> / {counts.total} supported</span>}</div>
                <>
                  <div className="strip" aria-hidden>{keys.map(key => counts[key] > 0 &&
                    <i key={key} className={key} style={{ flex: counts[key] }} />)}</div>
                  <div className="legend">{keys.map(key => <span key={key}><i className={key} />{counts[key]} {labels[key]}</span>)}</div>
                </>
              </div>;
            })}
          </div>
          {unavailable && <small>No {preliminary ? "suggested" : "confirmed"} {unavailable} qualifications.</small>}
          <details className="method"><summary>How coverage works</summary>
            <p>{preliminary ? "This estimate excludes confirmed and rejected items." : "Only confirmed qualifications count."} Each group counts once. Partial evidence stays separate. Eligibility and work conditions are excluded.</p>
          </details>
        </>}
    </section>
    {!profile && findings.length > 0 && <section className="panel"><h2>What the posting asks for</h2>
      <p>{findings.map(f => requirementName(f.requirement)).join(" · ")}</p></section>}
    {edit && profile && <section className="panel position">
      <h2>How to position yourself</h2>
      {!emphasize.length && <p>{profile ? "No matches point to a specific experience or project yet." : "Save a profile to identify experiences worth emphasizing."}</p>}
      {emphasize.slice(0, 3).map(({source, qualificationIds}) => {
        const entry = profile?.experiences.find(e => "experience:" + e.id === source.key) ??
          profile?.projects.find(e => "project:" + e.id === source.key);
        const links = findings.filter(f => qualificationIds.includes(f.qualification.id))
          .flatMap(f => linksFor(f, source.key));
        return <details key={source.key} className="highlight">
          <summary>{source.label}<small>Emphasize {Array.from(new Set(links)).join(", ")}</small></summary>
          <blockquote>{entry?.description || "This entry lists the skills above without a description."}</blockquote>
        </details>;
      })}
    </section>}
    {profile && findings.length > 0 && <FindingsPanel expanded={!!edit}>
      <div className="pair">
      {!!demonstrated.length && <section className="panel">
        <h2><span className="mint">✓</span> {preliminary ? "Potential strengths" : "Your strengths"}</h2>
        {demonstrated.map(item => <Evidence key={item.qualification.id} item={item} />)}
      </section>}
      {(missing.length + partial.length + clarify.length > 0) && <section className="panel">
        <h2><span className="gold">◇</span> {preliminary ? "Potential gaps" : "Your gaps"}</h2>
        {([["Missing evidence", missing], ["Partial evidence", partial], ["Needs clarification", clarify.filter(f => !partial.includes(f))]] as const)
          .map(([label, items]) => items.length > 0 && <div key={label}>
            <h3>{label}</h3>{items.map(item => <Evidence key={item.qualification.id} item={item} />)}
          </div>)}
      </section>}
      </div>
    </FindingsPanel>}
    {!!keywords.length && <section className="panel"><h2>Important keywords</h2><p>{keywords.join(" · ")}</p></section>}
  </>;
}

export function Intelligence({ analysis, keywords, edit }: { analysis: JobAnalysis; keywords?: string; edit: () => void }) {
  const profile = useCareerProfile();
  const { insights, conditions, findings, suggestions } = compareQualifications(analysis, profile);
  const estimated = previewQualifications(analysis, profile);
  const { role } = analysis;
  const terms = findings.flatMap(f => leaves(f.requirement));
  const resume = new Set(insights.resumeKeywords.map(k => k.toLowerCase()));
  const used = new Set(terms.map(t => t.value.toLowerCase()));
  const other = [
    ["Tools & technologies", role.toolsAndTechnologies?.map(t => t.value)],
    ["Role competencies", role.keywords?.map(t => t.value)],
    ["Industry terminology", role.industryTerminology?.map(t => t.value)],
    ["Keywords", [...(keywords?.split(", ") ?? []), ...insights.resumeKeywords]],
  ] as const;
  const categories = other.map(([label, values]) => {
    const unique = values?.filter(value => {
      const key = value.trim().toLowerCase();
      if (!key || used.has(key)) return false;
      used.add(key);
      return true;
    });
    return unique?.length ? <div key={label}><h3>{label}</h3>
      <p>{unique.map(value => <span key={value}>{value}{resume.has(value.toLowerCase()) && <span className="mint"> ✓</span>}</span>)
        .map((tag, i) => <span key={i}>{i > 0 && " · "}{tag}</span>)}</p></div> : null;
  });
  return <section className="panel">
    <div className="line"><h2>Qualifications</h2><button className="action" onClick={edit}>Review qualifications</button></div>
    {!findings.length && <p>{suggestions.length ? "Review the suggestions below to confirm qualifications." : "No confirmed requirements. Add any you find in the description."}</p>}
    {!!resume.size && <small className="mint">✓ Resume keyword from your profile</small>}
    <div className="pair">
      {(["required", "preferred", "unspecified"] as const).map(priority => {
        const items = findings.filter(f => f.qualification.priority === priority);
        return !!items.length && <div key={priority}><h3>{priority === "unspecified" ? "Other" : priority === "required" ? "Required" : "Preferred"}</h3>
          {items.map(f => {
            const parts = leaves(f.requirement);
            const kind = parts[0].kind;
            return <div key={f.qualification.id} className="detailLine">
              <span>{requirementName(f.requirement)}{parts.some(t => resume.has(t.value.toLowerCase())) && <span className="mint"> ✓</span>}</span>
              <small>{kind === "technicalSkill" ? "Technical" : kind === "interpersonalSkill" ? "Interpersonal" : kind}</small>
            </div>;
          })}
        </div>;
      })}
    </div>
    {!!conditions.length && <div><h3>Eligibility & working conditions</h3>{conditions.map(f => <p key={f.qualification.id}>{requirementName(f.requirement)}</p>)}</div>}
    {categories}
    {!!role.responsibilities?.length && <details className="proof"><summary>Responsibilities ({role.responsibilities.length})</summary>
      {role.responsibilities.map((r, i) => <p key={i}>{r.value}</p>)}</details>}
    {!!estimated.findings.length && <div><h3>Preliminary qualifications · unreviewed</h3>
      {(["required", "preferred"] as const).map(priority => {
        const group = estimated.findings.filter(f => f.qualification.priority === priority);
        return group.length > 0 && <p key={priority}><strong>{priority === "required" ? "Potential requirements" : "Potential preferences"}</strong><br />
          {group.map(f => requirementName(f.requirement)).join(" · ")}</p>;
      })}
    </div>}
    {!!estimated.conditions.length && <div><h3>Work conditions & eligibility · unreviewed</h3>
      {estimated.conditions.map(f => <p key={f.qualification.id}>{requirementName(f.requirement)}</p>)}</div>}
  </section>;
}
