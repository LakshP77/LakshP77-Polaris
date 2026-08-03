import type { Opportunity } from "@/types/opportunity";

export const mockOpportunities: Opportunity[] = [
  {
    title: "Product Management Intern",
    company: "Microsoft",
    type: "Internship",
    location: "Redmond, WA",
    link: "https://careers.microsoft.com/",
    requiredSkills: ["TypeScript", "React"],
    preferredSkills: ["Leadership", "Product design"],
    targetRoles: ["Product Management Intern"],
    interests: ["Human-centered technology", "Ethical AI"],
  },
  {
    title: "Software Engineer Intern",
    company: "Amazon",
    type: "Internship",
    location: "Seattle, WA",
    link: "https://www.amazon.jobs/",
    requiredSkills: ["Java", "TypeScript", "AWS"],
    preferredSkills: ["Python", "React"],
    targetRoles: ["Software Engineering Intern"],
    interests: ["Information systems"],
  },
  {
    title: "HCI Research Assistant",
    company: "University Lab",
    type: "Research",
    location: "Seattle, WA",
    link: "https://ischool.uw.edu/research",
    requiredSkills: ["Python", "Accessibility"],
    preferredSkills: ["Data visualization", "User research"],
    targetRoles: ["HCI Research Assistant"],
    interests: ["Accessibility", "Information systems"],
  },
];
