export class ResumeParserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ResumeParserError";
  }
}

function isPdf(file: File): boolean {
  return (
    file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")
  );
}

/** Extracts readable text from every page of an uploaded PDF, in page order. */
export async function parseResume(file: File): Promise<string> {
  if (!isPdf(file)) {
    throw new ResumeParserError("Please upload a valid PDF resume.");
  }

  if (file.size === 0) {
    throw new ResumeParserError("The uploaded PDF is empty.");
  }

  try {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");

    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
      import.meta.url,
    ).toString();

    const pdfData = new Uint8Array(await file.arrayBuffer());
    const loadingTask = pdfjs.getDocument({ data: pdfData });

    try {
      const document = await loadingTask.promise;
      const pages: string[] = [];

      for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
        const page = await document.getPage(pageNumber);
        const textContent = await page.getTextContent();
        const pageText = textContent.items
          .map((item) => {
            if (!("str" in item)) return "";

            return `${item.str}${item.hasEOL ? "\n" : " "}`;
          })
          .join("")
          // Some embedded bullet fonts expose this control glyph in PDF.js text.
          // Normalize the marker only, without changing the surrounding facts.
          .replace(/^\s*\u0088\s*/gm, "• ")
          .trim();

        pages.push(pageText);
        page.cleanup();
      }

      const resumeText = pages.filter(Boolean).join("\n\n").trim();

      if (!resumeText) {
        throw new ResumeParserError(
          "No readable text was found in the uploaded PDF.",
        );
      }

      return resumeText;
    } finally {
      await loadingTask.destroy();
    }
  } catch (error) {
    if (error instanceof ResumeParserError) {
      throw error;
    }

    throw new ResumeParserError(
      "The PDF could not be read. Please upload a valid, text-based PDF.",
    );
  }
}
