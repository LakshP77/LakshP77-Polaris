import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moduleLoader } from './helpers/loadTs.mjs';

const load = moduleLoader({ FormData });
const { analyzePosting, savedAnalysis, prepareReview, readFields, detectFields, requirementName } =
  load('services/opportunities/postingReview.ts');
const { compareQualifications } = load('services/opportunities/qualificationComparison.ts');
const { isJobAnalysis } = load('services/opportunities/jobAnalysisValidation.ts');
const description = [
  'Company: Example Lab', 'Role: Analyst', 'Location: Austin', 'Work arrangement: Hybrid',
  'Compensation: $25/hour', 'Apply by 2027-06-01', 'Responsibilities', 'Build lending reports.',
  'Minimum qualifications', 'Git, SQL or NoSQL Database, Azure/AWS/Google Cloud', 'Must be available 20 hours per week',
  'Nice to have', 'Python, R, or Java', 'EEO statement',
].join('\n');
const fields = detectFields({ ...readFields(), description });
const profile = { skills: ['PostgreSQL'], experiences: [], projects: [], education: '' };
const confirm = q => ({ ...q, classification: 'explicit', review: 'confirmed', confirmedBy: 'user' });

test('review keeps role facts, groups and work conditions separate from confirmed flat skills', () => {
  const result = analyzePosting(description);
  assert.equal(compareQualifications(result, profile).coverage.required.total, 0);
  assert.equal(result.role.responsibilities.length, 1);
  assert.equal(result.role.industryTerminology[0].value, 'lending');
  assert.deepEqual(Array.from(result.qualifications, q => requirementName(q.value)),
    ['Git', 'SQL or NoSQL', 'Azure or AWS or Google Cloud', 'Python or R or Java', 'Must be available 20 hours per week']);
  result.qualifications = result.qualifications.map(confirm);
  const { analysis, data } = prepareReview(fields, result);
  assert.ok(isJobAnalysis(analysis));
  assert.equal(analysis.opportunity.applicationDeadline.value, '2027-06-01');
  assert.equal(analysis.opportunity.compensation.value, '$25/hour');
  assert.equal(data.get('skills'), 'Git');
  const comparison = compareQualifications(analysis, profile);
  assert.equal(comparison.coverage.required.total, 3);
  assert.equal(comparison.coverage.required.supported, 1);
  assert.equal(comparison.coverage.preferred.total, 1);
  assert.equal(comparison.conditions.length, 1);
  assert.equal(compareQualifications(analysis, { ...profile, skills: ['Git'] }).insights.demonstrated[0].requirement.value, 'Git');
});

test('reanalysis retains decisions and original excerpts without reviving corrected labels', () => {
  const result = analyzePosting('Required: SQL or NoSQL\nGit');
  const [choice, git] = result.qualifications;
  git.evidence[0].section = 'Edited git';
  result.qualifications = [{ ...choice, review: 'rejected' },
    confirm({ ...git, priority: 'preferred', value: {kind:'technicalSkill', value:'GitHub'} })];
  const next = analyzePosting('Required: SQL or NoSQL\nGit\nDocker', result);
  assert.ok(isJobAnalysis(next));
  assert.equal(next.qualifications.length, 3);
  assert.equal(next.qualifications[0].review, 'rejected');
  assert.equal(next.qualifications[1].priority, 'preferred');
  assert.equal(next.qualifications[2].review, 'unreviewed');
  const changed = analyzePosting('New text', next);
  assert.ok(isJobAnalysis(changed));
  assert.equal(changed.qualifications[1].evidence[0].quote, 'Git');
});

test('legacy edits retain original fields and respect existing confirmed choices', () => {
  const old = { ...fields, id: 'local-' + '1'.repeat(32), requiredSkills: ['Python or R'], required: 'Edited skill' };
  const result = savedAnalysis(old);
  assert.equal(result.qualifications[0].value.kind, 'anyOf');
  assert.equal(result.qualifications[1].review, 'unreviewed');
  assert.equal(prepareReview(fields, result, old).data.get('required'), old.required);
  assert.equal(old.analysis, undefined);
});

test('bulk decisions require literal suggestions and keep a choice together', () => {
  const { bulkEligible, reviewSelected } = load('services/opportunities/postingReview.ts');
  const result = analyzePosting('Required\nSQL or NoSQL\nGit, Docker\nTeam player\nNice to have\nPython\nExperience using Java in production\nMust be available 20 hours per week');
  const rows = result.qualifications;
  const ids = new Set(rows.map(q => q.id));
  assert.deepEqual(Array.from(rows.filter(bulkEligible), q => requirementName(q.value)), ['SQL or NoSQL', 'Git', 'Docker', 'Python']);
  const confirmed = reviewSelected(rows, ids, 'confirmed');
  assert.ok(isJobAnalysis({ ...result, qualifications: confirmed }));
  const { coverage } = compareQualifications({ ...result, qualifications: confirmed }, profile);
  assert.equal(coverage.required.total, 3);
  assert.equal(coverage.preferred.total, 1);
  assert.equal(coverage.required.supported, 1);
  assert.equal(confirmed.filter(q => q.review === 'unreviewed').length, 3);
  assert.ok(rows.every(q => q.review === 'unreviewed'));
  assert.deepEqual(reviewSelected(confirmed, ids, 'rejected'), confirmed);
});

test('bulk rejection protects prior decisions, revised labels and ambiguous clauses', () => {
  const { reviewSelected } = load('services/opportunities/postingReview.ts');
  const result = analyzePosting('Required: Git\nSQL or NoSQL\nPython or equivalent experience\nNice to have\nJava');
  const [git, choice, prose, java] = result.qualifications;
  const manual = confirm({ ...git, value: { kind: 'technicalSkill', value: 'GitHub' } });
  const rows = [manual, choice, prose, java];
  const rejected = reviewSelected(rows, new Set([git.id, choice.id, prose.id]), 'rejected');
  assert.equal(rejected[0], manual);
  assert.equal(rejected[1].review, 'rejected');
  assert.equal(rejected[2], prose);
  assert.equal(rejected[3], java);
  assert.equal(reviewSelected(rejected, new Set([choice.id]), 'confirmed')[1].review, 'rejected');
  assert.ok(isJobAnalysis({ ...result, qualifications: rejected }));
});

test('narrative headings share evidence, role duties stay outside provisional requirements', () => {
  const { previewQualifications } = load('services/opportunities/qualificationComparison.ts');
  const text = [
    'Responsibilities', 'Maintain the product roadmap and prioritize features.',
    'Conduct competitive analysis with stakeholders.', 'What you will bring',
    '• Education', 'Your technology related education helps you deliver.',
    'You work with tools: JavaScript, HTML/CSS, Node.js, Git, SQL or NoSQL, TypeScript, MongoDB, Azure/AWS/Google Cloud, No-Code or Low-Code solutions.',
    '• Effective Communicator', 'You listen to others and explain your choices.',
    '• Self-starter', 'You enjoy taking charge of assignments.',
    '• Team player with a spark', 'You support colleagues.',
    '• Organization & efficiency', 'You manage your time while adapting to changing routines.',
    'Work schedule: We expect 20 hours per week.', 'EEO and E-Verify disclosure: Databricks.',
  ].join('\r\n');
  const a = analyzePosting(text);
  assert.ok(isJobAnalysis(a));
  assert.equal(a.sourceText, text);
  const before = JSON.stringify(a);
  const estimate = previewQualifications(a, profile);
  const labels = Array.from(estimate.findings, f => requirementName(f.requirement).toLowerCase());
  for (const label of ['technology-related education', 'javascript', 'html', 'css', 'node.js', 'git', 'sql or nosql',
    'typescript', 'mongodb', 'azure or aws or google cloud', 'no-code or low-code', 'communication',
    'initiative and ownership', 'adaptability', 'teamwork', 'organization and time management']) assert.ok(labels.includes(label), label);
  assert.equal(labels.length, 16);
  assert.equal(estimate.conditions.length, 1);
  assert.equal(estimate.coverage.preferred.total, 0);
  assert.equal(a.role.keywords.length, 4);
  assert.equal(compareQualifications(a, profile).coverage.required.total, 0);
  assert.equal(JSON.stringify(a), before);
  const reviewed = { ...a, qualifications: [confirm(a.qualifications[0]), ...a.qualifications.slice(1)] };
  assert.equal(compareQualifications(reviewed, profile).coverage.required.total, 1);
  assert.equal(previewQualifications(reviewed, profile).coverage.required.total, 15);
  assert.equal(prepareReview(fields, a).data.get('skills'), '');
});

for (const [industry, body, label] of [
  ['healthcare', 'Minimum qualifications\nNursing license\nEligibility\nMust be available 24 hours per week', 'Nursing license'],
  ['finance', 'Required: Excel\nNice to have: SQL\nBenefits\nFree lunch', 'Excel'],
  ['infrastructure', 'What you will need\nKubernetes\nLinux\nPreferred: Terraform', 'Kubernetes'],
  ['research', 'Basic Qualifications\nPython or R\nResearch experience', 'Python or R'],
  ['design', 'Requirements\nFigma\nCommunication\nBonus points\nHTML', 'Figma'],
  ['education', 'Qualifications\nTeaching certification\nTeamwork', 'Teaching certification'],
]) {
  test(industry + ' analysis is available without a profile or review', () => {
    const a = analyzePosting(body);
    const { previewQualifications } = load('services/opportunities/qualificationComparison.ts');
    assert.ok(previewQualifications(a).findings.some(f => requirementName(f.requirement) === label));
    assert.ok(a.qualifications.every(q => q.review === 'unreviewed'));
    assert.equal(compareQualifications(a, profile).findings.length, 0);
  });
}
