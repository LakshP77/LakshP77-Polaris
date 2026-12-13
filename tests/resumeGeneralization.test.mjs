import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moduleLoader, resumeFixture } from './helpers/loadTs.mjs';
const { buildResumeDraft } = moduleLoader()('services/profile/careerProfileBuilder.ts');
const fixtureKinds = {
 'unfamiliar-career': {'LEARNING':'education','CAREER CHAPTERS':'experience','CAPABILITIES':'skills'},
 'unfamiliar-undated': {'ACADEMIC PATH':'education','PORTFOLIO & EXPERIMENTS':'project','COMMUNITY STEWARDSHIP':'leadership','PRACTICAL TOOLKIT':'skills'},
 'unfamiliar-prose': {'STUDIES':'education','THINGS I HAVE MADE':'project','WHAT I USE':'skills'},
};
function annotatedFetch(name, mutate) {
 const {text,extraction}=resumeFixture(name); const lines=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 return async (_url,options)=>{
  const request=JSON.parse(options.body);const data=JSON.parse(request.messages[1].content);let output;
  if(request.format.properties.headings) output={headings:data.candidates.map(c=>({text:c.text,kind:fixtureKinds[name][c.text]}))};
  else output={entries:extraction.entries.filter(e=>data.sourceLines.includes(lines[e.headerLines[0]-1])).map(e=>({
   start:lines[e.headerLines[0]-1],descriptionStart:e.descriptionLines.length?lines[e.descriptionLines[0]-1]:null,
   title:e.title?.text??null,organization:e.organization?.text??null,dates:e.dates?.text??null,location:e.location?.text??null,
  }))};
  if(mutate) output=mutate(output,data,request);
  return Response.json({done:true,message:{content:JSON.stringify(output)}});
 };
}
for (const [name,work,projects,leadership] of [['unfamiliar-undated',0,3,1],['unfamiliar-career',2,0,0],['unfamiliar-prose',0,1,0],['publishing.synthetic',2,2,2]]) {
 test(`mocked section construction: ${name}`,async()=>{
  const {text,extraction}=resumeFixture(name);const events=[];
  const adapter=moduleLoader({fetch:annotatedFetch(name)})('services/profile/ollamaResumeExtractor.ts');
  const result=await adapter.extractResumeSections(text,{onProgress:e=>events.push(e)});
  const profile=buildResumeDraft(text,result.extraction).profile;
  assert.equal(profile.experiences.filter(e=>e.kind==='experience').length,work);
  assert.equal(profile.experiences.filter(e=>e.kind==='leadership').length,leadership);assert.equal(profile.projects.length,projects);
  assert.equal(JSON.stringify(profile),JSON.stringify(buildResumeDraft(text,extraction).profile));
  assert.ok(result.report.callCount<=8);assert.ok(events.length>2);
  assert.ok(!result.warnings.some(w=>w.startsWith('Partial extraction')||w.startsWith('Unprocessed section')));
 });
}
test('source checks reject invented header fields without repair or profile persistence',async()=>{
 const {text}=resumeFixture('publishing.synthetic');let calls=0;
 const adapter=moduleLoader({fetch:async(...args)=>{calls++;return annotatedFetch('publishing.synthetic',(out)=>{out.entries[0].title='Invented role';return out;})(...args);}})('services/profile/ollamaResumeExtractor.ts');
 const result=await adapter.extractResumeSections(text);
 assert.equal(calls,3);assert.equal(result.extraction.entries.length,0);
 assert.equal(result.report.sections.filter(s=>s.status==='unprocessed').length,3);
 assert.ok(result.report.failures.every(f=>['source_matching','omitted_content'].includes(f.category)));
});
test('omitted entries inside copied descriptions are flagged independently',async()=>{
 const {text}=resumeFixture('publishing.synthetic');
 const adapter=moduleLoader({fetch:annotatedFetch('publishing.synthetic',out=>{out.entries=out.entries.slice(0,1);return out;})})('services/profile/ollamaResumeExtractor.ts');
 const result=await adapter.extractResumeSections(text);
 assert.ok(result.warnings.some(w=>w.includes('Possible merged/omitted entry')));
});
test('malformed/truncated/unavailable model results leave sections visibly unprocessed',async()=>{
 const {text}=resumeFixture('publishing.synthetic');
 for(const mode of ['malformed','truncated','offline']) {
  const adapter=moduleLoader({fetch:async()=>{if(mode==='offline')throw new Error('offline');return Response.json(mode==='truncated'?{done:true,done_reason:'length',message:{content:'{}'}}:{done:true,message:{content:'{broken'}});}})('services/profile/ollamaResumeExtractor.ts');
  const result=await adapter.extractResumeSections(text);
  assert.equal(result.extraction.entries.length,0);assert.equal(result.report.callCount,3);
  assert.ok(result.warnings.some(w=>w.startsWith('Unprocessed section')));
 }
});
test('hard call cap leaves additional sections unprocessed without a repair loop',async()=>{
 const text='Candidate\nEducation\nSchool\nExpected 2028\n'+Array.from({length:10},(_,i)=>`Projects\nBuild ${i}\n• Built ${i} tests.`).join('\n')+'\nSkills\nSQL';let calls=0;
 const adapter=moduleLoader({fetch:async()=>{calls++;return Response.json({done:true,message:{content:'{"entries":[]}'}});}})('services/profile/ollamaResumeExtractor.ts');
 const result=await adapter.extractResumeSections(text);assert.equal(calls,8);assert.equal(result.report.callCount,8);
 assert.ok(result.report.failures.some(f=>f.category==='budget'));
});
test('API progress streams precede source-validated review results',async()=>{
 const {text}=resumeFixture('unfamiliar-prose');
 const route=moduleLoader({fetch:annotatedFetch('unfamiliar-prose')})('app/api/profile/extract/route.ts');
 const response=await route.POST(new Request('http://localhost/api/profile/extract',{method:'POST',headers:{Accept:'application/x-ndjson'},body:JSON.stringify({rawText:text})}));
 const items=(await response.text()).trim().split('\n').map(line=>JSON.parse(line));assert.equal(items[0].type,'progress');assert.equal(items.at(-1).type,'result');
 const service=moduleLoader({fetch:async()=>new Response(items.map(item=>JSON.stringify(item)).join('\n')+'\n',{headers:{'Content-Type':'application/x-ndjson'}})})('services/profile/resumeImportService.ts');
 const progress=[];const draft=await service.extractResumeDraft(text,message=>progress.push(message));assert.equal(draft.profile.projects[0].name,'Copper Finch');assert.ok(progress.length>2);
 assert.equal(draft.report.callCount,2);
});
test('route rejects oversized requests before calling Ollama',async()=>{
 let calls=0;const route=moduleLoader({fetch:async()=>{calls++;throw new Error();}})('app/api/profile/extract/route.ts');
 for(const [count,status]of[[40001,400],[250000,413]]){
 const response=await route.POST(new Request('http://localhost/api/profile/extract',{method:'POST',body:JSON.stringify({rawText:'x'.repeat(count)})}));assert.equal(response.status,status);
 }assert.equal(calls,0);
});
