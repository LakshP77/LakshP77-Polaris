import { ResumeSourceSections } from "@/components/profile/ResumeSourceSections";
import { profileFieldsChanged } from "@/services/profile/profileService";
import { useRef, useState } from "react";
import { ProfileEditor } from "@/components/profile/ProfileEditor";
import { manualReviewWarnings } from "@/services/profile/manualResumeReview";
import type { CareerProfile } from "@/types/profile";
import type { ResumeDraft } from "@/services/profile/careerProfileBuilder";

type Props = {
  existing?: CareerProfile; draft: CareerProfile; errors: Record<string, string>; onChange: (draft: CareerProfile) => void;
  onApply: () => void; onCancel: () => void; onExperiment: () => void; onUseSuggestion: () => void;
  experimenting: boolean; suggestion?: ResumeDraft;
};
export function ResumeImportReview({ existing, draft, errors, onChange, onApply, onCancel, onExperiment, onUseSuggestion, experimenting, suggestion }: Props) {
  const [selectedSource, setSelectedSource] = useState("");
  const sourceInput = useRef<HTMLTextAreaElement>(null);
  function captureSelection() {
    const input = sourceInput.current;
    if (input) setSelectedSource(input.value.slice(input.selectionStart, input.selectionEnd));
  }
  const rawText = draft.resumeImport?.rawText ?? "";
  const changed = profileFieldsChanged(existing, draft);
  const warnings = manualReviewWarnings(draft);
  return <section className="mt-8 rounded-2xl border border-white/20 p-6" aria-label="Resume import review">
    <h2 className="text-2xl font-semibold">Review resume import</h2>
    <p className="mt-3">Existing saved entries: {existing?.experiences.length ?? 0} experience/leadership and {existing?.projects.length ?? 0} projects. These were saved before this upload, not extracted from this PDF.</p>
    <p role="status" className="mt-2 text-amber-200">{changed ? "Structured profile changes are pending. Entry labels identify new, changed, and unchanged entries below. Deletions also apply." : "No structured profile fields changed. Apply will only attach source text; resume entries still need to be added."}</p>
    <p className="mt-2">Edit the draft alongside the original text. Your saved profile stays unchanged until you apply these changes. Existing interests and target roles are preserved.</p>
    <p className="mt-2 text-sm text-gray-400">Review is held in this page until applied; navigating away or reloading discards unapplied changes.</p>
    <ul role="alert" className="mt-4 space-y-1 text-amber-200">{warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
    <div className="mt-6 grid items-start gap-6 xl:grid-cols-2">
      <aside className="max-h-[85vh] overflow-auto xl:sticky xl:top-4" aria-label="Resume source">
        <h3 className="text-xl font-semibold">Extracted resume text</h3>
        <p className="my-2 text-sm text-gray-300">Highlight source text, click Use highlighted source, then use a source button in the editor. Bullets and wording are copied as selected. You can also copy and paste normally.</p>
        <textarea ref={sourceInput} readOnly aria-label="Extracted resume text" value={rawText} rows={20} onSelect={captureSelection} onMouseUp={captureSelection} onKeyUp={captureSelection} className="w-full rounded-xl border border-white/20 bg-black/30 p-4 font-mono text-sm" />
        <button type="button" onClick={captureSelection} className="mt-2 rounded-lg border border-white/20 px-3 py-2 text-sm">Use highlighted source</button>
        <div className="mt-3 rounded-xl border border-white/10 p-3" aria-label="Selected source text">
          <p className="text-sm font-semibold">Selected source text</p><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap text-sm">{selectedSource || "Select text above or select a source section below."}</pre>
        </div>
        <ResumeSourceSections draft={draft} onChange={onChange} onSelect={setSelectedSource} />
      </aside>
      <div><h3 className="text-xl font-semibold">Editable profile draft</h3><ProfileEditor existing={existing ?? { name: "", education: "", graduationYear: 0, interests: [], targetRoles: [], skills: [], experiences: [], projects: [] }} draft={draft} errors={errors} onChange={onChange} selectedSource={selectedSource} showPreferences={false} /></div>
    </div>
    <details className="mt-6 rounded-xl border border-white/10 p-4">
      <summary>Experimental local Ollama extraction (optional)</summary>
      <p className="mt-2 text-sm text-gray-300">Not required for import. This local experiment may omit or misclassify entries. Running it does not replace your manual draft or saved profile.</p>
      <button type="button" disabled={experimenting} onClick={onExperiment} className="mt-3 rounded-xl border border-white/20 px-4 py-2 disabled:opacity-40">Run experimental local Ollama extraction</button>
      {experimenting && <p role="status">Local experiment running. You can continue editing, apply your manual draft, or cancel.</p>}
      {suggestion && <div className="mt-4">
        <p>Suggestion: {suggestion.profile.experiences.length} experience/leadership entries and {suggestion.profile.projects.length} projects. Your manual draft is unchanged.</p>
        <ul className="mt-2 text-sm text-amber-200">{suggestion.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
        <button type="button" onClick={onUseSuggestion} className="mt-3 rounded-xl border border-white/20 px-4 py-2">Replace unsaved draft with experimental suggestion</button>
      </div>}
    </details>
    {Boolean(draft.resumeImport?.warnings?.length) && <details className="mt-4"><summary>Earlier extraction diagnostics (may be resolved by manual edits)</summary><ul>{draft.resumeImport?.warnings?.map(warning => <li key={warning}>{warning}</li>)}</ul></details>}
    <p className="mt-5 text-sm text-gray-300">Applying replaces the saved career profile with this draft, including deletions. Review any missing or unprocessed sections first.</p>
    <button type="button" onClick={onCancel} className="mr-4 mt-4 rounded-xl border px-5 py-3">Cancel import</button>
    <button type="button" onClick={onApply} className="mt-4 rounded-xl bg-white px-5 py-3 text-black">{changed ? "Apply reviewed profile changes" : "Attach source text only"}</button>
  </section>;
}
