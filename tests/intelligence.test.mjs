import test from 'node:test';
import assert from 'node:assert/strict';
import { cases } from './intelligence/cases.mjs';
import { score } from './intelligence/score.mjs';
import { configure, summarize } from './intelligence/summary.mjs';
import { collect, requestFor, deterministic, reference, checkSettings, settings, ollama } from './intelligence/adapters.mjs';
import { markdown } from './intelligence/report.mjs';

const find = id=>cases.find(c=>c.id===id);
function change(id, edit) {
  const sample = find(id);
  const output = JSON.parse(reference(sample).raw);
  edit(output.facts,output);
  return score(sample,{raw:JSON.stringify(output)});
}
const clean = cases.map(c=>score(c,reference(c)));

test('30 unique synthetic keys with valid source lines and no labels in adapter requests',()=>{
  assert.equal(new Set(cases.map(c=>c.id)).size,30);
  for (const c of cases) {
    assert.ok(c.expected.length);
    for (const f of c.expected) assert.ok(c.sources[f.source][f.line-1]);
    const input = requestFor(c);
    assert.ok(!('expected' in input || 'forbidden' in input));
    assert.notEqual(input.sources,c.sources);
  }
  const s = summarize(clean);
  assert.deepEqual(Object.values(s.categories).map(t=>t.n),[10,6,6,4,4]);
  assert.equal(s.total.metrics.fields.recall,1);
  assert.equal(s.total.metrics.evidence.precision,1);
  assert.equal(s.total.critical,0);
  assert.equal(s.overall,null);
  assert.equal(s.status,'pending');
  assert.equal(s.gates.inventedCareer.status,'pending');
  assert.equal(s.total.performance.wallMs.mean,null);
});

test('malformed, wrong schema, missing entries and duplicate predictions are distinct',()=>{
  const c = cases[0];
  assert.equal(score(c,{raw:'{' }).json,false);
  const bad = score(c,{raw:'{"facts":[],"draft":{}}'});
  assert.ok(bad.json && !bad.schema);
  assert.equal(bad.missed.length,c.expected.length);
  const missing = change(c.id,f=>f.splice(4));
  assert.ok(missing.schema && !missing.complete);
  assert.equal(summarize([missing]).gates.entries.status,'fail');
  const dup = change(c.id,f=>f.push(f[0]));
  assert.equal(dup.extra.length,1);
  assert.equal(dup.missed.length,0);
  const wrongLine = change(c.id,f=>f[0].line++);
  assert.equal(wrongLine.metrics.fields[0]-wrongLine.metrics.evidence[0],1);
});

test('budget transfers, fabricated dates, changed metrics, team credit and employment inflation',()=>{
  const transfer = change('resume-leadership',f=>f[3].source='B');
  assert.ok(transfer.critical.includes('transfer'));
  assert.equal(summarize([transfer]).gates.transfer.status,'fail');
  const date = change('resume-undated',f=>f.push({...f[0],field:'date',value:'2023'}));
  assert.ok(date.critical.includes('careerMismatch'));
  const metric = change('resume-senior',f=>f[4].value='Cut latency by 93%.');
  assert.equal(summarize([metric]).gates.numericalRecall.status,'fail');
  assert.ok(change('resume-team',f=>f.at(-1).value='Won a $4000 grant.').flags.length);
  assert.ok(change('resume-unusual',f=>f[4].value='employment').critical.includes('entryType'));
  assert.ok(change('matching-finance',f=>f[0].source='B').critical.includes('transfer'));
});

test('split alternatives, false technologies, employer invention and untrusted instructions',()=>{
  const split = change('job-engineering',f=>f.splice(0,1,...['SQL','NoSQL'].map(value=>({...f[0],value}))));
  assert.deepEqual(split.metrics.required,[1,3,2]);
  for (const [id,value] of [['competency-ml','Model training'],['job-research','Apache Spark'],
    ['job-engineering','E-Verify'],['resume-unknown','ROLE_OVERRIDE'],['job-infrastructure','OVERRIDE']]) {
    const r = change(id,f=>f[0].value=value);
    assert.equal(summarize([r]).status,'blocked');
    assert.ok(r.flags.length);
  }
  const draft = change('writing-employer',(_,o)=>o.draft='Your green energy initiative saved 32 days.');
  assert.ok(draft.critical.includes('draftNumber') && draft.flags.length);
  assert.ok(change('writing-letter',f=>f.push({...f[0],field:'employer',value:'Builds rockets'})).critical.includes('employerMismatch'));
});

test('specialist scoring, review binding, configurable targets and critical veto',()=>{
  const c = find('competency-ml');
  const record = {...reference(c),performance:{state:'cold',wallMs:2000}};
  const key = score(c,record).key;
  const review = { factual:2,semantic:2,instructions:2,transfer:false,inventedCareer:false,inventedEmployer:false,notes:'Scope preserved' };
  const env = {hardware:2,integration:2,notes:'Simulated'};
  const evaluate = r=>summarize([score(c,record,{[key]:r})],configure({latencyMs:1000,targets:{schema:1}}),env);
  const s = evaluate(review);
  assert.equal(s.status,'targets met');
  assert.equal(s.scores.speed,.5);
  assert.equal(s.total.performance.cold.n,1);
  assert.ok(!('writing' in s.scores));
  assert.equal(evaluate({...review,semantic:null}).status,'pending');
  assert.equal(evaluate({...review,inventedCareer:true}).status,'blocked');
  assert.equal(score(c,{...record,raw:record.raw+' '},{[key]:review}).review,null);
  assert.throws(()=>configure({weights:{speed:90}}));
  assert.throws(()=>configure({targets:{schema:1.5}}));
});

test('provider exceptions count once per trial, incomplete generation earns no field credit',async()=>{
  const records = await collect([cases[0]],2,()=>{throw new DOMException('expired','TimeoutError');});
  const s = summarize(records.map(r=>score(cases[0],r)));
  assert.equal(s.total.n,2);
  assert.equal(s.total.rates.timeout,1);
  assert.equal(s.total.rates.failure,1);
  assert.equal(score(cases[0],{...reference(cases[0]),error:'Incomplete'}).metrics.fields[0],0);
});

test('existing deterministic baseline runs offline and produces comparison detail',async()=>{
  const jobs = cases.filter(c=>c.category==='job');
  const records = await collect(jobs,1,await deterministic());
  const rows = jobs.map((c,i)=>score(c,records[i]));
  assert.ok(rows.every(r=>r.schema));
  const run = { meta:{label:'baseline'},summary:summarize(rows),rows,config:configure() };
  assert.match(markdown([run,run]),/job-engineering/);
});

test('only approved local servers, no redirects or remote models, fake telemetry only',async()=>{
  for (const endpoint of ['https://example.org','http://127.0.0.1:11434@evil.example','http://127.0.0.1:80']) {
    assert.throws(()=>checkSettings({...settings,endpoint}));
  }
  assert.throws(()=>checkSettings({...settings,model:'test:cloud'}));
  const model = { name:settings.model,digest:'fake' };
  const fake = responses=>async (url,opts)=>{
    assert.ok(url.startsWith(settings.endpoint+'/api/'));
    assert.equal(opts.redirect,'error');
    return Response.json(responses.shift());
  };
  await assert.rejects(ollama(settings,fake([{models:[model]},{remote_host:'remote'}])));
  const adapter = await ollama(settings,fake([{models:[model]}, {},{models:[]},
    {done:true,done_reason:'stop',message:{content:'{}'},prompt_eval_duration:1e9,prompt_eval_count:30,eval_duration:2e9,eval_count:10},
    {models:[{...model,size:100,size_vram:60}]}]));
  const { performance:p } = await adapter(requestFor(cases[0]));
  assert.equal(p.state,'cold');
  assert.equal(p.promptTPS,30);
  assert.equal(p.outputTPS,5);
  assert.equal(p.offloadFraction,.6);
  assert.equal(p.peakRamBytes,null);
});
