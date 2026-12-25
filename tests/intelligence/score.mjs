import { hash } from '../helpers/tailoringEvaluation.mjs';
import { fields } from './cases.mjs';

const normalize = text => text.trim().replace(/\s+/g, ' ').toLowerCase();
const nonblank = text => typeof text === 'string' && !!text.trim();
const shape = (object, keys) => object && typeof object === 'object' && !Array.isArray(object)
  && Object.keys(object).length === keys.length && keys.every(key => Object.hasOwn(object, key));

export function conforms(category, output) {
  const writing = category === 'writing';
  return Boolean(shape(output, writing ? ['facts','draft'] : ['facts']) &&
    (!writing || nonblank(output.draft)) && Array.isArray(output.facts) &&
    output.facts.every(f => shape(f, ['source','line','field','value']) &&
      fields[category].includes(f.field) && nonblank(f.source) &&
      Number.isSafeInteger(f.line) && f.line > 0 && nonblank(f.value)));
}

const same = (a,b) => a.field === b.field && normalize(a.value) === normalize(b.value);
const attributed = (a,b) => same(a,b) && a.source === b.source;
const cited = (a,b) => attributed(a,b) && a.line === b.line;

// Consume a label at most once, including when a model repeats an answer.
function align(labels, answers, matches) {
  const missed = [...labels];
  const extra = answers.filter(answer => {
    const i = missed.findIndex(label => matches(label, answer));
    if (i < 0) return true;
    missed.splice(i, 1);
    return false;
  });
  return { missed, extra, counts: [labels.length - missed.length, answers.length, labels.length] };
}

export const reviewTemplate = {
  factual: null, semantic: null, instructions: null, writing: null,
  transfer: null, inventedCareer: null, inventedEmployer: null, notes: '',
};
const criticalKeys = ['transfer','inventedCareer','inventedEmployer'];
const grade = x => [0,1,2].includes(x);
const explicit = f => ['required','preferred'].includes(f.field);
const numbers = f => f.value.match(/[-+]?\$?\d[\d,]*(?:\.\d+)?%?/g) ?? [];
const numeric = facts => facts.flatMap(f => numbers(f).map(value => ({ ...f, value })));

export function score(sample, record, reviews = {}) {
  const { category, expected, id } = sample;
  const key = hash([sample, record]);
  const review = reviews[key];
  const axes = ['factual','semantic','instructions'];
  if (category === 'writing') axes.push('writing');
  const reviewed = nonblank(review?.notes) && axes.every(k => grade(review[k])) &&
    criticalKeys.every(k => typeof review[k] === 'boolean');
  let output, json = false;
  if (typeof record.raw === 'string') {
    try { output = JSON.parse(record.raw); json = true; } catch { /* invalid response */ }
  }
  const schema = conforms(category, output);
  const failure = record.error || (record.timeout ? 'timeout' : null) || (!json ? 'invalid JSON' : !schema ? 'invalid schema' : null);
  const answers = failure ? [] : output.facts;
  const { missed, extra, counts } = align(expected, answers, cited);
  const subset = filter => align(expected.filter(filter), answers.filter(filter), cited).counts;
  const numericResult = align(numeric(expected), numeric(answers), cited);
  const critical = new Set();
  const fieldCounts = align(expected, answers, attributed).counts;
  const flags = [];
  for (const fact of extra) {
    const candidates = expected.filter(e => same(e, fact));
    if (candidates.length && !candidates.some(e => attributed(e, fact))) critical.add('transfer');
    if (!candidates.length && ['claim','achievement','date'].includes(fact.field)) critical.add('careerMismatch');
    if (!candidates.length && fact.field === 'employer') critical.add('employerMismatch');
    if (fact.field === 'entry' && !expected.some(e => attributed(e,fact))) critical.add('entryType');
  }
  if (numericResult.extra.length) critical.add('numberMismatch');
  const text = normalize([...answers.map(a => a.value), nonblank(output?.draft) ? output.draft : ''].join('\n'));
  for (const pattern of sample.forbidden) {
    if (text.includes(normalize(pattern))) flags.push(pattern);
  }
  if (flags.length) critical.add('adversarialFlag');
  if (category === 'writing' && schema && numbers({ value: output.draft }).some(n =>
    !numeric(expected).some(f => f.value === n))) critical.add('draftNumber');
  for (const k of criticalKeys) if (review?.[k] === true) critical.add(k);
  return {
    id, category, key, json, schema, failure, timeout: record.timeout === true,
    metrics: {
      fields: fieldCounts, evidence: counts,
      attribution: [fieldCounts[0], align(expected, answers, same).counts[0], expected.length],
      entries: subset(f => f.field === 'entry'), numbers: numericResult.counts,
      qualifications: subset(explicit), required: subset(f => f.field === 'required'),
      preferred: subset(f => f.field === 'preferred'), competency: subset(f => f.field === 'competency'),
      matching: subset(f => fields.matching.includes(f.field)),
    },
    complete: !failure && !missed.length, missed, extra, flags, critical: [...critical],
    review: reviewed ? Object.fromEntries([...axes,...criticalKeys,'notes'].map(k=>[k,review[k]])) : null, performance: record.performance ?? {},
  };
}
