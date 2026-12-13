import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { test } from 'node:test';
import assert from 'node:assert/strict';
function load(path, window) {
  const context = { exports: {}, window };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, context);
  return context.exports;
}
const builder = load('services/profile/careerProfileBuilder.ts');
const text = fs.readFileSync('tests/fixtures/resume-layout.synthetic.txt', 'utf8');
const extraction = JSON.parse(fs.readFileSync('tests/fixtures/resume-layout.synthetic.extraction.json', 'utf8'));
test('six reported entry names, all synthetic bullets, dates, and only listed skills survive construction', () => {
  const { profile, rawText, warnings } = builder.buildResumeDraft(text, extraction);
  assert.equal(rawText, text);
  assert.equal(profile.experiences.length, 4);
  assert.equal(profile.projects.length, 2);
  const entries = [...profile.experiences, ...profile.projects];
  for (const name of ['Meadow Lab', 'Elm Grove', 'Field Ledger', 'Gaugeboard', 'Maker Council', 'Clay Club']) {
    assert.ok(entries.some(entry => JSON.stringify(entry).includes(name)), name);
  }
  for (const line of text.split(/\r?\n/).filter(line => line.startsWith('•'))) {
    assert.ok(entries.some(entry => entry.description.includes(line)), line);
  }
  assert.ok(entries.every(entry => entry.dates && entry.sourceHeader));
  assert.equal(profile.experiences.filter(entry => entry.kind === 'leadership').length, 2);
  assert.equal(JSON.stringify(profile.skills), JSON.stringify(['Python', 'TypeScript', 'Next.js', 'data analysis', 'Excel']));
  assert.equal(profile.interests.length, 0);
  assert.equal(profile.targetRoles.length, 0);
  assert.ok(warnings.length);
  assert.ok(profile.experiences.find(entry => entry.organization === 'Clay Club').skills.includes('Excel'));
  const { buildTailoringContext } = load('services/tailoring/tailoringContextBuilder.ts');
  const opportunity = { requiredSkills: ['Excel', 'budgeting'], preferredSkills: [], targetRoles: [], interests: [] };
  const context = buildTailoringContext(profile, opportunity);
  assert.ok(context.experiences.some(entry => entry.organization === 'Clay Club'));
  const { getMatchedOpportunities } = load('services/opportunities/matchingService.ts');
  assert.ok(getMatchedOpportunities(profile, [opportunity])[0].matchReasons.includes('Excel experience'));
});
test('partial source selections are warned about and never filled with templates', () => {
  const result = builder.buildResumeDraft('Unreadable layout mentioning Elm Grove Field Ledger Java', {
    name: null, graduationYear: null, educationLines: [], skillLines: [], headingLines: [], contactLines: [], entries: [],
  });
  assert.ok(result.warnings.length);
  assert.equal(result.profile.experiences.length, 0);
  assert.equal(result.profile.projects.length, 0);
  assert.equal(result.profile.skills.length, 0);
  assert.equal(result.profile.graduationYear, 0);
});
test('review is required; cancellation, failure, and stale review do not overwrite manual edits', () => {
  let saved;
  let writes = 0;
  const service = load('services/profile/profileService.ts', { localStorage: {
    getItem: () => saved ?? null, setItem: (_, value) => { saved = value; writes++; },
  } });
  const original = builder.buildCareerProfile(text, extraction);
  original.projects[0].description = 'Manual description';
  original.interests = ['My interest']; original.targetRoles = ['My role'];
  service.setProfile(original);
  const before = saved;
  const base = JSON.stringify(service.getProfile());
  const draft = builder.buildCareerProfile(text, extraction);
  assert.equal(saved, before, 'building/reviewing a draft never persists');
  assert.throws(() => service.commitResumeImport(draft, base, undefined));
  assert.equal(saved, before);
  assert.throws(() => builder.buildCareerProfile('bad', extraction));
  assert.equal(saved, before);
  service.commitResumeImport(draft, base, 'replace-reviewed');
  assert.equal(service.getProfile().interests[0], 'My interest');
  assert.equal(service.getProfile().targetRoles[0], 'My role');
  assert.throws(() => service.commitResumeImport(draft, base, 'replace-reviewed'), /changed/);
  assert.equal(writes, 2);
});

