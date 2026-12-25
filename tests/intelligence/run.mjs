import { existsSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { hash } from '../helpers/tailoringEvaluation.mjs';
import { cases, fields, instructions, vocabulary } from './cases.mjs';
import { settings, collect, deterministic, reference, ollama } from './adapters.mjs';
import { score } from './score.mjs';
import { configure, summarize } from './summary.mjs';
import { writeReports } from './report.mjs';

const keys = ['mode','categories','repeat','input','config','reviews','compare','tag',...Object.keys(settings)];
const { values:args } = parseArgs({ options:Object.fromEntries(keys.map(k=>[k,{ type:'string' }])) });
const read = path => JSON.parse(readFileSync(path,'utf8'));
const mode = args.mode ?? 'reference';
if (!['reference','deterministic','ollama','replay'].includes(mode)) throw Error('Unknown mode');
if (mode !== 'ollama' && Object.keys(settings).some(k=>k in args)) throw Error('Model settings require --mode ollama');
if ((mode === 'replay') !== Boolean(args.input)) throw Error('Use --input only and always with replay');
const input = args.input ? read(args.input) : null;
const config = configure(args.config ? read(args.config) : input?.config);
const dataset = hash({ cases,fields,instructions,vocabulary });
if (mode === 'replay' && input?.meta?.dataset !== dataset) throw Error('Dataset mismatch');
const categories = args.categories?.split(',') ?? input?.meta.categories ??
  (mode === 'deterministic' ? ['job'] : Object.keys(fields));
if (!Array.isArray(categories) || !categories.length || categories.some(k=>!Object.hasOwn(fields,k) || (mode === 'deterministic' && k !== 'job'))) throw Error('Unsupported category');
const samples = cases.filter(c=>categories.includes(c.category));
const repeat = Number(args.repeat ?? input?.meta.repeat ?? 1);
if (!Number.isSafeInteger(repeat) || repeat < 1 || repeat > 100) throw Error('Repeat must be 1–100');
const tag = args.tag ?? mode+'-'+Date.now();
if (!/^[a-z0-9_-]+$/i.test(tag)) throw Error('Unsafe report tag');
const path = 'tmp/resume-intelligence/benchmark/'+tag;
if (existsSync(path)) throw Error('Report directory already exists. Choose another --tag');
const other = args.compare ? args.compare.split(',').map(read) : [];
const options = Object.fromEntries(Object.entries(settings).map(([k,v])=>[k,typeof v === 'number' ? Number(args[k] ?? v) : args[k] ?? v]));
const meta = input?.meta ?? { dataset, categories, repeat, label:mode === 'ollama' ?
  [options.model,options.backend,options.device].join(' / ') : mode, mode, settings:mode === 'ollama' ? options : null };
let records;
if (input) {
  if (repeat !== meta.repeat || String(categories)!==String(meta.categories)) throw Error('Replay must preserve recorded scope');
  const byId = new Map(input.records.map(r=>[r.id+'/'+r.trial,r]));
  for (const r of input.records) {
    if (!Number.isSafeInteger(r.trial) || typeof r.id !== 'string' ||
        (r.timeout !== undefined && typeof r.timeout !== 'boolean') ||
        (r.error != null && typeof r.error !== 'string')) throw Error('Invalid replay record');
  }
  if (byId.size !== input.records.length) throw Error('Duplicate trial');
  records = Array.from({length:repeat},(_,i)=>samples.map(({id})=>{
    const key = id+'/'+(i+1);
    const record = byId.get(key);
    byId.delete(key);
    return record ?? { id, trial:i+1, error:'Missing replay record' };
  })).flat();
  if (byId.size) throw Error('Unexpected replay record');
} else {
  const adapter = mode === 'reference' ? ({id})=>reference(samples.find(c=>c.id===id)) :
    mode === 'deterministic' ? await deterministic() : await ollama(options);
  records = await collect(samples,repeat,adapter);
}
const run = hash([meta,records]);
const reviews = args.reviews ? read(args.reviews) : null;
if (reviews && reviews.run !== run) throw Error('Review belongs to another run');
const environment = reviews?.environment ?? { hardware:null,integration:null,notes:'' };
const rows = records.map(record=>({ trial:record.trial,
  ...score(samples.find(c=>c.id===record.id),record,reviews?.cases) }));
const summary = summarize(rows,config,environment);
writeReports(path,{ run,meta,config,environment,records,rows,summary },other);
console.log(path,summary.status,summary.total.rates);
