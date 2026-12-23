import { useState } from "react";
import type { JobAnalysis } from "@/types/jobAnalysis";
import { Intelligence, JobInsights } from "./JobInsights";

const tabs = ["Overview", "Job Details", "Tracking"];

export function AnalysisTabs({ analysis, edit, item, children }: {
  analysis: JobAnalysis; edit: () => void;
  item: { description: string; originalDescription?: string; keywords?: string };
  children: React.ReactNode;
}) {
  const [active, setActive] = useState(0);
  return <>
    <div className="tabs" role="tablist" aria-label="Opportunity">
      {tabs.map((name, index) => <button key={name} id={"tab-" + index} role="tab"
        aria-controls={"panel-" + index} aria-selected={index === active} tabIndex={index === active ? 0 : -1}
        onClick={() => setActive(index)}
        onKeyDown={event => {
          const next = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length,
            Home: 0, End: tabs.length - 1 }[event.key];
          if (next === undefined) return;
          event.preventDefault();
          setActive(next);
          document.getElementById("tab-" + next)?.focus();
        }}>{name}</button>)}
    </div>
    <div role="tabpanel" id="panel-0" aria-labelledby="tab-0" tabIndex={0} hidden={active !== 0}>
      <JobInsights analysis={analysis} edit={edit} />
    </div>
    <div role="tabpanel" id="panel-1" aria-labelledby="tab-1" tabIndex={0} hidden={active !== 1}>
      <Intelligence analysis={analysis} keywords={item.keywords} edit={edit} />
      <details className="panel"><summary>Job description</summary>
        <p className="whitespace-pre-wrap">{item.description}</p>
        {item.originalDescription && item.originalDescription !== item.description &&
          <details><summary>Original description</summary><p className="whitespace-pre-wrap">{item.originalDescription}</p></details>}
      </details>
    </div>
    <div role="tabpanel" id="panel-2" aria-labelledby="tab-2" tabIndex={0} hidden={active !== 2}>
      {children}
    </div>
  </>;
}
