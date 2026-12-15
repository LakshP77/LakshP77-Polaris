import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { moduleLoader } from './helpers/loadTs.mjs';

function browserStore() {
  const storage = new Map();
  return () => moduleLoader({
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
    window: new EventTarget(), Event, URL, crypto: { randomUUID },
  })('services/opportunities/postings.ts');
}

test('tracking survives posting edits, rejects stale saves and leaves older records alone', () => {
  const reload = browserStore();
  const service = reload();
  const data = new FormData();
  data.set('company', 'Example Press');
  data.set('title', 'Engineer');
  data.set('description', 'Build publishing tools.');
  service.savePosting(data);
  service.savePosting(data);
  const read = () => reload().readPostings(service.postingSnapshot());
  const [original, other] = read();
  assert.equal(original.tracking, undefined);
  assert.equal(service.defaultTracking.status, 'Saved');
  const entry = { status: 'Submitted', submittedOn: '2026-02-28', notes: 'Follow up' };
  assert.throws(() => service.saveTracking(original, { ...entry, submittedOn: '2026-02-30' }));
  assert.throws(() => service.saveTracking(original, { ...entry, status: 'Unknown' }));
  service.saveTracking(original, entry);
  assert.throws(() => service.saveTracking(original, service.defaultTracking), /changed/);
  assert.throws(() => service.savePosting(data, original), /changed/);
  data.set('title', 'Platform Engineer');
  service.savePosting(data, read()[0]);
  assert.deepEqual({ ...read()[0].tracking }, entry);
  for (const status of service.applicationStatuses) {
    const update = { ...entry, status, submittedOn: '2026-02-27' };
    service.saveTracking(read()[0], update);
    assert.deepEqual({ ...read()[0].tracking }, update);
    assert.equal(JSON.stringify(read()[1]), JSON.stringify(other));
  }
  assert.ok(!('tracking' in service.postingOpportunity(read()[0])));
});

test('local postings keep distinct URLs across edits and only score explicit requirements', () => {
  const reload = browserStore();
  const data = new FormData();
  data.set('company', 'Example Press');
  data.set('title', 'Engineer');
  data.set('description', 'Build publishing tools.\nExperience with TypeScript.');
  const profile = { skills: ['TypeScript'], experiences: [], projects: [], interests: [], targetRoles: [] };
  const first = reload().savePosting(data);
  const second = reload().savePosting(data);
  assert.notEqual(first, second);
  const service = reload();
  const saved = service.readPostings(service.postingSnapshot()).find(item => item.id === first);
  assert.equal(saved.description, data.get('description'));
  assert.match(service.postingMatch(saved, profile), /No score/);
  data.set('title', 'Platform Engineer');
  data.set('skills', 'TypeScript, SQL, typescript');
  data.set('link', 'javascript:alert(1)');
  assert.throws(() => service.savePosting(data, saved), /URL/);
  data.set('link', 'https://example.org/job');
  assert.equal(service.savePosting(data, saved), first);
  assert.throws(() => service.savePosting(data, saved), /changed/);
  const reopened = reload();
  const [other, edited] = reopened.readPostings(reopened.postingSnapshot());
  assert.equal(other.title, 'Engineer');
  assert.equal(edited.title, 'Platform Engineer');
  assert.equal(edited.id, first);
  assert.equal(edited.requiredSkills.length, 2);
  assert.match(reopened.postingMatch(edited, profile), /TypeScript experience.*Missing: SQL/);
});
