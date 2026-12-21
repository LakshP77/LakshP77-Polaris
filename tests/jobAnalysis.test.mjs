import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moduleLoader } from './helpers/loadTs.mjs';

const load = moduleLoader({ URL });
const { isJobAnalysis } = load('services/opportunities/jobAnalysisValidation.ts');
const { internship, healthcare } = load('tests/fixtures/jobAnalysis.synthetic.ts');
const copy = value => JSON.parse(JSON.stringify(value));

test('board and pasted analyses round trip with source spans and unknown facts omitted', () => {
  for (const fixture of [internship, healthcare]) {
    const value = copy(fixture);
    assert.ok(isJobAnalysis(value, 'unreviewed'));
    assert.ok(isJobAnalysis(value));
    assert.deepEqual(value, copy(fixture));
  }
  assert.equal(healthcare.opportunity.company, undefined);
  assert.ok(isJobAnalysis({ schemaVersion: 1, sourceText: 'Hiring soon', opportunity: {},
    qualifications: [], role: {}, employer: {} }));
});

test('one choice has one review state, including nested alternatives', () => {
  const data = copy(internship);
  const group = data.qualifications[0];
  assert.equal(group.value.kind, 'anyOf');
  assert.deepEqual(group.value.items.map(item => item.value), ['SQL', 'NoSQL']);
  group.review = 'confirmed';
  assert.equal(isJobAnalysis(data), false);
  group.confirmedBy = 'user';
  assert.ok(isJobAnalysis(data));
  assert.equal(isJobAnalysis(data, 'unreviewed'), false);
  group.value.items[0].review = 'confirmed';
  assert.equal(isJobAnalysis(data), false);
  const nested = copy(healthcare);
  nested.qualifications[0].value.items[1].items.pop();
  assert.equal(isJobAnalysis(nested), false);
});

test('inferences cannot be confirmed and unreviewed input cannot supply review decisions', () => {
  const data = copy(internship);
  const requirement = data.qualifications[0];
  requirement.classification = 'inferred';
  assert.ok(isJobAnalysis(data, 'unreviewed'));
  requirement.review = 'rejected';
  assert.ok(isJobAnalysis(data));
  assert.equal(isJobAnalysis(data, 'unreviewed'), false);
  requirement.review = 'confirmed';
  requirement.confirmedBy = 'user';
  assert.equal(isJobAnalysis(data), false);
});

test('malformed, misplaced and unsupported evidence is rejected', () => {
  for (const mutate of [
    data => { data.schemaVersion = 2; },
    data => { data.sourceText = ' ' + data.sourceText; },
    data => { data.opportunity.company.evidence[0].quote = 'Another company'; },
    data => { data.role.keywords[0].evidence[0].start = -1; },
    data => { data.employer.priorities[0].evidence = []; },
    data => { data.qualifications[0].evidence[0].section = 5; },
    data => { data.qualifications[1].id = data.qualifications[0].id; },
    data => { data.qualifications[0].priority = 'maybe'; },
    data => { data.qualifications[0].value.kind = 'or'; },
    data => { data.qualifications[0].value.items[0].kind = 'responsibility'; },
    data => { data.qualifications[0].value.items[0] = data.qualifications[0].value; },
    data => { data.qualifications.push(data.employer.information[0]); },
    data => { data.role.responsibilities[0].priority = 'required'; },
    data => { data.requiredSkills = ['SQL', 'NoSQL']; },
  ]) {
    const data = copy(internship);
    mutate(data);
    assert.equal(isJobAnalysis(data), false, String(mutate));
  }
});

test('legacy storage and matching consume only the original confirmed skill list', () => {
  const { readPostings, postingMatch } = load('services/opportunities/postings.ts');
  const raw = JSON.stringify([{ id: 'local-' + '1'.repeat(32), title: 'Intern', company: 'Example',
    description: 'SQL or NoSQL', link: '', deadline: '', requiredSkills: [] }]);
  const saved = readPostings(raw);
  assert.equal(JSON.stringify(saved), raw);
  assert.match(postingMatch(saved[0]), /No score/);
  saved[0].requiredSkills = ['SQL'];
  assert.match(postingMatch(saved[0], { skills: ['SQL'], experiences: [], projects: [],
    targetRoles: [], interests: [] }), /^25% Match.*SQL experience/);
});
