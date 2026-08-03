const MOCK_RESUME_TEXT = `
Laksh Patel
University of Washington
Informatics
Java
Python
TypeScript
React
Next.js
Orangetheory Fitness
Polaris
Wildfire Risk Visualization
`;

/**
 * Extracts text from an uploaded resume.
 *
 * PDF parsing will replace this deterministic implementation in Sprint 2B.
 */
export async function parseResume(file: File): Promise<string> {
  void file;

  return MOCK_RESUME_TEXT;
}
