import type { CareerProfile } from "@/types/profile";

export const mockCareerProfile: CareerProfile = {
  name: "Morgan Vale",
  education: "Juniper Valley College — Applied Computing",
  graduationYear: 2029,

  targetRoles: [
    "Product Management Intern",
    "Software Engineering Intern",
    "HCI Research Assistant",
  ],

  interests: [
    "Accessibility",
    "Human-centered technology",
    "Ethical AI",
    "Information systems",
  ],

  skills: [
    "Java",
    "Python",
    "TypeScript",
    "React",
    "Next.js",
    "Leadership",
    "Product thinking",
  ],

  experiences: [
    {
      id: 1,
      title: "Catalog Assistant",
      organization: "Lantern Catalog Studio",
      description:
        "Helped visitors find recordings and maintained the lending desk catalog.",
      skills: ["Customer service", "Communication", "Operations"],
    },
    {
      id: 2,
      title: "Supply Steward",
      organization: "Letter Arts Guild",
      description:
        "Tracked paper and ink purchases and coordinated supply swaps for student printmakers.",
      skills: ["Budgeting", "Leadership", "Event planning"],
    },
  ],

  projects: [
    {
      id: 1,
      name: "Stacklight",
      description:
        "A lending desk application for reserving equipment and tracking returns.",
      skills: ["Next.js", "TypeScript", "Product design"],
    },
    {
      id: 2,
      name: "Listening Room Trends",
      description:
        "A prototype dashboard for exploring weekly recording requests by genre.",
      skills: ["Data visualization", "Python", "Accessibility"],
    },
  ],
};
