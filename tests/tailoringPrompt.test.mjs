import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moduleLoader, resumeFixture } from './helpers/loadTs.mjs';
const load = moduleLoader();
const { buildTailoringContext } = load('services/tailoring/tailoringContextBuilder.ts');
const { buildTailoringInput, buildTailoringInstructions } = load('services/tailoring/promptBuilder.ts');
const { text, extraction } = resumeFixture('publishing.synthetic');
const profile = load('services/profile/careerProfileBuilder.ts').buildCareerProfile(text, extraction);
profile.interests = ['Information systems', 'Ethical AI'];
const amazon = load('data/mockOpportunities.ts').mockOpportunities.find(item => item.company === 'Amazon');
const decode = prompt => JSON.parse(prompt.split('\n')[1]);

test('provider payload preserves complete selected descriptions and separates preferences/tags from employer facts', async () => {
  const inputProfile = structuredClone(profile);
  inputProfile.projects[0].description += '\n' + 'Full source evidence. '.repeat(300) + 'TAIL OF SOURCE: not truncated.';
  const before = JSON.stringify(inputProfile);
  const context = buildTailoringContext(inputProfile, amazon);
  let request;
  const provider = moduleLoader({fetch: async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/chat');
    request = JSON.parse(options.body);
    return Response.json({message: {content: JSON.stringify({resume:{skills:[],experiences:[],projects:[]},coverLetter:{body:'Test output'}})}});
  }})('services/tailoring/ollamaTailoringProvider.ts').ollamaTailoringProvider;
  await provider.generate(context);
  assert.equal(request.messages[0].content, buildTailoringInstructions());
  assert.equal(request.messages[1].content, buildTailoringInput(context));
  const payload = decode(request.messages[1].content);
  assert.equal(payload.opportunityFacts.company, 'Amazon');
  assert.equal(payload.opportunityFacts.interests, undefined);
  assert.equal(payload.opportunityFacts.targetRoles, undefined);
  assert.equal(JSON.stringify(payload.candidatePreferences.interests), JSON.stringify(['Information systems']));
  assert.equal(payload.opportunityMatchingTags, undefined, 'catalog tags are not company facts and need not reach generation');
  for (const kind of ['experiences', 'projects']) {
    assert.equal(JSON.stringify(payload.candidateEvidence[kind]), JSON.stringify(context[kind]));
    for (const entry of payload.candidateEvidence[kind]) assert.equal(entry.description, inputProfile[kind].find(item => item.id === entry.id).description);
  }
  assert.match(payload.candidateEvidence.projects[0].description, /TAIL OF SOURCE: not truncated\.$/);
  assert.equal(JSON.stringify(inputProfile), before, 'generation must not edit the saved input');
});

test('wire format retains namespace identity when an experience and project share an ID', () => {
  const context = buildTailoringContext(profile, amazon);
  const payload = decode(buildTailoringInput(context));
  assert.equal(payload.candidateEvidence.experiences[0].id, payload.candidateEvidence.projects[0].id);
  assert.notEqual(payload.candidateEvidence.experiences[0].description, payload.candidateEvidence.projects[0].description);
  assert.equal(payload.candidateEvidence.experiences[0].organization, 'Lantern Catalog Studio');
  assert.equal(payload.candidateEvidence.projects[0].name, 'Stacklight');
});

test('existing provider validation still rejects unsupported IDs and skills', async () => {
  const context = buildTailoringContext(profile, amazon);
  for (const resume of [
    {skills:['Invented technology'], experiences:[],projects:[]},
    {skills:[], experiences:[{id:999,description:'Invented entry'}],projects:[]},
    {skills:[], experiences:[],projects:[{id:999,description:'Invented project'}]},
  ]) {
    const provider = moduleLoader({fetch:async () => Response.json({message:{content:JSON.stringify({resume,coverLetter:{body:'Test'}})}})})('services/tailoring/ollamaTailoringProvider.ts').ollamaTailoringProvider;
    await assert.rejects(provider.generate(context), /required application structure/);
  }
});


test('clear passages transplanted across namespaces or experience IDs are rejected', async () => {
  const context = buildTailoringContext(profile, amazon);
  const { getGeneratedTailoringOutputIssues, validateGroundedApplication } = load('services/tailoring/tailoringValidation.ts');
  const { assembleTailoredApplication } = load('services/tailoring/tailoredApplicationAssembler.ts');
  for (const [id, foreignDescription] of [
    [context.experiences[0].id, context.projects[0].description],
    [context.experiences[1].id, context.experiences[0].description],
  ]) {
    const output = {resume:{skills:[],experiences:[{id,description:foreignDescription}],projects:[]},coverLetter:{body:'Test letter'}};
    assert.ok(getGeneratedTailoringOutputIssues(output,context).some(issue=>issue.path==='resume.experiences[0].description' && issue.category==='evidence'));
    assert.equal(validateGroundedApplication(assembleTailoredApplication(output,context),context), false);
    const provider = moduleLoader({fetch:async()=>Response.json({message:{content:JSON.stringify(output)}})})('services/tailoring/ollamaTailoringProvider.ts').ollamaTailoringProvider;
    await assert.rejects(provider.generate(context), /required application structure/);
  }
  const valid = {resume:{skills:[],experiences:context.experiences.map(entry=>({id:entry.id,description:entry.description})),projects:context.projects.map(entry=>({id:entry.id,description:entry.description}))},coverLetter:{body:'Test letter'}};
  assert.equal(getGeneratedTailoringOutputIssues(valid,context).length,0);
  assert.equal(validateGroundedApplication(assembleTailoredApplication(valid,context),context),true);
});


test('explicit employer initiatives/focus cannot be inferred from matching tags or candidate interests', () => {
  const {getGeneratedTailoringOutputIssues}=load('services/tailoring/tailoringValidation.ts');
  for(const opportunity of load('data/mockOpportunities.ts').mockOpportunities.slice(0,2)) {
    const context=buildTailoringContext(profile,opportunity);
    for(const claim of ["focus on innovation", "commitment to ethical AI", "initiatives", ...opportunity.interests]) {
      const body=opportunity.company+"'s "+claim+" appeals to me.";
      const output={resume:{skills:[],experiences:[],projects:[]},coverLetter:{body}};
      assert.ok(getGeneratedTailoringOutputIssues(output,context).some(issue=>issue.path==='coverLetter.body' && issue.category==='evidence'),body);
    }
    const output={resume:{skills:[],experiences:[],projects:[]},coverLetter:{body:`I am applying for the ${opportunity.title} position at ${opportunity.company}. My interests include Information systems. In Stacklight, I built equipment reservations.`}};
    assert.equal(getGeneratedTailoringOutputIssues(output,context).length,0);
  }
});


test('JSON closure debris inside the cover-letter string is rejected rather than shown as a finished letter', () => {
  const context=buildTailoringContext(profile,amazon);
  const output={resume:{skills:[],experiences:[],projects:[]},coverLetter:{body:'Thank you for your consideration. }} 2026 - Present'}};
  const {getGeneratedTailoringOutputIssues,validateGroundedApplication}=load('services/tailoring/tailoringValidation.ts');
  const assembled=load('services/tailoring/tailoredApplicationAssembler.ts').assembleTailoredApplication(output,context);
  assert.ok(getGeneratedTailoringOutputIssues(output,context).some(issue=>issue.path==='coverLetter.body'));
  assert.equal(validateGroundedApplication(assembled,context),false);
});
