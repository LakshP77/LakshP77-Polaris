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
