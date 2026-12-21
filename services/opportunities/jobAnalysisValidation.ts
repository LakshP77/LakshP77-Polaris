import {
  opportunityFields, qualificationKinds, qualificationPriorities, roleFields,
  type JobAnalysis,
} from "@/types/jobAnalysis";

type Fields = Record<string, unknown>;

function record(value: unknown, allowed: readonly string[]): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    Object.keys(value).every(key => allowed.includes(key));
}

function text(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function list(value: unknown, check: (item: unknown) => boolean, minimum = 0) {
  if (!Array.isArray(value) || value.length < minimum) return false;
  for (const item of value) if (!check(item)) return false;
  return true;
}

function requirement(value: unknown, depth = 0): boolean {
  // Bound recursion for malformed or cyclic inputs.
  if (depth > 16) return false;
  if (record(value, ["kind", "items"]) && (value.kind === "anyOf" || value.kind === "allOf")) {
    return list(value.items, child => requirement(child, depth + 1), 2);
  }
  return record(value, ["kind", "value"]) && text(value.value) &&
    qualificationKinds.some(kind => kind === value.kind);
}

function evidence(value: unknown, source: string) {
  if (!record(value, ["quote", "start", "section"])) return false;
  const { start, quote, section } = value;
  return text(quote) && typeof start === "number" && Number.isSafeInteger(start) && start >= 0 &&
    source.startsWith(quote, start) && (section === undefined || text(section));
}

const claimKeys = ["value", "classification", "review", "confirmedBy", "evidence"];
const qualificationKeys = [...claimKeys, "id", "priority"];

// Validate a stored snapshot or a fresh analysis before review. Exact source
// spans are checkable here. Whether a quote supports a claim needs review.
export function isJobAnalysis(input: unknown, mode: "snapshot" | "unreviewed" = "snapshot"): input is JobAnalysis {
  if (!record(input, ["schemaVersion", "postingId", "sourceText", "opportunity", "qualifications", "role", "employer"]) ||
      input.schemaVersion !== 1 || (input.postingId !== undefined && !text(input.postingId))) return false;
  const { sourceText, opportunity, qualifications, role, employer } = input;
  if (!text(sourceText) || !record(opportunity, opportunityFields) ||
      !record(role, roleFields) || !record(employer, ["information", "priorities"])) return false;

  function reviewed(item: Fields) {
    if (item.classification !== "explicit" && item.classification !== "inferred") return false;
    if (mode === "unreviewed" && item.review !== "unreviewed") return false;
    if (item.review === "confirmed") {
      return item.classification === "explicit" && item.confirmedBy === "user";
    }
    return (item.review === "unreviewed" || item.review === "rejected") && !Object.hasOwn(item, "confirmedBy");
  }

  const supported = (item: Fields) =>
    reviewed(item) && list(item.evidence, span => evidence(span, sourceText), 1);

  function fact(item: unknown) {
    return record(item, claimKeys) && text(item.value) && supported(item);
  }

  const ids = new Set<string>();
  return Object.values(opportunity).every(fact) &&
    [...Object.values(role), ...Object.values(employer)].every(items => list(items, fact)) &&
    list(qualifications, item => {
      if (!record(item, qualificationKeys) || !text(item.id) || ids.has(item.id)) return false;
      ids.add(item.id);
      return qualificationPriorities.some(priority => priority === item.priority) &&
        requirement(item.value) && supported(item);
    });
}
