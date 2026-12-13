import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function loadModule(path, window) {
  const code = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const context = { exports: {}, ...(window ? { window } : {}) };
  vm.runInNewContext(code, context, { filename: path });
  return context.exports;
}

function storageFixture(initial) {
  const values = new Map(initial ? [['polaris.careerProfile', initial]] : []);
  const writes = [];
  return {
    writes,
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => { writes.push(value); values.set(key, value); },
      removeItem: () => { throw new Error('Stored data must never be deleted'); },
    },
  };
}

const servicePath = 'services/profile/profileService.ts';
const builder = loadModule('services/profile/careerProfileBuilder.ts');

test('successful import, saved Field Ledger edit, route subscriptions and fresh reload retain data', () => {
  const browser = storageFixture();
  let service = loadModule(servicePath, browser);
  assert.equal(service.getProfile(), undefined);
  assert.equal(browser.writes.length, 0, 'empty initialization must not save defaults');
  const parsed = builder.buildCareerProfile(fs.readFileSync('tests/fixtures/resume-layout.synthetic.txt', 'utf8'), JSON.parse(fs.readFileSync('tests/fixtures/resume-layout.synthetic.extraction.json', 'utf8')));
  service.setProfile({ ...parsed, resumeImport: { fileName: 'resume.pdf', importedAt: '2026-10-21T12:00:00Z' } });
  const edited = structuredClone(service.getProfile());
  edited.projects[0].description = 'Field Ledger persistence regression: saved custom description';
  assert.equal(Object.keys(service.validateProfile(edited)).length, 0);
  service.setProfile(service.normalizeProfile(edited));
  const saved = browser.localStorage.getItem('polaris.careerProfile');

  for (const route of ['Command Center', 'Opportunities', 'Career Knowledge Base']) {
    let unsubscribe = service.subscribeToProfile(() => {});
    assert.equal(service.getProfile().projects[0].description, edited.projects[0].description, route);
    unsubscribe();
  }
  service = loadModule(servicePath, browser); // A reload discards module memory.
  assert.equal(service.getProfile().projects[0].description, edited.projects[0].description);
  assert.equal(service.getProfile().resumeImport.fileName, 'resume.pdf');
  service.subscribeToProfile(() => {});
  assert.equal(browser.localStorage.getItem('polaris.careerProfile'), saved);
  assert.equal(browser.writes.length, 2, 'navigation and hydration must never write');

  const { mockOpportunities } = loadModule('data/mockOpportunities.ts');
  const { getMatchedOpportunities } = loadModule('services/opportunities/matchingService.ts');
  const { buildTailoringContext } = loadModule('services/tailoring/tailoringContextBuilder.ts');
  const restored = service.getProfile();
  assert.equal(
    JSON.stringify(getMatchedOpportunities(restored, mockOpportunities)),
    JSON.stringify(getMatchedOpportunities(edited, mockOpportunities)),
  );
  const context = buildTailoringContext(restored, mockOpportunities[0]);
  assert.ok(JSON.stringify(context).includes(edited.projects[0].description), 'tailoring receives the saved description');
});

test('legacy profiles without import metadata hydrate without modification', () => {
  const saved = JSON.stringify({ name: 'Candidate', education: 'School', graduationYear: 2028, skills: [], targetRoles: [], interests: [], experiences: [], projects: [] });
  const browser = storageFixture(saved);
  const service = loadModule(servicePath, browser);
  service.subscribeToProfile(() => {});
  assert.equal(JSON.stringify(service.getProfile()), saved);
  assert.equal(browser.writes.length, 0);
});

test('unrecognized or malformed stored data is preserved', () => {
  for (const saved of ['{invalid', JSON.stringify({ name: 'Existing older profile' })]) {
    const browser = storageFixture(saved);
    const service = loadModule(servicePath, browser);
    service.subscribeToProfile(() => {});
    assert.equal(service.getProfile(), undefined);
    assert.equal(browser.localStorage.getItem('polaris.careerProfile'), saved);
    assert.equal(browser.writes.length, 0);
  }
});

test('server reads never hydrate or initialize a profile', () => {
  assert.equal(loadModule(servicePath).getProfile(), undefined);
});


test('new resume with unchanged Elm Grove and Field Ledger entries attaches only source and survives reload', () => {
  const existing = { name: 'Candidate', education: 'School', graduationYear: 2028,
    skills: ['Communication'], interests: ['Keep me'], targetRoles: ['Engineer'],
    experiences: [{ id: 1, title: 'Coach', organization: 'Elm Grove', description: 'Existing generic coaching entry', skills: [] }],
    projects: [{ id: 1, name: 'Field Ledger', description: 'Existing generic project', skills: [] }] };
  const browser = storageFixture(JSON.stringify(existing));
  let service = loadModule(servicePath, browser);
  const base = JSON.stringify(service.getProfile());
  const draft = structuredClone(existing);
  draft.resumeImport = { fileName: 'new-resume.pdf', importedAt: '2026-11-04T12:00:00Z',
    rawText: 'NEW RESUME SOURCE: Research at a different organization', sourceReview: [{ id: 'header', heading: 'Entire resume', startLine: 1, endLine: 1, reviewed: true }] };
  assert.equal(service.profileFieldsChanged(existing, draft), false, 'even checking Reviewed is not a structured change');
  const outcome = service.commitResumeImport(draft, base, 'replace-reviewed');
  assert.equal(outcome, 'source-only');
  assert.match(service.resumeImportMessage(outcome), /Only source text was attached/);
  assert.match(service.resumeImportMessage(outcome), /entries still need to be added/);
  const saved = service.getProfile();
  assert.equal(saved.resumeImport.rawText, draft.resumeImport.rawText);
  assert.equal(saved.resumeImport.outcome, 'source-only');
  const fields = { ...saved };
  delete fields.resumeImport;
  assert.equal(JSON.stringify(fields), JSON.stringify(existing));
  assert.equal(browser.writes.length, 1);
  service = loadModule(servicePath, browser);
  assert.equal(service.getProfile().resumeImport.outcome, 'source-only');
  const changed = structuredClone(service.getProfile());
  changed.projects[0].description = 'Manually reviewed new project evidence';
  assert.equal(service.profileFieldsChanged(service.getProfile(), changed), true);
  assert.equal(service.commitResumeImport(changed, JSON.stringify(service.getProfile()), 'replace-reviewed'), 'profile-updated');
  assert.equal(service.getProfile().experiences[0].organization, 'Elm Grove');
});
