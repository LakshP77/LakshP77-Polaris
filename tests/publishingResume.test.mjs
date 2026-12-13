import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moduleLoader, resumeFixture } from './helpers/loadTs.mjs';

test('a multiline resume preserves each source header, location, metric and bullet under its entry', () => {
  const { text, extraction } = resumeFixture('publishing.synthetic');
  const { buildResumeDraft } = moduleLoader()('services/profile/careerProfileBuilder.ts');
  const { profile, rawText } = buildResumeDraft(text, extraction);
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  assert.equal(rawText, text);
  assert.equal(profile.name, 'Morgan Vale');
  assert.equal(profile.graduationYear, 2029);
  for (const line of extraction.educationLines) assert.ok(profile.education.includes(lines[line - 1]));
  assert.equal(profile.experiences.length, 4);
  assert.equal(profile.projects.length, 2);
  for (const annotation of extraction.entries) {
    const project = annotation.kind === 'project';
    const entry = project
      ? profile.projects.find(item => item.name === annotation.title.text)
      : profile.experiences.find(item => item.organization === annotation.organization.text);
    assert.ok(entry);
    if (!project) {
      assert.equal(entry.kind, annotation.kind);
      assert.equal(entry.title, annotation.title.text);
      assert.equal(entry.location, annotation.location.text);
    }
    assert.equal(entry.dates, annotation.dates.text);
    assert.equal(entry.description, annotation.descriptionLines.map(id => lines[id - 1]).join('\n'));
    for (const id of annotation.headerLines) assert.ok(entry.sourceHeader.includes(lines[id - 1]));
  }
  assert.deepEqual([...profile.skills], ['Python', 'TypeScript', 'SQL', 'HTML', 'CSS', 'Interviewing', 'Prototyping', 'Accessibility', 'Cataloging', 'Usability Testing', 'Excel', 'Figma', 'Git', 'Inkscape', 'Audacity']);
  assert.equal(profile.targetRoles.length, 0);
  assert.equal(profile.interests.length, 0);
});
