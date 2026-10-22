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

test('successful import, saved Polaris edit, route subscriptions and fresh reload retain data', () => {
  const browser = storageFixture();
  let service = loadModule(servicePath, browser);
  assert.equal(service.getProfile(), undefined);
  assert.equal(browser.writes.length, 0, 'empty initialization must not save defaults');
  const parsed = builder.buildCareerProfile('Laksh Patel University of Washington Informatics Polaris TypeScript Next.js');
  service.setProfile({ ...parsed, resumeImport: { fileName: 'resume.pdf', importedAt: '2026-10-21T12:00:00Z' } });
  const edited = structuredClone(service.getProfile());
  edited.projects[0].description = 'Polaris persistence regression: saved custom description';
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
  const saved = JSON.stringify(builder.buildCareerProfile('Polaris'));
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
