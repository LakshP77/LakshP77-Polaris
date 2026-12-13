import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moduleLoader, resumeFixture } from './helpers/loadTs.mjs';
const load = moduleLoader();
const { extractResumeSections } = load('services/profile/ollamaResumeExtractor.ts');
const { buildResumeDraft } = load('services/profile/careerProfileBuilder.ts');
const results = [];
fs.mkdirSync('tmp/resume-intelligence', { recursive: true });
for (const name of ['unfamiliar-career', 'unfamiliar-undated', 'unfamiliar-prose', 'publishing.synthetic', ...(process.env.INCLUDE_PRIVATE_RESUME === '1' ? ['master-resume.extracted'] : [])]) {
  test(`bounded live classification: ${name}`, async () => {
    const { text, extraction: reviewed } = resumeFixture(name);
    const result = await extractResumeSections(text);
    const actual = buildResumeDraft(text, result.extraction);
    const lines = text.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
    const errors = [];
    let complete = 0;
    for (const expected of reviewed.entries) {
      const entry = result.extraction.entries.find(item => item.headerLines.includes(expected.headerLines[0]));
      if (!entry) { errors.push({ source: expected.headerLines[0], field: 'entry', expected: expected.title?.text, actual: null }); continue; }
      let valid = true;
      // Projects have no organization/location profile fields; sourceHeader preserves them.
      for (const field of expected.kind === 'project' ? ['title','dates'] : ['title','organization','dates','location']) {
        if ((entry[field]?.text ?? null) !== (expected[field]?.text ?? null)) { errors.push({ source: expected.headerLines[0], field, expected: expected[field]?.text, actual: entry[field]?.text }); valid = false; }
      }
      const description = ids => ids.map(id=>lines[id-1]).join('\n');
      if (description(entry.descriptionLines) !== description(expected.descriptionLines)) { errors.push({ source: expected.headerLines[0], field:'description', expectedLines: expected.descriptionLines, actualLines:entry.descriptionLines }); valid = false; }
      if (valid) complete++;
    }
    if (result.extraction.entries.length > reviewed.entries.length) errors.push({ field: 'extra_entries', actual: result.extraction.entries.length-reviewed.entries.length });
    const expectedProfile = buildResumeDraft(text, reviewed).profile;
    for (const field of ['name','graduationYear','skills']) if (JSON.stringify(actual.profile[field]) !== JSON.stringify(expectedProfile[field])) errors.push({field,expected:expectedProfile[field],actual:actual.profile[field]});
    const row = { name, expectedEntries: reviewed.entries.length, returnedEntries: result.extraction.entries.length, completeEntries: complete,
      factualErrors: errors.filter(error=>error.field!=='entry').length, missingEntries: errors.filter(error=>error.field==='entry').length,
      calls: result.report.callCount, durationMs: result.report.durationMs, errors, warnings:result.warnings, report:result.report };
    results.push(row);
    fs.writeFileSync('tmp/resume-intelligence/live-results.json', JSON.stringify(results,null,2));
    console.log(JSON.stringify({name,expected:row.expectedEntries,returned:row.returnedEntries,complete,factualErrors:row.factualErrors,missing:row.missingEntries,calls:row.calls,durationMs:row.durationMs,failures:row.report.failures}));
    assert.equal(errors.length,0,JSON.stringify(errors));
    assert.ok(!result.warnings.some(warning=>warning.startsWith('Partial extraction')||warning.startsWith('Unprocessed section')),result.warnings.join('\n'));
  });
}
