import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);

// Exercise the real page handlers and services with an in-memory hook/storage host.
// This does not substitute for browser navigation or actual PDF parsing.
function session(storage = new Map(), catalog, server = false) {
  const cache = new Map();
  let active;
  let parseError;
  let extractionError;
  let extractionCalls = 0;
  const window = { localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: () => assert.fail('Stored profiles must not be deleted'),
  } };
  const hooks = {
    useState(initial) {
      const host = active;
      const index = host.cursor++;
      if (!(index in host.state)) host.state[index] = initial;
      return [host.state[index], (next) => {
        host.state[index] = typeof next === 'function' ? next(host.state[index]) : next;
      }];
    },
    useSyncExternalStore(subscribe, snapshot, serverSnapshot) {
      if (server) return serverSnapshot();
      active.cleanups.push(subscribe(() => {}));
      return snapshot();
    },
  };
  function load(file) {
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    cache.set(file, exports);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    vm.runInNewContext(code, {
      exports, window, structuredClone, Error, AbortController,
      require(id) {
        if (id === 'react') return hooks;
        if (id === 'react/jsx-runtime') return require(id);
        if (id === 'next/link') return { default: 'Link' };
        if (id === '@/services/profile/resumeParserService') return {
          parseResume: async () => { if (parseError) throw parseError; return fs.readFileSync('tests/fixtures/resume-layout.synthetic.txt', 'utf8'); },
        };
        if (id === '@/services/profile/resumeImportService') return {
          extractResumeDraft: async (text) => {
            extractionCalls++;
            if (extractionError) throw extractionError;
            return load('services/profile/careerProfileBuilder.ts').buildResumeDraft(text, JSON.parse(fs.readFileSync('tests/fixtures/resume-layout.synthetic.extraction.json', 'utf8')));
          },
        };
        if (catalog && id === '@/services/opportunities/opportunityService') return { getOpportunities: () => catalog };
        if (id.startsWith('@/components/') && !id.endsWith('/useCareerProfile')) {
          return new Proxy({}, { get: (_, name) => name });
        }
        if (id.startsWith('@/')) return load(id.slice(2) + '.ts');
        throw new Error(`Unexpected dependency ${id}`);
      },
    }, { filename: file });
    return exports;
  }
  function mount(file, name) {
    const component = load(file)[name];
    const host = { state: [], cursor: 0, cleanups: [], tree: undefined };
    host.render = () => {
      host.cleanups.splice(0).forEach((cleanup) => cleanup());
      host.cursor = 0;
      active = host;
      host.tree = component();
      return host;
    };
    host.unmount = () => host.cleanups.splice(0).forEach((cleanup) => cleanup());
    return host.render();
  }
  return {
    storage, load, mount,
    failParsing: () => { parseError = new Error('Invalid PDF'); },
    failExtraction: () => { extractionError = new Error('Local extraction unavailable'); },
    extractionCalls: () => extractionCalls,
    dashboard: () => mount('components/dashboard/DashboardClient.tsx', 'DashboardClient'),
    profile: () => mount('app/profile/page.tsx', 'default'),
  };
}

function nodes(tree) {
  if (!tree || typeof tree !== 'object') return [];
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return [tree, ...nodes(tree.props?.children), ...nodes(tree.props?.action)];
}
function find(host, type, text) {
  const node = nodes(host.tree).find((node) => node.type === type && (!text || node.props.children === text));
  assert.ok(node, `Expected ${type} ${text ?? ''}`);
  return node.props;
}
function recommendations(host) { return find(host, 'OpportunityList').opportunities; }

test('import → Run Job Search → profile Save → Command Center → reload restores matching, edit and filename', async () => {
  const browser = session();
  let dashboard = browser.dashboard();
  assert.ok(JSON.stringify(dashboard.tree).includes('Not searched yet'));
  await find(dashboard, 'ResumeUploadCard').onUpload({ target: { files: [{ name: 'master-resume.pdf' }] } });
  dashboard.render();
  assert.equal(browser.storage.size, 0, 'review must not save the profile');
  assert.equal(browser.extractionCalls(), 0, 'PDF upload must not require Ollama');
  const review = find(dashboard, 'ResumeImportReview');
  const converted = browser.load('services/profile/careerProfileBuilder.ts').buildCareerProfile(fs.readFileSync('tests/fixtures/resume-layout.synthetic.txt', 'utf8'), JSON.parse(fs.readFileSync('tests/fixtures/resume-layout.synthetic.extraction.json', 'utf8')));
  review.onChange({ ...converted, resumeImport: review.draft.resumeImport });
  dashboard.render();
  find(dashboard, 'ResumeImportReview').onApply();
  dashboard.render();
  find(dashboard, 'button', 'Run Job Search').onClick();
  dashboard.render();
  const original = JSON.stringify(recommendations(dashboard));
  assert.ok(recommendations(dashboard).length > 0);
  dashboard.unmount();

  browser.profile().unmount();
  dashboard = browser.dashboard();
  assert.equal(JSON.stringify(recommendations(dashboard)), original, 'unchanged recommendations survive a round trip');
  assert.equal(find(dashboard, 'ProfileStatusCard').resumeName, 'master-resume.pdf');
  dashboard.unmount();

  const page = browser.profile();
  find(page, 'button', 'Edit').onClick();
  page.render();
  const editor = find(page, 'ProfileEditor');
  const draft = structuredClone(editor.draft);
  draft.projects[0].description = 'Field Ledger description saved during navigation regression';
  draft.skills.push('React', 'Leadership');
  editor.onChange(draft);
  page.render();
  find(page, 'button', 'Save').onClick();
  page.render();
  assert.equal(find(page, 'ProjectGrid').projects[0].description, draft.projects[0].description);
  page.unmount();

  dashboard = browser.dashboard();
  assert.notEqual(JSON.stringify(recommendations(dashboard)), original, 'saved skills affect scores/reasons');
  assert.equal(find(dashboard, 'ProfileStatusCard').resumeName, 'master-resume.pdf');
  const updated = JSON.stringify(recommendations(dashboard));
  const changed = structuredClone(browser.load('services/profile/profileService.ts').getProfile());
  changed.skills.push('Java');
  browser.load('services/profile/profileService.ts').setProfile(changed);
  dashboard.render();
  assert.notEqual(JSON.stringify(recommendations(dashboard)), updated, 'mounted dashboard uses changed profile');
  const latest = JSON.stringify(recommendations(dashboard));
  dashboard.unmount();

  const reload = session(browser.storage);
  dashboard = reload.dashboard();
  assert.equal(JSON.stringify(recommendations(dashboard)), latest);
  assert.equal(find(dashboard, 'ProfileStatusCard').resumeName, 'master-resume.pdf');
  const restored = reload.load('services/profile/profileService.ts').getProfile();
  assert.equal(restored.projects[0].description, draft.projects[0].description);
  const saved = browser.storage.get('polaris.careerProfile');
  await find(dashboard, 'ResumeUploadCard').onUpload({ target: { files: [{ name: 'replacement.pdf' }] } });
  dashboard.render();
  assert.equal(browser.storage.get('polaris.careerProfile'), saved, 'reimport leaves manual edits intact during review');
  find(dashboard, 'ResumeImportReview').onCancel();
  dashboard.render();
  assert.equal(browser.storage.get('polaris.careerProfile'), saved, 'cancel preserves manual edits');
  reload.failExtraction();
  await find(dashboard, 'ResumeUploadCard').onUpload({ target: { files: [{ name: 'replacement.pdf' }] } });
  dashboard.render();
  await find(dashboard, 'ResumeImportReview').onExperiment();
  dashboard.render();
  assert.equal(browser.storage.get('polaris.careerProfile'), saved, 'local extraction failure preserves manual edits');
  assert.ok(JSON.stringify(dashboard.tree).includes('Local extraction unavailable'));
  assert.equal(reload.extractionCalls(), 1, 'only the explicit experiment calls Ollama');
  assert.ok(find(dashboard, 'ResumeImportReview').draft.projects.length > 0, 'manual draft survives experimental failure');
  find(dashboard, 'ResumeImportReview').onCancel();
  dashboard.render();
  reload.failParsing();
  await find(dashboard, 'ResumeUploadCard').onUpload({ target: { files: [{ name: 'bad.pdf' }] } });
  dashboard.render();
  assert.equal(browser.storage.get('polaris.careerProfile'), saved);
  assert.equal(find(dashboard, 'ProfileStatusCard').resumeName, 'master-resume.pdf');
});

test('a completed match against an empty catalog has a distinct no-matches state', () => {
  const storage = new Map([['polaris.careerProfile', JSON.stringify({
    name: 'Candidate', education: 'School', graduationYear: 2028,
    targetRoles: [], interests: [], skills: [], experiences: [], projects: [],
  })]]);
  const dashboard = session(storage, []).dashboard();
  assert.ok(JSON.stringify(dashboard.tree).includes('No matches found'));
  assert.ok(!JSON.stringify(dashboard.tree).includes('Not searched yet'));
});

test('hydration loading and no saved profile are distinct from no matches', () => {
  const storage = new Map();
  const loading = session(storage, undefined, true).dashboard();
  assert.ok(JSON.stringify(loading.tree).includes('Loading saved career profile and recommendations'));
  const empty = session(storage).dashboard();
  assert.ok(JSON.stringify(empty.tree).includes('Not searched yet'));
  assert.ok(!JSON.stringify(empty.tree).includes('No matches found'));
  assert.equal(find(empty, 'button', 'Run Job Search').disabled, true);
  assert.equal(storage.size, 0, 'initialization does not persist defaults');
});
