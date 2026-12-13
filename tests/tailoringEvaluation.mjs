// Diagnosis only. Default replay has no network/model calls. Explicit generation
// is loopback-only and refuses models that are not already installed locally.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';
import { moduleLoader } from './helpers/loadTs.mjs';
import { hash, evaluateRun, reviewTemplate, sourceCatalog, summarizeResults } from './helpers/tailoringEvaluation.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  suite: { type: 'string', default: 'tmp/resume-intelligence/tailoring-eval/suite.json' },
  profile: { type: 'string', default: 'tmp/resume-intelligence/pdf-manual-review-results.json' },
  artifact: { type: 'string', multiple: true },
  model: { type: 'string' }, repetitions: { type: 'string', default: '5' },
} });
const mode = positionals[0] ?? 'replay';
const load = moduleLoader();
const root = path.dirname(values.suite);
const baseURL = 'http://127.0.0.1:11434';
const alternative = 'qwen2.5:7b-instruct-q4_K_M';
const watched = ['services/tailoring/promptBuilder.ts', 'services/tailoring/tailoringValidation.ts',
  'services/tailoring/tailoringContextBuilder.ts', 'services/tailoring/tailoringConfig.ts'];
const fingerprints = () => Object.fromEntries(watched.map(file => [file, hash(fs.readFileSync(file, 'utf8'))]));
const before = fingerprints();
const writeNew = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2), { flag: 'wx' });
};
const readJSON = file => JSON.parse(fs.readFileSync(file, 'utf8'));
async function localJSON(endpoint) {
  // Only metadata endpoints and already-installed model generation are permitted.
  assert.ok(['/api/tags', '/api/version', '/api/ps'].includes(endpoint));
  const response = await fetch(baseURL + endpoint, { signal: AbortSignal.timeout(5000), redirect: 'error' });
  if (!response.ok) throw new Error(`Local metadata ${endpoint}: ${response.status}`);
  return response.json();
}
function readSuite() {
  const suite = readJSON(values.suite);
  const { suiteSha256, ...contents } = suite;
  assert.equal(hash(contents), suiteSha256, 'Frozen suite was edited; create a new suite instead');
  return suite;
}

if (mode === 'prepare') {
  if (fs.existsSync(values.suite)) throw new Error('Suite already exists; do not overwrite a frozen comparison');
  const stored = fs.readFileSync(values.profile, 'utf8');
  const saved = JSON.parse(stored).savedProfile;
  assert.ok(saved?.projects?.some(entry => entry.name === 'Polaris'), 'Corrected saved profile is required');
  const profile = structuredClone(saved);
  delete profile.resumeImport;
  profile.interests = [...load('data/mockProfile.ts').mockCareerProfile.interests];
  const baseline = load('services/tailoring/tailoringConfig.ts').OLLAMA_MODEL;
  assert.equal(baseline, 'gemma3:4b', 'Do not silently replace the current baseline');
  const [tags, version, running] = await Promise.all([localJSON('/api/tags'), localJSON('/api/version'), localJSON('/api/ps')]);
  const installed = tags.models.find(model => model.name === baseline);
  assert.ok(installed?.digest, 'Baseline must already be installed');
  const cases = [];
  for (const company of ['Amazon', 'Microsoft']) {
    const opportunity = load('data/mockOpportunities.ts').mockOpportunities.find(item => item.company === company);
    const context = load('services/tailoring/tailoringContextBuilder.ts').buildTailoringContext(profile, opportunity);
    let request;
    const capture = moduleLoader({ fetch: async (url, options) => {
      assert.equal(url, baseURL + '/api/chat');
      request = JSON.parse(options.body);
      return Response.json({ message: { content: JSON.stringify({ resume: { skills: [], experiences: [], projects: [] }, coverLetter: { body: 'Evaluation request capture' } }) } });
    } });
    await capture('services/tailoring/ollamaTailoringProvider.ts').ollamaTailoringProvider.generate(context);
    assert.equal(request.model, baseline);
    cases.push({ id: company === 'Amazon' ? 'amazon-swe' : 'microsoft-pm', company, context, request,
      promptSha256: hash(request.messages), sources: sourceCatalog(context) });
  }
  const suite = { version: 1, createdAt: new Date().toISOString(), profileSource: values.profile,
    profileSourceSha256: hash(stored), profileSha256: hash(profile), profile,
    preferences: 'Same prior authorized comparison: fixture interests restored in memory; all other corrected saved fields retained; import metadata excluded.',
    baseline: installed, proposedAlternative: alternative, ollamaVersion: version.version, runningAtPreparation: running,
    producerFiles: before, cases,
    protocol: { temperature: 0.2, outputTokens: 1800, timeoutMs: 180000, comparisonContextTokens: 4096,
      seeds: [101, 202, 303, 404, 505], repetitionsPerRole: 5,
      note: 'Comparison-only seed and 4096-context controls are explicit. Production defaults/prompts are unchanged. Historical runs did not pin these and cannot be pooled into this controlled comparison.' },
  };
  suite.suiteSha256 = hash(suite);
  writeNew(values.suite, suite);
  assert.equal(hash(fs.readFileSync(values.profile, 'utf8')), hash(stored));
  console.log(`Frozen suite: ${values.suite}; baseline ${baseline}; no inference or download performed.`);
} else if (mode === 'replay') {
  const suite = readSuite();
  const historical = 'tmp/resume-intelligence';
  const files = values.artifact ?? [
    ...fs.readdirSync(historical).filter(file => /^tailoring-\d.*\.json$/.test(file)).map(file => path.join(historical, file)),
    ...(fs.existsSync(path.join(root, 'runs')) ? fs.readdirSync(path.join(root, 'runs')).filter(file => file.endsWith('.json')).map(file => path.join(root, 'runs', file)) : []),
  ];
  const results = [];
  const production = load('services/tailoring/tailoringValidation.ts');
  for (const file of files) {
    const artifact = readJSON(file);
    for (let index = 0; index < artifact.runs.length; index++) {
      const run = artifact.runs[index];
      const sampleId = `${path.basename(file, '.json')}:${index}:${run.company}`;
      const caseInput = suite.cases.find(item => item.company === run.company);
      if (!caseInput) throw new Error(`Unknown company in ${file}`);
      // Do not pool different source profiles/opportunities into the same diagnosis.
      assert.equal(hash(run.context), hash(caseInput.context), `Context drift in ${sampleId}`);
      const content = run.rawResponse?.message?.content;
      const reviewPath = path.join(root, 'reviews', `${hash(sampleId).slice(0, 16)}.json`);
      if (content !== undefined && !fs.existsSync(reviewPath)) writeNew(reviewPath, reviewTemplate(sampleId, content, run.context));
      let productionIssues = [];
      try { productionIssues = production.getGeneratedTailoringOutputIssues(JSON.parse(content), run.context); } catch { /* Independent parse measurement below retains the error. */ }
      const result = evaluateRun(run, sampleId, fs.existsSync(reviewPath) ? readJSON(reviewPath) : undefined, productionIssues);
      const requestConfig = structuredClone(run.requests?.[0]?.body ?? {});
      delete requestConfig.model;
      delete requestConfig.messages;
      if (requestConfig.options) delete requestConfig.options.seed;
      results.push({ ...result, artifact: file, reviewPath: content === undefined ? null : reviewPath,
        requestConfigSha256: hash(requestConfig), modelDigestAtGeneration: artifact.model?.digest ?? artifact.baselineDigestVerifiedAtGeneration ?? null,
        controlledSuiteRun: artifact.suiteSha256 === suite.suiteSha256,
        frozenPromptMatches: hash(run.requests?.[0]?.body?.messages ?? []) === caseInput.promptSha256,
        baselineDigestVerifiedAtGeneration: artifact.baselineDigestVerifiedAtGeneration ?? null,
      });
    }
  }
  const report = { version: 1, suiteSha256: suite.suiteSha256, generatedAt: new Date().toISOString(),
    evaluatorFiles: Object.fromEntries(['tests/tailoringEvaluation.mjs', 'tests/helpers/tailoringEvaluation.mjs'].map(file => [file, hash(fs.readFileSync(file, 'utf8'))])),
    productionDiagnosticCode: fingerprints(), results, groups: summarizeResults(results),
    summary: { attempts: results.length, jsonContractPasses: results.filter(result => result.structure.status === 'pass').length,
      allowedReferencePasses: results.filter(result => result.sourceIdsAndSkills.status === 'pass').length,
      timeouts: results.filter(result => result.duration.status === 'timeout-censored').length,
      reviewed: results.filter(result => result.unsupportedClaims.status === 'reviewed').length,
      note: 'Historical samples have different prompt hashes and unknown warm/cold state. Do not report an aggregate model-quality rate or timing winner from them. Pending reviews are not passes.' },
  };
  fs.writeFileSync(path.join(root, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report.summary, null, 2));
  console.log(`Report: ${path.join(root, 'report.json')}; per-sample review files contain separate factual/writing rubrics.`);
} else if (mode === 'generate') {
  const suite = readSuite();
  const model = values.model ?? suite.baseline.name;
  if (![suite.baseline.name, suite.proposedAlternative].includes(model)) throw new Error('Only the frozen baseline or proposed comparison model is allowed');
  const repetitions = Number(values.repetitions);
  if (!Number.isInteger(repetitions) || repetitions < 1 || repetitions > suite.protocol.seeds.length) throw new Error('Use 1-5 repetitions per role');
  const tags = await localJSON('/api/tags');
  const installed = tags.models.find(item => item.name === model);
  if (!installed || installed.size <= 0 || installed.details?.format !== 'gguf' || installed.remote_host || installed.remote_model) throw new Error('Model is not an installed local GGUF; no pull/cloud fallback is permitted');
  if (model === suite.baseline.name && installed.digest !== suite.baseline.digest) throw new Error('Baseline digest changed; do not silently compare different weights');
  const version = await localJSON('/api/version');
  const artifact = { suiteSha256: suite.suiteSha256, startedAt: new Date().toISOString(), model: installed,
    baselineDigestVerifiedAtGeneration: model === suite.baseline.name ? installed.digest : null,
    ollamaVersion: version.version, runs: [] };
  const filename = path.join(root, 'runs', `eval-${Date.now()}-${model.replace(/[^a-z0-9-]/gi, '_')}.json`);
  writeNew(filename, artifact);
  for (let repetition = 0; repetition < repetitions; repetition++) {
    const cases = repetition % 2 ? [...suite.cases].reverse() : suite.cases;
    for (const item of cases) {
      const request = structuredClone(item.request);
      request.model = model;
      request.options = { ...request.options, seed: suite.protocol.seeds[repetition], num_ctx: suite.protocol.comparisonContextTokens };
      const run = { company: item.company, repetition, seed: request.options.seed, context: item.context,
        requests: [{ url: baseURL + '/api/chat', body: request }], psBefore: await localJSON('/api/ps'), startedAt: new Date().toISOString() };
      artifact.runs.push(run);
      fs.writeFileSync(filename, JSON.stringify(artifact, null, 2));
      const started = performance.now();
      try {
        const response = await fetch(baseURL + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(request), signal: AbortSignal.timeout(suite.protocol.timeoutMs), redirect: 'error' });
        run.rawResponse = await response.json();
        run.httpStatus = response.status;
        if (!response.ok) run.error = `Local generation HTTP ${response.status}`;
      } catch (error) { run.error = `${error.name}: ${error.message}`; }
      run.wallMs = performance.now() - started;
      run.finishedAt = new Date().toISOString();
      run.psAfter = await localJSON('/api/ps').catch(error => ({ error: error.message }));
      fs.writeFileSync(filename, JSON.stringify(artifact, null, 2));
      console.log(`${model} / ${item.company} / seed ${run.seed}: ${(run.wallMs / 1000).toFixed(1)}s ${run.error ?? run.rawResponse?.done_reason ?? 'complete'}`);
    }
  }
  console.log(`Raw outputs retained without production heuristic filtering: ${filename}. Run replay and complete reviews.`);
} else throw new Error('Modes: prepare | replay (default, offline) | generate (explicit opt-in)');

assert.deepEqual(fingerprints(), before, 'Evaluation must not change production prompts, validators, context builder or default model');
