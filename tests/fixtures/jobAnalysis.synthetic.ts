import type { JobAnalysis, JobClaim, JobEvidence, Requirement } from "@/types/jobAnalysis";

function claims(source: string) {
  return function claim<T = string>(value: T, quote: string, section?: string): JobClaim<T> {
    const span: JobEvidence = { quote, start: source.indexOf(quote) };
    if (section) span.section = section;
    return { value, evidence: [span], classification: "explicit", review: "unreviewed" };
  };
}

const board = [
  "North Pier Data | Data intern | Seattle | Hybrid",
  "$24–28 per hour • Apply by May 1, 2027",
  "About us: We operate a freight marketplace.",
  "Responsibilities: Monitor shipment delays with Tableau.",
  "Minimum qualifications:",
  "• SQL or NoSQL",
  "• Clear communication",
  "Preferred: Coursework in statistics or one year of analytics experience.",
].join("\n");
const tech = claims(board);

export const internship: JobAnalysis = {
  schemaVersion: 1, postingId: "synthetic-data", sourceText: board,
  opportunity: {
    company: tech("North Pier Data", "North Pier Data"),
    role: tech("Data intern", "Data intern"),
    location: tech("Seattle", "Seattle"),
    employmentType: tech("Internship", "Data intern"),
    workArrangement: tech("Hybrid", "Hybrid"),
    compensation: tech("$24–28 per hour", "$24–28 per hour"),
    applicationDeadline: tech("May 1, 2027", "Apply by May 1, 2027"),
  },
  qualifications: [
    { id: "database", priority: "required", ...tech<Requirement>({
      kind: "anyOf", items: [
        { kind: "technicalSkill", value: "SQL" },
        { kind: "technicalSkill", value: "NoSQL" },
      ],
    }, "SQL or NoSQL", "Minimum qualifications") },
    { id: "communication", priority: "required",
      ...tech({ kind: "interpersonalSkill" as const, value: "Clear communication" }, "Clear communication") },
    { id: "background", priority: "preferred", ...tech<Requirement>({
      kind: "anyOf", items: [
        { kind: "education", value: "Coursework in statistics" },
        { kind: "experience", value: "One year of analytics experience" },
      ],
    }, "Coursework in statistics or one year of analytics experience.", "Preferred") },
  ],
  role: {
    responsibilities: [tech("Monitor shipment delays", "Monitor shipment delays with Tableau.")],
    toolsAndTechnologies: [tech("Tableau", "Tableau", "Responsibilities")],
    industryTerminology: [tech("Freight marketplace", "freight marketplace")],
    keywords: [tech("Shipment delays", "shipment delays")],
  },
  employer: {
    information: [tech("Operates a freight marketplace", "We operate a freight marketplace.")],
    priorities: [{
      ...tech("On-time delivery", "Monitor shipment delays with Tableau."),
      classification: "inferred", review: "unreviewed",
    }],
  },
};

const notice = "Clinic assistant. Required: CPR and either a nursing diploma or two years in patient care.\r\nWork authorization mandatory. Weekend shifts.";
const clinic = claims(notice);

export const healthcare: JobAnalysis = {
  schemaVersion: 1, sourceText: notice,
  opportunity: { role: clinic("Clinic assistant", "Clinic assistant") },
  qualifications: [
    { id: "training", priority: "required", ...clinic<Requirement>({
      kind: "allOf", items: [
        { kind: "certification", value: "CPR" },
        { kind: "anyOf", items: [
          { kind: "education", value: "Nursing diploma" },
          { kind: "experience", value: "Two years in patient care" },
        ] },
      ],
    }, "CPR and either a nursing diploma or two years in patient care.") },
    { id: "authorization", priority: "required",
      ...clinic({ kind: "eligibility" as const, value: "Work authorization" }, "Work authorization mandatory.") },
    { id: "schedule", priority: "unspecified",
      ...clinic({ kind: "workCondition" as const, value: "Weekend shifts" }, "Weekend shifts.") },
  ],
  role: {}, employer: {},
};
