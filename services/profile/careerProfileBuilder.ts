import type { CareerProfile, Experience, Project } from "@/types/profile";

const DEFAULT_TARGET_ROLES = [
  "Product Management Intern",
  "Software Engineering Intern",
  "HCI Research Assistant",
];

const DEFAULT_INTERESTS = [
  "Accessibility",
  "Human-centered technology",
  "Ethical AI",
  "Information systems",
];

const RECOGNIZED_SKILLS = [
  "Java",
  "Python",
  "TypeScript",
  "React",
  "Next.js",
];

function includes(rawText: string, value: string): boolean {
  return rawText.toLocaleLowerCase().includes(value.toLocaleLowerCase());
}

function buildExperiences(rawText: string): Experience[] {
  if (!includes(rawText, "Orangetheory Fitness")) {
    return [];
  }

  return [
    {
      id: 1,
      title: "Sales Associate",
      organization: "Orangetheory Fitness",
      description:
        "Supported customers, handled front-desk operations, and communicated with members in a fast-paced environment.",
      skills: ["Customer service", "Communication", "Operations"],
    },
  ];
}

function buildProjects(rawText: string): Project[] {
  const projects: Project[] = [];

  if (includes(rawText, "Polaris")) {
    projects.push({
      id: projects.length + 1,
      name: "Polaris",
      description:
        "A career operating system that helps users discover and manage professional opportunities.",
      skills: ["Next.js", "TypeScript", "Product design"],
    });
  }

  if (includes(rawText, "Wildfire Risk Visualization")) {
    projects.push({
      id: projects.length + 1,
      name: "Wildfire Risk Visualization",
      description:
        "A planned visualization system for communicating wildfire risk using public environmental data.",
      skills: ["Data visualization", "Python", "Accessibility"],
    });
  }

  return projects;
}

/** Builds a career profile using deterministic text matching only. */
export function buildCareerProfile(rawText: string): CareerProfile {
  const hasUniversity = includes(rawText, "University of Washington");
  const hasInformatics = includes(rawText, "Informatics");

  return {
    name: includes(rawText, "Laksh Patel") ? "Laksh Patel" : "Resume Candidate",
    education: hasUniversity
      ? `University of Washington${hasInformatics ? " — Informatics" : ""}`
      : "Education not found",
    graduationYear: 2028,
    targetRoles: [...DEFAULT_TARGET_ROLES],
    interests: [...DEFAULT_INTERESTS],
    skills: RECOGNIZED_SKILLS.filter((skill) => includes(rawText, skill)),
    experiences: buildExperiences(rawText),
    projects: buildProjects(rawText),
  };
}
