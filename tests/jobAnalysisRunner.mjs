// Explicit local development command. No inference on import by the test suite.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { moduleLoader } from './helpers/loadTs.mjs';
import { compareQualifications } from './helpers/jobAnalysisEvaluation.mjs';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { live: { type: 'boolean' }, suite: { type: 'boolean' } },
});
if (positionals.length !== 1) {
  throw Error('node tests/jobAnalysisRunner.mjs [--live] [--suite] <posting.txt | suite-directory>');
}

const { analyzeJob, deterministicFallback } = moduleLoader()('services/opportunities/jobAnalysisService.ts');
const controller = new AbortController();
process.once('SIGINT', () => controller.abort());
const cases = values.suite
  ? JSON.parse(fs.readFileSync('tests/fixtures/jobAnalysis.live.json', 'utf8'))
  : { posting: null };

for (const [name, reference] of Object.entries(cases)) {
  if (controller.signal.aborted) break;
  const path = reference ? positionals[0] + '/' + name + '.txt' : positionals[0];
  const source = reference?.source ?? fs.readFileSync(path, 'utf8');
  if (reference?.sha256 && createHash('sha256').update(source).digest('hex') !== reference.sha256) {
    throw Error('Changed source for ' + name + '. Update the reference annotations before scoring.');
  }
  const fallback = deterministicFallback(source);
  const output = { name, fallback };
  if (reference) output.baselineReview = compareQualifications(source, reference, fallback);
  if (values.live) {
    const result = await analyzeJob(source, controller.signal);
    output.ollama = result;
    if (result.status !== 'review-required') process.exitCode = 1;
    if (reference && result.analysis) {
      output.modelReview = compareQualifications(source, reference, result.analysis);
    }
  }
  console.log(JSON.stringify(output));
}
