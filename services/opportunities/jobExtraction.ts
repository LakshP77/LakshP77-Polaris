// Greenhouse returns entity-encoded HTML. Template content remains inert and
// is never inserted into the page. Only plain text reaches the editor.
export function jobText(content: string) {
  const template = document.createElement("template");
  template.innerHTML = content;
  if (!template.content.childElementCount && /&lt;[a-z]/i.test(content)) {
    template.innerHTML = template.content.textContent ?? "";
  }
  template.content.querySelectorAll("style,script,noscript,iframe,svg").forEach(node => node.remove());
  // Keep structural boundaries when the editor round-trips this as plain text.
  template.content.querySelectorAll("h1,h2,h3,h4,h5,h6").forEach(node => node.prepend("## "));
  template.content.querySelectorAll("li").forEach(node => {
    const first = node.querySelector(":scope > p:first-child") ?? node;
    if (!/^\s*[-•*]/.test(first.textContent ?? "")) first.prepend("• ");
  });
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
  "SQL", "NoSQL", "PostgreSQL", "MySQL", "MongoDB", "Redis", "Snowflake", "Spark", "Databricks", "Tableau", "Power BI",
  "dbt", "Airflow", "Kafka", "ETL", "data modeling", "analytics", "Workday", "NetSuite", "MuleSoft",
  "Excel", "Salesforce", "Git", "GitHub", "Linux", "Docker", "Kubernetes", "Terraform", "CI/CD", "AWS",
  "Google Cloud", "GCP", "Azure", "Figma", "Jira", "Agile", "Scrum", "machine learning", "data analysis",
  "data pipelines", "product management", "project management", "user research", "communication", "leadership",
  "collaboration", "distributed systems", "problem solving", "deep learning", "AI", "LLMs", "UX", "UI",
];
const pattern = new RegExp("(?<![\\w+#])(" + terms.map(term => term.replace(/[+.]/g, "\\$&")).join("|") + ")(?![\\w+#])", "gi");

export function skillsIn(text: string) {
  // A descriptive phrase ending in "a spark" is not the data framework.
  const matches = new Set(text.replace(/\ba spark[.!]?\s*$/gim, "").match(pattern)?.map(skill => skill.toLowerCase()));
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

type Section = "required" | "preferred" | "general" | "eligibility" | "ignore";

const headings: [Section, RegExp][] = [
  ["preferred", /^(?:preferred(?: skills| qualifications| experience| requirements)?|nice[- ]to[- ]haves?|bonus(?: points)?|while it.s not required, it.s an added plus if you also have)$/i],
  ["required", /^(?:(?:required|minimum|basic|essential|mandatory)(?: skills| qualifications| experience| requirements)?|(?:job |skill )?requirements|qualifications|must[- ]haves?)$/i],
  ["required", /^(?:what you(?:['’]ll| will) (?:need|bring|leverage)(?: (?:in|for|to) .+)?|what we.re looking for|we.d love to hear from you if you have)$/i],
  ["eligibility", /^(?:eligibility(?: requirements)?|work (?:authorization|schedule)|visa sponsorship|physical requirements)$/i],
  ["ignore", /^(?:benefits|perks|compensation|salary|pay range|about us|about the company|how we work|how to apply|our (?:culture|values|mission|benefits)|what we offer|privacy|(?:our )?(?:hiring|interview|application) process|apply for this job)\b/i],
  ["general", /^(?:(?:key |job |your )?responsibilities|what you(?:['’]ll| will) (?:do|contribute).*|duties|job description|keywords|the role|about the role|overview|tech stack|what to expect.*)$/i],
];

const disclosure = /\b(?:e[-‐‑– ]?verify|form i-?9|eeo(?:c)?|equal (?:employment )?opportunity|affirmative action|non[- ]?discrimination|protected (?:class|status)|applicant privacy|accommodation requests?|we do not discriminate)\b/i;
const eligibility = /\b(?:authori[sz](?:ed|ation) to work|work authori[sz]ation|eligible to work|right to work|sponsorship|citizenship|permanent resident|security clearance|hours per week|must be (?:at least \d+|legally|based|located|available|enrolled|a (?:U\.?S\.? )?citizen)|ability to perform essential functions)\b/i;

export function extractQualifications(text: string) {
  const groups = { required: [] as string[], preferred: [] as string[], general: [] as string[], eligibility: [] as string[] };
  let section: Section = "general";
  for (const raw of text.split(/\r\n?|\n|\u2028|\u2029/)) {
    const line = raw.trim();
    if (!line) continue;
    const label = line.replace(/\*\*/g, "").replace(/^#{1,6}\s+|^(?:[•*-]|\d+[.)])\s*/, "");
    const colon = label.indexOf(":");
    const title = (colon < 0 ? label : label.slice(0, colon)).trim();
    const heading = headings.find(([, test]) => test.test(title));
    if (disclosure.test(line)) {
      section = "ignore";
      continue;
    }
    if (heading) {
      section = heading[0];
      if (colon < 0 || !label.slice(colon + 1).trim()) continue;
    } else if (/^#{1,6}\s/.test(line) || line.endsWith(":") || /^\*\*.+\*\*$/.test(line) ||
        /^(?:apply by|application deadline|deadline|closing date|salary)\b/i.test(line)) {
      if (section !== "ignore") section = "general";
      continue;
    }

    // An employer's legal duties never become candidate requirements.
    if (section === "ignore") continue;
    const content = heading ? label.slice(colon + 1) : label;
    if (section === "eligibility" || eligibility.test(content)) {
      groups.eligibility.push(line);
      continue;
    }
    const group = /\b(preferred|nice to have|a plus|not required|optional|bonus points)\b/i.test(content) ? "preferred"
      : /\b(must have|must be|required|we require)\b/i.test(content) ? "required" : section;
    groups[group].push(line);
  }
  const required = groups.required.join("\n");
  const preferred = groups.preferred.join("\n");
  const classified = new Set(skillsIn(required + "\n" + preferred));
  const keywords = skillsIn(groups.general.join("\n")).filter(term => !classified.has(term));
  return { required, preferred, eligibility: groups.eligibility.join("\n"), keywords: keywords.join(", ") };
}
