// Greenhouse returns entity-encoded HTML. Template content remains inert and
// is never inserted into the page. Only plain text reaches the editor.
export function jobText(content: string) {
  const template = document.createElement("template");
  template.innerHTML = content;
  if (!template.content.childElementCount && /&lt;[a-z]/i.test(content)) {
    template.innerHTML = template.content.textContent ?? "";
  }
  template.content.querySelectorAll("style,script,noscript,iframe,svg").forEach(node => node.remove());
  template.content.querySelectorAll("div,p,li,br,h1,h2,h3,h4,h5,h6,tr,ul,ol").forEach(node => {
    node.before("\n");
    node.after("\n");
  });
  return (template.content.textContent ?? "").replace(/\u00a0/g, " ").split("\n")
    .map(line => line.trim()).filter(Boolean).join("\n");
}

const terms = [
  "Python", "JavaScript", "TypeScript", "Java", "C++", "C#", "Rust", "Golang", "Ruby", "Swift", "Kotlin",
  "HTML", "CSS", "React", "Angular", "Vue", "Node.js", "Next.js", "Django", "Spring Boot", "REST", "GraphQL",
  "SQL", "PostgreSQL", "MySQL", "MongoDB", "Redis", "Snowflake", "Spark", "Databricks", "Tableau", "Power BI",
  "dbt", "Airflow", "Kafka", "ETL", "data modeling", "analytics", "Workday", "NetSuite", "MuleSoft",
  "Excel", "Salesforce", "Git", "GitHub", "Linux", "Docker", "Kubernetes", "Terraform", "CI/CD", "AWS",
  "Google Cloud", "GCP", "Azure", "Figma", "Jira", "Agile", "Scrum", "machine learning", "data analysis",
  "data pipelines", "product management", "project management", "user research", "communication", "leadership",
  "collaboration", "distributed systems", "problem solving", "deep learning", "AI", "LLMs", "UX", "UI",
];
const pattern = new RegExp("(?<![\\w+#])(" + terms.map(term => term.replace(/[+.]/g, "\\$&")).join("|") + ")(?![\\w+#])", "gi");

export function skillsIn(text: string) {
  const matches = new Set(text.match(pattern)?.map(skill => skill.toLowerCase()));
  return terms.filter(skill => matches.has(skill.toLowerCase()));
}

export function explicitDeadline(text: string, structured = "") {
  const match = /^(\d{4}-\d{2}-\d{2})(?:T|$)/.exec(structured) ??
    /\b(?:application deadline|deadline|apply by|applications close|closing date)\s*:?\s*(\d{4}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2},? \d{4})\b/i.exec(text);
  if (!match) return "";
  const date = match[1];
  const time = Date.parse(/^\d/.test(date) ? date : date + " UTC");
  if (!Number.isFinite(time)) return "";
  const iso = new Date(time).toISOString().slice(0, 10);
  if (/^\d/.test(date)) return iso === date ? iso : "";
  return Number(date.split(" ")[1].replace(",", "")) === new Date(time).getUTCDate() ? iso : "";
}

export function extractQualifications(text: string) {
  const groups = { required: [] as string[], preferred: [] as string[], general: [] as string[] };
  let section: keyof typeof groups = "general";
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const heading = /^(?:#{1,5}\s*)?(required(?: skills| qualifications| experience)?|(?:job |skill )?requirements|minimum(?: qualifications| requirements| skills)|basic qualifications|must[- ]haves?|preferred(?: skills| qualifications| experience)?|nice[- ]to[- ]haves?|bonus(?: points)?|qualifications|(?:key )?responsibilities|what you.ll do|benefits|compensation|about .{1,50}?|how to apply|keywords|we.d love to hear from you if you have|while it.s not required, it.s an added plus if you also have)(?:\s*:\s*|$)/i.exec(line);
    if (heading) {
      section = /preferred|nice|bonus|added plus/i.test(heading[1]) ? "preferred"
        : /required|requirements|minimum|basic|must|love to hear/i.test(heading[1]) ? "required" : "general";
    }
    const content = line.slice(heading?.[0].length ?? 0);
    if (!content) continue;
    if (!heading && (line.endsWith(":") || /^(?:apply by|application deadline|deadline|closing date|salary|equal opportunity|we are an equal)/i.test(line))) section = "general";
    const group = /\b(preferred|nice to have|a plus|not required|optional|bonus points)\b/i.test(content) ? "preferred"
      : /\b(must have|must be|required|we require)\b/i.test(content) ? "required" : section;
    groups[group].push(line);
  }
  const required = groups.required.join("\n");
  const preferred = groups.preferred.join("\n");
  const classified = new Set(skillsIn(required + "\n" + preferred));
  const keywords = skillsIn(groups.general.join("\n")).filter(term => !classified.has(term));
  return { required, preferred, keywords: keywords.join(", ") };
}
