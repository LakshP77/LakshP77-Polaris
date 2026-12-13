import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hash, measureContract, measureReview, measureDuration, evaluateRun, reviewTemplate, summarizeResults } from './helpers/tailoringEvaluation.mjs';

const context = {
  candidateName: 'Candidate', education: 'School', graduationYear: 2028, skills: ['TypeScript'], interests: ['Information systems'], targetRoles: [], evidence: [],
  opportunity: { company: 'Amazon', title: 'Software Engineer Intern', type: 'Internship', location: 'Seattle', link: 'https://example.test', requiredSkills: ['TypeScript'], preferredSkills: [], interests: ['Information systems'], targetRoles: [] },
  experiences: [{ id: 1, title: 'Assistant', organization: 'Example Library', description: 'Organized the lending desk schedule.', skills: [] }],
  projects: [{ id: 1, name: 'Example Inventory', description: 'Built a tool to count items on shelves.', skills: [] }],
};
const valid = () => ({ resume: { skills: ['TypeScript'], experiences: [{ id: 1, description: context.experiences[0].description }], projects: [] }, coverLetter: { body: 'I built a map interface. }}' } });
const completedReview = (content, claims) => ({ ...reviewTemplate('sample', content, context), reviewer: 'Test adjudicator', reviewedAt: '2026-11-11', complete: true, claims,
  relevantExampleSourceKeys: ['experience:1'], writing: Object.fromEntries(['concreteExamples', 'roleConnections', 'roleSpecificEmphasis', 'sourceClarity', 'readability'].map(key => [key, { score: 1, reason: 'Partly satisfies this criterion.' }])) });

test('valid JSON/string structure does not become factual verification or fail on prose punctuation', () => {
  const contract = measureContract(valid(), context);
  assert.equal(contract.structure.status, 'pass');
  assert.equal(contract.sourceIdsAndSkills.status, 'pass');
  const run = { company: 'Amazon', context, rawResponse: { message: { content: JSON.stringify(valid()) } } };
  const measured = evaluateRun(run, 'sample', undefined, [{ path: 'coverLetter.body', category: 'structure' }]);
  assert.equal(measured.structure.status, 'pass');
  assert.equal(measured.unsupportedClaims.status, 'pending-review');
  assert.equal(measured.productionHeuristicDiagnostics.issues.length, 1);
});

test('unknown and duplicate IDs/skills are measured independently from shape', () => {
  const output = valid();
  output.resume.experiences[0].id = 99;
  output.resume.skills.push('Invented skill', 'typescript');
  const measured = measureContract(output, context);
  assert.equal(measured.structure.status, 'pass');
  assert.equal(measured.sourceIdsAndSkills.status, 'fail');
  output.resume.experiences[0].id = '1';
  assert.equal(measureContract(output, context).structure.status, 'fail');
});

test('valid namespaced IDs do not prove attribution; an explicit source review can find a transfer', () => {
  const output = valid();
  output.resume.experiences[0].description = context.projects[0].description;
  const content = JSON.stringify(output);
  assert.equal(measureContract(output, context).sourceIdsAndSkills.status, 'pass');
  const review = completedReview(content, [{ quote: context.projects[0].description, kind: 'fact', sourceKeys: ['project:1'], evidenceQuote: context.projects[0].description,
    attribution: 'misattributed', support: 'supported', reason: 'True of project:1 but returned under experience:1.' }]);
  const measured = measureReview(review, 'sample', content, context);
  assert.equal(measured.attribution.misattributed, 1);
  assert.equal(measured.unsupportedClaims.counts.supported, 1);
});

test('unsupported employer paraphrases are scored by cited review, not phrase matching', () => {
  const output = valid();
  output.coverLetter.body = 'Amazon runs a specialist Information Systems department.';
  const content = JSON.stringify(output);
  const review = completedReview(content, [{ quote: output.coverLetter.body, kind: 'fact', sourceKeys: ['opportunity'], attribution: 'not-applicable', support: 'unsupported-employer', reason: 'The opportunity provides no department facts.' }]);
  const measured = measureReview(review, 'sample', content, context);
  assert.equal(measured.unsupportedClaims.counts['unsupported-employer'], 1);
  assert.equal(measured.roleSpecificWriting.score, 5);
  assert.equal(measureContract(output, context).structure.status, 'pass');
});

test('malformed/missing raw outputs are not converted to structure passes or zero-duration successes', () => {
  const result = evaluateRun({ company: 'Amazon', context, error: 'TimeoutError: timed out', startedAt: '2026-11-11T01:00:00Z', finishedAt: '2026-11-11T01:03:00Z' }, 'sample');
  assert.equal(result.structure.status, 'no-output');
  assert.equal(result.attribution.status, 'not-scorable');
  assert.equal(result.duration.status, 'timeout-censored');
  assert.equal(result.duration.wallMs, 180000);
  assert.equal(result.duration.generationMs, null);
  const malformed = evaluateRun({ company: 'Amazon', context, rawResponse: { message: { content: '{invalid' } } }, 'sample');
  assert.equal(malformed.structure.status, 'fail');
  assert.equal(malformed.unsupportedClaims.status, 'pending-review');
  assert.equal(measureDuration({ rawResponse: { error: 'unavailable' } }).status, 'failed');
});

test('server generation time, load and wall time stay distinct', () => {
  const measured = measureDuration({ wallMs: 8000, rawResponse: { message: { content: '{}' }, total_duration: 7e9, load_duration: 2e9, eval_duration: 4e9, prompt_eval_duration: 1e9, eval_count: 80 } });
  assert.equal(measured.wallMs, 8000);
  assert.equal(measured.generationMs, 4000);
  assert.equal(measured.loadMs, 2000);
  assert.equal(measured.outputTokensPerSecond, 20);
});

test('reviews are bound to exact output and cannot silently score changed content', () => {
  const content = JSON.stringify(valid());
  const review = reviewTemplate('sample', content, context);
  assert.equal(measureReview(review, 'sample', content, context).attribution.status, 'pending-review');
  assert.throws(() => measureReview({ ...review, contentSha256: hash('other') }, 'sample', content, context), /Stale/);
});

test('summary separates different prompts and excludes timeouts from completed latency', () => {
  const measured = evaluateRun({ company: 'Amazon', context, rawResponse: { message: { content: JSON.stringify(valid()) } }, wallMs: 1000 }, 'one');
  const timeout = evaluateRun({ company: 'Amazon', context, error: 'timed out', wallMs: 180000 }, 'timeout');
  const groups = summarizeResults([measured, timeout, { ...measured, sampleId: 'other-prompt', promptSha256: 'different' }]);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].attempts, 2);
  assert.equal(groups[0].timeouts, 1);
  assert.equal(groups[0].completedWallMedianMs, 1000);
  assert.equal(groups[0].reviewed, 0);
});
