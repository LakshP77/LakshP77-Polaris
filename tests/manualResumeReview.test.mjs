import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moduleLoader, resumeFixture } from './helpers/loadTs.mjs';
const load = moduleLoader();
const { createManualResumeReview, manualReviewWarnings, appendSource, splitSelectedSkills } = load('services/profile/manualResumeReview.ts');
const { text, extraction } = resumeFixture('publishing.synthetic');
const { buildCareerProfile } = load('services/profile/careerProfileBuilder.ts');

test('manual review starts blank or clones existing edits; no model or storage write is needed', () => {
  const blank = createManualResumeReview(text, 'master.pdf');
  assert.equal(blank.experiences.length, 0); assert.equal(blank.projects.length, 0);
  assert.equal(blank.skills.length, 0); assert.equal(blank.interests.length, 0); assert.equal(blank.targetRoles.length, 0);
  assert.equal(blank.resumeImport.rawText, text);
  assert.ok(manualReviewWarnings(blank).some(warning => warning.includes('EXPERIENCE')));
  assert.ok(manualReviewWarnings(blank).some(warning => warning.includes('Missing education')));
  const existing = buildCareerProfile(text, extraction); existing.projects[0].description = 'Existing manual edit'; existing.interests = ['Personal preference'];
  const before = JSON.stringify(existing); const draft = createManualResumeReview(text, 'new.pdf', existing);
  assert.equal(draft.projects[0].description, 'Existing manual edit');
  draft.projects[0].description = 'Unsaved change'; draft.interests.push('Another preference');
  assert.equal(JSON.stringify(existing), before);
});
test('source appending preserves exact bullets and metrics; skill lists are split without invention', () => {
  const bullets = extraction.entries.flatMap(entry => entry.descriptionLines).map(id => text.split('\n').map(line=>line.trim()).filter(Boolean)[id-1]).join('\n');
  assert.equal(appendSource('', bullets), bullets);
  assert.equal(appendSource('Earlier source', bullets), 'Earlier source\n' + bullets);
  const skills = splitSelectedSkills(text.slice(text.indexOf('Technical:')));
  assert.equal(JSON.stringify(skills), JSON.stringify(buildCareerProfile(text, extraction).skills));
  assert.equal(skills.length, 15);
});
test('review acknowledgements remove unprocessed warnings without claiming automatic completeness', () => {
  const draft = { ...createManualResumeReview(text, 'master.pdf'), ...buildCareerProfile(text, extraction) };
  assert.ok(manualReviewWarnings(draft).length);
  draft.resumeImport.sourceReview.forEach(section => { section.reviewed = true; });
  assert.equal(manualReviewWarnings(draft).length, 0);
});
test('manual untagged work, project, and leadership evidence remains available for tailoring', () => {
  const profile = buildCareerProfile(text, extraction);
  profile.experiences.forEach(entry=>{entry.skills=[];}); profile.projects.forEach(entry=>{entry.skills=[];});
  const { buildTailoringContext } = load('services/tailoring/tailoringContextBuilder.ts');
  const { mockOpportunities } = load('data/mockOpportunities.ts');
  const context = buildTailoringContext(profile, mockOpportunities[0]);
  assert.equal(context.experiences.length, 4); assert.equal(context.projects.length, 2);
  assert.ok(context.experiences.some(entry=>entry.kind==='leadership'));
});
test('tailoring stays local even when an old cloud provider environment value is present', async () => {
  const { mockOpportunities } = load('data/mockOpportunities.ts');
  const context = load('services/tailoring/tailoringContextBuilder.ts').buildTailoringContext(buildCareerProfile(text, extraction), mockOpportunities[0]);
  const urls = [];
  const route = moduleLoader({ process: { env: { ...process.env, TAILORING_PROVIDER: 'openai', OPENAI_API_KEY: 'unused-test-value' } }, fetch: async url => { urls.push(url); return Response.json({error:'local offline'}, {status:503}); } })('app/api/tailoring/generate/route.ts');
  const response = await route.POST(new Request('http://localhost/api/tailoring/generate', {method:'POST',body:JSON.stringify({context})}));
  assert.equal(response.status, 502);
  assert.equal(JSON.stringify(urls), JSON.stringify(['http://127.0.0.1:11434/api/chat']));
});
