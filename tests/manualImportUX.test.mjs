import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';
const require = createRequire(import.meta.url);
function loadUI() {
  const cache = new Map();
  function load(file) {
    if (cache.has(file)) return cache.get(file);
    const exports = {}; cache.set(file, exports);
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText, { exports, requestAnimationFrame: () => {}, require(id) {
      if (id === 'react') return { useState: value => [value, () => {}], useRef: () => ({current:null}) };
      if (id.startsWith('@/')) {
        const path = id.slice(2); return load(fs.existsSync(path + '.tsx') ? path + '.tsx' : path + '.ts');
      }
      return require(id);
    }});
    return exports;
  }
  return load;
}
function nodes(element) {
  if (element == null || typeof element === 'boolean') return [];
  if (Array.isArray(element)) return element.flatMap(nodes);
  if (typeof element !== 'object') return [element];
  if (typeof element.type === 'function') return nodes(element.type(element.props));
  return [element, ...nodes(element.props.children)];
}
const textOf = node => nodes(node).filter(item => typeof item !== 'object').join(' ');
test('unchanged review labels old entries and every section offers Add Entry through the manual editor', () => {
  const load = loadUI();
  const existing = { name:'Candidate', education:'School', graduationYear:2028, interests:[], targetRoles:[], skills:[],
    experiences:[{id:1,title:'Coach',organization:'Elm Grove',description:'Old coaching',skills:[]}],
    projects:[{id:1,name:'Field Ledger',description:'Old project',skills:[]}] };
  const draft = load('services/profile/manualResumeReview.ts').createManualResumeReview('EXPERIENCE\nNew organization\nNew evidence\nPROJECTS\nNew project', 'new.pdf', existing);
  const review = load('components/profile/ResumeImportReview.tsx').ResumeImportReview;
  const props = {existing,draft,errors:{},onChange:()=>{},onApply:()=>{},onCancel:()=>{},onExperiment:()=>{},onUseSuggestion:()=>{},experimenting:false};
  const rendered = nodes(review(props));
  const content = textOf(review(props));
  assert.match(content, /No structured profile fields changed/);
  assert.match(content, /Attach source text only/);
  assert.match(content, /not extracted from this PDF/);
  assert.equal(rendered.filter(node => typeof node === 'string' && /^Existing saved entry .* unchanged$/.test(node)).length, 2);
  const buttons = rendered.filter(node => node?.type === 'button' && textOf(node).startsWith('Add Entry'));
  assert.equal(buttons.length, draft.resumeImport.sourceReview.length);
  let next;
  const sections = load('components/profile/ResumeSourceSections.tsx').ResumeSourceSections;
  const sectionNodes = nodes(sections({draft,onChange:value=>{next=value;}}));
  sectionNodes.find(node=>node?.type==='button' && textOf(node).startsWith('Add Entry')).props.onClick();
  assert.equal(next.experiences.length, 2);
  assert.equal(JSON.stringify(next.experiences[0]), JSON.stringify(existing.experiences[0]));
  assert.match(next.experiences[1].description, /New organization/);
  assert.equal(next.experiences[1].title, '', 'no automatic title inference');
  assert.match(textOf(review({...props,draft:next})), /New draft entry/);
  assert.equal(draft.experiences.length, 1, 'Add Entry preserves the input draft');
});
