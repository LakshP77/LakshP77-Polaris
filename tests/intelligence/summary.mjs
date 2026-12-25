export const defaults = {
  weights: { factual:25, structured:20, semantic:15, instructions:10, writing:10, hardware:10, speed:5, integration:5 },
  targets: { schema:.98, entries:.95, qualificationPrecision:.95, qualificationRecall:.9,
    numericalPrecision:1, numericalRecall:1, transfer:0, inventedCareer:0, inventedEmployer:0 },
  latencyMs: 30000,
};

export function configure(options = {}) {
  const config = structuredClone(defaults);
  for (const [key, values] of Object.entries(options)) {
    if (key === 'latencyMs' && Number.isFinite(values) && values > 0) config[key] = values;
    else {
      if (!['weights','targets'].includes(key) || !values || typeof values !== 'object') throw Error('Invalid option '+key);
      for (const [k,v] of Object.entries(values)) {
        const count = ['transfer','inventedCareer','inventedEmployer'].includes(k);
        if (!Object.hasOwn(config[key], k) || !Number.isFinite(v) || v < 0 ||
          (key === 'targets' && (count ? !Number.isInteger(v) : v > 1))) throw Error('Invalid '+k);
        config[key][k] = v;
      }
    }
  }
  if (Object.values(config.weights).reduce((a,b)=>a+b,0) !== 100) throw Error('Weights must total 100');
  return config;
}

const ratio = (n,d) => d ? n/d : null;
const mean = values => values.length && values.every(Number.isFinite)
  ? values.reduce((a,b)=>a+b,0)/values.length : null;

export function aggregate(rows) {
  const n = rows.length;
  const metrics = {};
  for (const key of Object.keys(rows[0].metrics)) {
    const [hits, predicted, expected] = [0,1,2].map(i => rows.reduce((a,r)=>a+r.metrics[key][i],0));
    metrics[key] = { hits, predicted, expected, precision:ratio(hits,predicted), recall:ratio(hits,expected) };
  }
  const performance = {};
  for (const name of ['cold','warm','wallMs','loadMs','promptTPS','outputTPS','residentBytes','vramBytes','peakRamBytes','offloadFraction']) {
    const latency = ['cold','warm'].includes(name);
    const values = rows.filter(r => !r.failure && (!latency || r.performance.state === name))
      .map(r=>r.performance[latency ? 'wallMs' : name]).filter(v=>Number.isFinite(v) && v >= 0);
    performance[name] = { n:values.length, mean:mean(values), max:values.length ? Math.max(...values) : null };
  }
  const rates = {};
  for (const key of ['json','schema','complete','failure','timeout','review']) rates[key] = rows.filter(r=>r[key]).length/n;
  return { n, distinct:new Set(rows.map(r=>r.id)).size, rates, metrics, performance,
    unmatched:rows.reduce((n,r)=>n+r.extra.length,0), critical:rows.filter(r=>r.critical.length).length };
}

export function summarize(rows, config = defaults, environment = {}) {
  if (!rows.length) throw Error('Empty benchmark');
  const total = aggregate(rows);
  const { rates, metrics:m, performance:p, n } = total;
  const categories = Object.fromEntries([...new Set(rows.map(r=>r.category))]
    .map(k=>[k,aggregate(rows.filter(r=>r.category === k))]));
  const human = (k, subset=rows) => mean(subset.map(r=>r.review ? r.review[k]/2 : null));
  const operational = k => environment.notes?.trim() && [0,1,2].includes(environment[k]) ? environment[k]/2 : null;
  const scores = {
    factual:mean([human('factual'),m.evidence.precision]),
    structured:mean([rates.schema,m.fields.precision,m.fields.recall]),
    semantic:human('semantic'), instructions:mean([rates.json,human('instructions')]),
    hardware:operational('hardware'), integration:operational('integration'),
    speed:p.wallMs.n === n ? Math.min(1,config.latencyMs / Math.max(1,p.wallMs.mean)) : null,
  };
  if (categories.writing) scores.writing = human('writing',rows.filter(r=>r.category === 'writing'));
  const active = Object.keys(scores).filter(k=>config.weights[k]);
  const weight = active.reduce((a,k)=>a+config.weights[k],0);
  const overall = weight && active.every(k=>scores[k] !== null)
    ? active.reduce((a,k)=>a+scores[k]*config.weights[k],0)/weight : null;
  const observed = { schema:rates.schema };
  if (categories.resume) observed.entries = categories.resume.metrics.entries.recall;
  if (categories.job) {
    observed.qualificationPrecision = m.qualifications.precision;
    observed.qualificationRecall = m.qualifications.recall;
  }
  if (m.numbers.expected || m.numbers.predicted) {
    observed.numericalPrecision = m.numbers.precision;
    observed.numericalRecall = m.numbers.recall;
  }
  const limits = ['transfer','inventedCareer','inventedEmployer'];
  for (const k of limits) {
    const count = rows.filter(r=>r.critical.includes(k)).length;
    observed[k] = count || rates.review === 1 ? count : null;
  }
  const gates = {};
  for (const [k,v] of Object.entries(observed)) {
    const target = config.targets[k];
    gates[k] = { observed:v, target, status:v === null ? 'pending' :
      (limits.includes(k) ? v <= target : v >= target) ? 'pass' : 'fail' };
  }
  const failed = rows.some(r=>r.critical.some(k=>!limits.includes(k))) || rates.failure || Object.values(gates).some(g=>g.status === 'fail') ||
    rows.some(r=>r.review && Object.values(r.review).includes(0)) || scores.hardware === 0 || scores.integration === 0;
  const status = failed ? 'blocked' : rates.review < 1 || overall === null ||
    Object.values(gates).some(g=>g.status === 'pending') ? 'pending' : 'targets met';
  return { status, overall, scores, gates, total, categories };
}
