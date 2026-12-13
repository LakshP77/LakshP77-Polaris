import crypto from 'node:crypto';

export const hash = value => crypto.createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex');
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonblank = value => typeof value === 'string' && value.trim().length > 0;
const normalize = value => value.trim().toLowerCase();

// Independent output contract. No prose keywords, overlap thresholds, or production
// rejection rules participate in these two measurements.
export function measureContract(output, context) {
  const structureIssues = [];
  const referenceIssues = [];
  const keys = (value, required, path) => {
    if (!record(value)) { structureIssues.push(path); return false; }
    for (const key of required) if (!(key in value)) structureIssues.push(`${path}.${key}`);
    for (const key of Object.keys(value)) if (!required.includes(key)) structureIssues.push(`${path}.${key}`);
    return true;
  };
  if (keys(output, ['resume', 'coverLetter'], '$')) {
    if (keys(output.resume, ['skills', 'experiences', 'projects'], 'resume')) {
      if (!Array.isArray(output.resume.skills)) structureIssues.push('resume.skills');
      else {
        const allowed = new Set(context.skills.map(normalize));
        const seen = new Set();
        output.resume.skills.forEach((skill, i) => {
          if (typeof skill !== 'string') structureIssues.push(`resume.skills[${i}]`);
          else {
            const normalized = normalize(skill);
            if (!allowed.has(normalized) || seen.has(normalized)) referenceIssues.push(`resume.skills[${i}]`);
            seen.add(normalized);
          }
        });
      }
      for (const kind of ['experiences', 'projects']) {
        if (!Array.isArray(output.resume[kind])) { structureIssues.push(`resume.${kind}`); continue; }
        const allowed = new Set(context[kind].map(entry => entry.id));
        const seen = new Set();
        output.resume[kind].forEach((entry, i) => {
          const path = `resume.${kind}[${i}]`;
          if (!keys(entry, ['id', 'description'], path)) return;
          if (!Number.isInteger(entry.id)) structureIssues.push(`${path}.id`);
          else {
            if (!allowed.has(entry.id) || seen.has(entry.id)) referenceIssues.push(`${path}.id`);
            seen.add(entry.id);
          }
          if (!nonblank(entry.description)) structureIssues.push(`${path}.description`);
        });
      }
    }
    if (keys(output.coverLetter, ['body'], 'coverLetter') && !nonblank(output.coverLetter.body)) structureIssues.push('coverLetter.body');
  }
  return {
    structure: { status: structureIssues.length ? 'fail' : 'pass', issues: structureIssues },
    sourceIdsAndSkills: { status: structureIssues.length ? 'not-scorable' : referenceIssues.length ? 'fail' : 'pass', issues: referenceIssues },
  };
}

export function sourceCatalog(context) {
  return [
    { key: 'opportunity', label: `${context.opportunity.company}: ${context.opportunity.title}`, text: JSON.stringify({
      company: context.opportunity.company, title: context.opportunity.title, type: context.opportunity.type,
      location: context.opportunity.location, link: context.opportunity.link,
      requiredSkills: context.opportunity.requiredSkills, preferredSkills: context.opportunity.preferredSkills,
    }) },
    { key: 'candidate', label: 'Candidate identity, education and global skills (not entry-specific technologies)', text: JSON.stringify({
      name: context.candidateName, education: context.education, graduationYear: context.graduationYear, skills: context.skills,
    }) },
    ...context.experiences.map(entry => ({ key: `experience:${entry.id}`, label: `${entry.title}: ${entry.organization}`, text: entry.description })),
    ...context.projects.map(entry => ({ key: `project:${entry.id}`, label: entry.name, text: entry.description })),
  ];
}

const writingCriteria = ['concreteExamples', 'roleConnections', 'roleSpecificEmphasis', 'sourceClarity', 'readability'];
export function reviewTemplate(sampleId, content, context) {
  return {
    sampleId, contentSha256: hash(content), reviewer: '', reviewedAt: '', complete: false,
    rawContent: content,
    coverageNote: 'Inventory all factual claim spans in resume descriptions and letter. Separate aspirations/inferences; do not assume valid IDs prove attribution.',
    claims: [],
    relevantExampleSourceKeys: [],
    writing: Object.fromEntries(writingCriteria.map(key => [key, { score: null, reason: '' }])),
    sources: sourceCatalog(context),
  };
}

export function measureReview(review, sampleId, content, context) {
  const pending = { attribution: { status: 'pending-review' }, unsupportedClaims: { status: 'pending-review' }, roleSpecificWriting: { status: 'pending-review' } };
  if (!review) return pending;
  if (review.sampleId !== sampleId || review.contentSha256 !== hash(content)) throw new Error(`Stale/mismatched review: ${sampleId}`);
  if (!review.complete) return pending;
  if (!nonblank(review.reviewer) || !nonblank(review.reviewedAt) || !review.claims?.length || !nonblank(review.coverageNote)) throw new Error('Complete reviews need an identified reviewer, date and claim inventory');
  const sources = new Map(sourceCatalog(context).map(source => [source.key, source]));
  for (const claim of review.claims) {
    if (!nonblank(claim.quote) || !content.includes(claim.quote) || !nonblank(claim.reason)) throw new Error(`Review claim must quote the raw output and explain its decision: ${sampleId}`);
    if (!['correct', 'misattributed', 'ambiguous', 'not-applicable'].includes(claim.attribution)) throw new Error('Invalid attribution decision');
    if (!['supported', 'unsupported-career', 'unsupported-employer', 'uncertain', 'not-applicable'].includes(claim.support)) throw new Error('Invalid support decision');
    if (!['fact', 'inference', 'aspiration'].includes(claim.kind)) throw new Error('Claim kind required');
    if (!Array.isArray(claim.sourceKeys) || claim.sourceKeys.some(key => !sources.has(key))) throw new Error('Unknown source key');
    if (claim.support === 'supported' && (!claim.sourceKeys.length || !nonblank(claim.evidenceQuote) || !claim.sourceKeys.some(key => sources.get(key).text.includes(claim.evidenceQuote)))) throw new Error('Supported claims require an exact quotation from their cited source');
    if (claim.attribution === 'correct' && !claim.sourceKeys.length) throw new Error('Correct attribution requires a source key');
  }
  if (!Array.isArray(review.relevantExampleSourceKeys) || review.relevantExampleSourceKeys.some(key => !sources.has(key) || !/^(experience|project):/.test(key))) throw new Error('Example source keys must reference actual entries');
  for (const key of writingCriteria) {
    if (![0, 1, 2].includes(review.writing?.[key]?.score) || !nonblank(review.writing[key].reason)) throw new Error(`Missing writing score/reason: ${key}`);
  }
  const facts = review.claims.filter(claim => claim.kind === 'fact');
  const attributed = facts.filter(claim => claim.attribution !== 'not-applicable');
  const counts = field => Object.fromEntries([...new Set(review.claims.map(claim => claim[field]))].map(value => [value, review.claims.filter(claim => claim[field] === value).length]));
  return {
    attribution: { status: 'reviewed', reviewer: review.reviewer, factualClaimSpans: attributed.length,
      correct: attributed.filter(claim => claim.attribution === 'correct').length,
      misattributed: attributed.filter(claim => claim.attribution === 'misattributed').length,
      ambiguous: attributed.filter(claim => claim.attribution === 'ambiguous').length },
    unsupportedClaims: { status: 'reviewed', claimSpans: review.claims.length, counts: counts('support'),
      note: 'Counts reflect reviewer-defined spans, not an automated factuality score. Uncertain and inferred claims stay separate.' },
    roleSpecificWriting: { status: 'reviewed', score: writingCriteria.reduce((sum, key) => sum + review.writing[key].score, 0), outOf: 10,
      distinctRelevantExamples: new Set(review.relevantExampleSourceKeys).size, criteria: review.writing },
  };
}

export function measureDuration(run) {
  const raw = run.rawResponse;
  const nsToMs = value => Number.isFinite(value) ? value / 1e6 : null;
  const elapsed = Date.parse(run.finishedAt) - Date.parse(run.startedAt);
  return {
    status: typeof raw?.message?.content === 'string' ? 'completed' : /timed? ?out|timeout/i.test(run.error ?? '') ? 'timeout-censored' : 'failed',
    wallMs: Number.isFinite(run.wallMs) ? run.wallMs : Number.isFinite(elapsed) ? elapsed : null,
    serverTotalMs: nsToMs(raw?.total_duration), loadMs: nsToMs(raw?.load_duration),
    promptEvalMs: nsToMs(raw?.prompt_eval_duration), generationMs: nsToMs(raw?.eval_duration),
    promptTokens: raw?.prompt_eval_count ?? null, outputTokens: raw?.eval_count ?? null,
    outputTokensPerSecond: raw?.eval_duration > 0 ? raw.eval_count / (raw.eval_duration / 1e9) : null,
    completionReason: raw?.done_reason ?? null,
    note: 'Wall time includes queue/load/network. Timed-out samples are not zero-second generations. Historical warm/cold state is unknown.',
  };
}

export function evaluateRun(run, sampleId, review, productionIssues = []) {
  const content = typeof run.rawResponse?.message?.content === 'string' ? run.rawResponse.message.content : undefined;
  let output;
  let parseError;
  try { output = JSON.parse(content); } catch (error) { parseError = error.message; }
  const contract = content === undefined
    ? { structure: { status: 'no-output', issues: [run.error ?? 'No raw output'] }, sourceIdsAndSkills: { status: 'not-scorable', issues: [] } }
    : parseError
      ? { structure: { status: 'fail', issues: ['Invalid JSON', parseError] }, sourceIdsAndSkills: { status: 'not-scorable', issues: [] } }
      : measureContract(output, run.context);
  return { sampleId, company: run.company, model: run.requests?.[0]?.body?.model ?? run.rawResponse?.model ?? null,
    requestSha256: hash(run.requests?.[0]?.body ?? {}), promptSha256: hash(run.requests?.[0]?.body?.messages ?? []),
    contentSha256: content === undefined ? null : hash(content), ...contract,
    ...(content === undefined ? { attribution: { status: 'not-scorable' }, unsupportedClaims: { status: 'not-scorable' }, roleSpecificWriting: { status: 'not-scorable' } } : measureReview(review, sampleId, content, run.context)),
    duration: measureDuration(run), productionHeuristicDiagnostics: {
      issues: productionIssues,
      note: 'Application acceptance diagnostics only. They do not determine structure, factual support, attribution or writing scores.',
    },
  };
}

export function summarizeResults(results) {
  const groups = new Map();
  for (const result of results) {
    const key = JSON.stringify([result.model, result.company, result.promptSha256, result.requestConfigSha256,
      result.modelDigestAtGeneration ?? 'unrecorded-digest', result.controlledSuiteRun]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(result);
  }
  const median = values => {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return !sorted.length ? null : sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  };
  return [...groups.values()].map(samples => ({ model: samples[0].model, company: samples[0].company,
    promptSha256: samples[0].promptSha256, requestConfigSha256: samples[0].requestConfigSha256,
    modelDigestAtGeneration: samples[0].modelDigestAtGeneration ?? null,
    controlledSuiteRun: samples[0].controlledSuiteRun, attempts: samples.length,
    completed: samples.filter(item => item.duration.status === 'completed').length,
    timeouts: samples.filter(item => item.duration.status === 'timeout-censored').length,
    structurePasses: samples.filter(item => item.structure.status === 'pass').length,
    allowedReferencePasses: samples.filter(item => item.sourceIdsAndSkills.status === 'pass').length,
    reviewed: samples.filter(item => item.unsupportedClaims.status === 'reviewed').length,
    writingScores: samples.filter(item => item.roleSpecificWriting.status === 'reviewed').map(item => item.roleSpecificWriting.score),
    // Timeouts stay in their own column, not in completed latency medians.
    completedWallMedianMs: median(samples.filter(item => item.duration.status === 'completed').map(item => item.duration.wallMs)),
    loadMedianMs: median(samples.filter(item => item.duration.status === 'completed').map(item => item.duration.loadMs)),
    generationMedianMs: median(samples.filter(item => item.duration.status === 'completed').map(item => item.duration.generationMs)),
    sampleIds: samples.map(item => item.sampleId),
  }));
}
