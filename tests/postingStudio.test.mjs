import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moduleLoader } from './helpers/loadTs.mjs';

test('saved posting reaches Ollama and resume evidence retains the selected project source', async () => {
  let facts;
  const load = moduleLoader({ fetch: async (_url, options) => {
    facts = JSON.parse(JSON.parse(options.body).messages[1].content.split('\n')[1]).opportunityFacts;
    return Response.json({ message: { content: JSON.stringify({
      resume: { skills: ['SQL'], experiences: [], projects: [{ id: 1, description: 'Built the catalog.' }] },
      coverLetter: { body: 'I am applying for this role.' },
    }) } });
  } });
  const opportunity = load('services/opportunities/postings.ts').postingOpportunity({
    id: 'local-' + 'a'.repeat(32), company: 'Example Press', title: 'Engineer',
    description: 'Maintain catalog.', requiredSkills: ['SQL'], link: '',
  });
  const profile = {
    name: 'Candidate', education: 'School', graduationYear: 2028, skills: ['SQL'],
    experiences: [{ id: 1, title: 'Aide', organization: 'Library', description: 'Sorted books.', skills: [] }],
    projects: [{ id: 1, name: 'Index', description: 'Built a SQL catalog.', skills: ['SQL'] }],
    interests: [], targetRoles: [],
  };
  const context = load('services/tailoring/tailoringContextBuilder.ts').buildTailoringContext(profile, opportunity);
  const response = await load('app/api/tailoring/generate/route.ts').POST(
    new Request('http://localhost/api/tailoring/generate', { method: 'POST', body: JSON.stringify({ context }) })
  );
  const result = await response.json();
  assert.equal(response.status, 200, result.error);
  for (const field of ['company', 'title', 'description', 'requiredSkills']) {
    assert.deepEqual(facts[field], opportunity[field]);
  }
  const { evidence } = load('services/tailoring/postingDraft.ts').withResumeSources(result.application, profile);
  assert.equal(evidence.find(item => item.kind === 'project').sourceText, profile.projects[0].description);
  assert.ok(!evidence.some(item => item.kind === 'experience'));
});
