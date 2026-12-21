import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moduleLoader } from './helpers/loadTs.mjs';
import { candidate, entry, profileExamples, project, reviewedJob, skill } from './fixtures/qualificationComparison.mjs';

const load = moduleLoader({ fetch: () => { throw Error('Comparison must stay offline'); } });
const { compareQualifications } = load('services/opportunities/qualificationComparison.ts');
const { postingAnalysis } = load('services/opportunities/qualificationAdapter.ts');
const plain = value => JSON.parse(JSON.stringify(value));

for (const { role, profile, required, statuses } of profileExamples) {
  test(role + ' — evidence belongs to the correct requirement', () => {
    const analysis = reviewedJob(role, required);
    const before = plain({ analysis, profile });
    const { findings } = compareQualifications(analysis, profile);
    assert.deepEqual(Array.from(findings, item => item.status), statuses);
    for (const item of findings) {
      assert.equal(item.evidence.length > 0, ['supported', 'partial'].includes(item.status));
    }
    assert.deepEqual({ analysis, profile }, before);
  });
}

test('saved confirmations and extraction remain distinct, even with a missing profile', () => {
  const posting = { id: 'local-' + '1'.repeat(32), company: 'Example', title: 'Analyst',
    description: 'Required:\nExcel\nPreferred:\nTableau\nMust be authorized to work.',
    requiredSkills: ['SQL', ' sql ', 'Python or R'], deadline: '', link: '' };
  const before = plain(posting);
  const analysis = postingAnalysis(posting);
  const absent = compareQualifications(analysis);
  assert.deepEqual(plain(absent.coverage.required), { total: 2, supported: 0, partial: 0, missing: 0, uncertain: 2 });
  assert.equal(absent.suggestions.length, 3);
  assert.equal(absent.coverage.preferred.total, 0);
  const result = compareQualifications(analysis, candidate({ skills: ['R', 'Excel', 'Tableau'] }));
  assert.equal(result.coverage.required.supported, 1);
  assert.equal(result.coverage.required.missing, 1);
  assert.deepEqual(plain(result.insights.resumeKeywords), ['R']);
  assert.deepEqual(posting, before);
});

test('count each tree once and exclude conditions, unknown priority and rejected suggestions', () => {
  const group = { kind: 'allOf', items: [
    skill('Python'), { kind: 'anyOf', items: [skill('JavaScript'), skill('Ruby')] },
  ] };
  const analysis = reviewedJob('Analyst', [
    group, skill('PM'), skill('Python'), { kind: 'eligibility', value: 'Visa' },
    { kind: 'workCondition', value: 'Travel' }, skill('Cloud'), skill('Excel'),
  ], [skill('Tableau'), skill('R')]);
  analysis.qualifications[5].priority = 'unspecified';
  analysis.qualifications[6].review = 'rejected';
  delete analysis.qualifications[6].confirmedBy;
  const result = compareQualifications(analysis, candidate({ skills: ['Python', 'Tableau', 'Cloud'] }));
  assert.deepEqual(plain(result.coverage), {
    required: { total: 3, supported: 1, partial: 1, missing: 0, uncertain: 1 },
    preferred: { total: 2, supported: 1, partial: 0, missing: 1, uncertain: 0 },
  });
  assert.equal(result.insights.partial[0].children[1].status, 'notDemonstrated');
  assert.equal(result.insights.clarify.length, 2);
  assert.equal(result.conditions.length, 2);
  assert.ok(result.conditions.every(item => item.status === 'notApplicable'));
  assert.deepEqual(plain(result.insights.resumeKeywords), ['Python', 'Tableau']);
});

test('source namespaces, duplicate tags, and ranking do not transfer achievements', () => {
  const profile = candidate({
    experiences: [entry('Cashier', ['Excel', 'Excel'], 'Managed inventory.')],
    projects: [project('Dashboard', ['PostgreSQL', 'Python'], 'Built dashboards.')],
  });
  const result = compareQualifications(reviewedJob('Analyst', [skill('Excel'), skill('SQL'), skill('Python')]), profile);
  assert.equal(result.findings[0].evidence.length, 1);
  assert.equal(result.findings[0].evidence[0].source.key, 'experience:1');
  assert.equal(result.findings[1].evidence[0].source.key, 'project:1');
  assert.equal(result.findings[1].evidence[0].quote, 'PostgreSQL');
  assert.equal(result.findings[1].evidence[0].relation, 'related technology');
  assert.deepEqual(plain(result.insights.strongest[0].qualificationIds), ['2', '3']);
  assert.equal(result.insights.strongest[0].source.label, 'Dashboard');
  assert.deepEqual(plain(result.insights.emphasize[1].qualificationIds), ['1']);
});

test('never credit preferences, raw import text, negative mentions, substring collisions or reversed relationships', () => {
  const profile = candidate({ skills: ['SQL', 'JavaScript', 'C++'], interests: ['Rust'], targetRoles: ['Product management'],
    resumeImport: { rawText: 'TypeScript' },
    projects: [project('Sample', [], 'Built services without AWS. Used NoSQL and JavaScript.')] });
  const result = compareQualifications(reviewedJob('Engineer',
    ['Rust', 'Product management', 'TypeScript', 'AWS', 'PostgreSQL', 'Java', 'C'].map(skill)), profile);
  assert.equal(result.coverage.required.missing, 7);
  assert.equal(result.insights.emphasize.length, 0);
  assert.equal(result.insights.resumeKeywords.length, 0);
});

test('ambiguous, unreviewed, incomplete and malformed claims cannot earn support', () => {
  const profile = candidate({ skills: ['PM', 'SQL'] });
  const job = reviewedJob('Intern', [skill('PM'), skill('Experience with'), skill('SQL')]);
  job.qualifications[2].classification = 'inferred';
  assert.throws(() => compareQualifications(job, profile), /Invalid job analysis/);
  job.qualifications[2].review = 'unreviewed';
  delete job.qualifications[2].confirmedBy;
  const result = compareQualifications(job, profile);
  assert.equal(result.coverage.required.uncertain, 2);
  assert.equal(result.coverage.required.supported, 0);
  assert.equal(result.suggestions.length, 1);
  job.qualifications[0].value = { kind: 'anyOf', items: [] };
  assert.throws(() => compareQualifications(job, profile), /Invalid job analysis/);
});

test('mixed conditions cannot create a false pass, and duplicate evidence adds no weight', () => {
  const job = reviewedJob('Analyst', [
    { kind: 'anyOf', items: [skill('SQL'), { kind: 'workCondition', value: 'Weekend cover' }] },
    { kind: 'allOf', items: [skill('SQL'), skill('SQL')] },
  ]);
  const result = compareQualifications(job, candidate({ skills: ['SQL', 'SQL'] }));
  assert.equal(result.conditions.length, 1);
  assert.equal(result.coverage.required.total, 1);
  assert.equal(result.findings[0].evidence.length, 1);
});

test('one satisfied branch does not recommend unrelated or uncertain alternatives', () => {
  const job = reviewedJob('Developer', [{ kind: 'anyOf', items: [
    { kind: 'allOf', items: [skill('React'), skill('TypeScript')] },
    skill('Python'), skill('PM'),
  ] }]);
  const result = compareQualifications(job, candidate({ skills: ['React', 'Python'] }));
  assert.equal(result.coverage.required.supported, 1);
  assert.equal(result.findings[0].children[0].status, 'partial');
  assert.deepEqual(plain(result.insights.resumeKeywords), ['Python']);
  assert.equal(result.insights.clarify.length, 0);
});

test('duration, certification and formal experience need more than related tags', () => {
  const job = reviewedJob('Operator', [
    { kind: 'experience', value: 'Three years of experience with Terraform' },
    { kind: 'experience', value: 'Kubernetes' },
    { kind: 'certification', value: 'CKA' },
  ]);
  const profile = candidate({ experiences: [entry('Operator', ['Terraform'])],
    projects: [project('Lab', ['Kubernetes', 'CKA'])] });
  const result = compareQualifications(job, profile);
  assert.deepEqual(Array.from(result.findings, item => item.status), ['partial', 'partial', 'notDemonstrated']);
  assert.equal(result.insights.resumeKeywords.length, 0);
});

test('a deterministic extraction alone contributes no qualifications to either count', () => {
  const analysis = postingAnalysis({
    id: 'example', description: 'Portable work', company: 'Test', title: 'Writer', requiredSkills: [],
  }, { required: 'Writing', preferred: 'Editing', eligibility: 'Work authorization', keywords: 'Research' });
  const result = compareQualifications(analysis, candidate({ skills: ['Writing', 'Editing', 'Research'] }));
  assert.equal(result.suggestions.length, 3);
  assert.equal(result.coverage.required.total + result.coverage.preferred.total, 0);
  assert.equal(result.insights.resumeKeywords.length, 0);
});
