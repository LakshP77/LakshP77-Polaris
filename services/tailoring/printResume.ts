import type { TailoredResume } from "@/types/tailoring";

const styles = `
  @page { size: letter; margin: 0.6in 0.68in; }
  body { margin: 0; color: #192433; font: 11pt/1.32 Arial, sans-serif; overflow-wrap: anywhere; }
  h1, h2, h3 { break-after: avoid; margin: 0; line-height: 1.2; }
  h1 { font-size: 21pt; }
  h2 { font-size: 11pt; color: #184867; margin-top: 11pt; padding-bottom: 2pt;
       border-bottom: 1px solid #758794; text-transform: uppercase; letter-spacing: 1pt; }
  h3 { font-size: 11pt; margin-top: 7pt; }
  p { margin: 3pt 0 0; white-space: pre-line; orphans: 2; widows: 2; }
  @media screen {
    body { max-width: 7.14in; padding: 2rem; margin: auto; }
    button { margin-bottom: 2rem; padding: 0.6rem 1rem; }
  }
  @media print { button { display: none; } }
`;

// Keep the print document independent of the Studio UI and its private metadata.
export function printResume(resume: TailoredResume) {
  const preview = window.open("", "_blank");
  if (!preview) return false;
  const doc = preview.document;
  doc.title = resume.name + " - Resume";
  const style = doc.createElement("style");
  style.textContent = styles;
  doc.head.append(style);

  function add(tag: string, text?: string) {
    if (!text?.trim()) return;
    const element = doc.createElement(tag);
    element.textContent = text.trim();
    doc.body.append(element);
  }

  const retry = doc.createElement("button");
  retry.textContent = "Print / Save as PDF";
  retry.onclick = () => preview.print();
  doc.body.append(retry);
  add("h1", resume.name);
  add("p", resume.summary);
  if (resume.education) {
    add("h2", "Education");
    add("p", [resume.education, resume.graduationYear].filter(Boolean).join(" · "));
  }
  if (resume.skills.length) {
    add("h2", "Skills");
    add("p", resume.skills.join(" · "));
  }
  if (resume.experiences.length) add("h2", "Experience");
  for (const entry of resume.experiences) {
    add("h3", [entry.title, entry.organization, entry.location, entry.dates].filter(Boolean).join(" — "));
    add("p", entry.description);
  }
  if (resume.projects.length) add("h2", "Projects");
  for (const entry of resume.projects) {
    add("h3", [entry.name, entry.dates].filter(Boolean).join(" — "));
    add("p", entry.description);
  }
  preview.focus();
  preview.print();
  return true;
}
