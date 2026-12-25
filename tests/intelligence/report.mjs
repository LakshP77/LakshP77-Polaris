import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { reviewTemplate } from './score.mjs';

const pct = x => Number.isFinite(x) ? (x*100).toFixed(1)+'%' : '—';
const safe = x => String(x).replace(/[|<>\r\n]/g,' ');
const display = facts => facts.map(f=>safe(f.source+':'+f.line+' '+f.field+' = '+f.value)).join(', ') || '—';

export function markdown(runs) {
  const lines = ['# Local intelligence comparison','',
    'Compare only identical task scopes, labels and settings. Reference runs check scoring only. A dash means unavailable or outside scope. All rates include repeated attempts.',
    '', '| Run | Tasks | Distinct cases / attempts | Decision | Weighted | Critical cases | Failures | Timeouts | Reviewed |',
    '|---|---|---|---|---|---|---|---|---|'];
  for (const { meta, summary:s } of runs) {
    const t = s.total;
    lines.push(['',safe(meta.label),Object.keys(s.categories).join(', '),t.distinct+' / '+t.n,s.status,pct(s.overall),
      t.critical,pct(t.rates.failure),pct(t.rates.timeout),pct(t.rates.review),''].join('|'));
  }
  for (const { meta, summary:s, rows, config } of runs) {
    lines.push('', '## '+safe(meta.label),'', 'Dataset '+meta.dataset, '',
      ...(meta.settings ? [Object.entries(meta.settings).map(([k,v])=>safe(k+' '+v)).join(', '),''] : []),
      'Weighted dimensions — '+Object.entries(s.scores).map(([k,v])=>k+' ('+config.weights[k]+') '+pct(v)).join(', '),'',
      '| Target | Observed | Limit | Result |','|---|---|---|---|');
    for (const [k,g] of Object.entries(s.gates)) lines.push('|'+[k,g.observed ?? '—',g.target,g.status].join('|')+'|');
    for (const [task,t] of Object.entries({ total:s.total,...s.categories })) {
      lines.push('', '### '+task+' ('+t.n+')','',Object.entries(t.rates).map(([k,v])=>k+' '+pct(v)).join(', '),'',
        '| Metric | Hits | Returned | Expected | Precision | Recall |','|---|---|---|---|---|---|');
      for (const [k,m] of Object.entries(t.metrics)) {
        if (m.predicted || m.expected) lines.push('|'+[k,m.hits,m.predicted,m.expected,pct(m.precision),pct(m.recall)].join('|')+'|');
      }
      lines.push('', 'Performance means (measured attempts) — '+Object.entries(t.performance)
        .map(([k,v])=>k+' '+(v.n ? v.mean.toFixed(3)+' ('+v.n+')' : '—')).join(', '));
    }
    lines.push('', 'Resident and GPU bytes are snapshots. Offload is the reported GPU byte share. Peak RAM and layer counts cannot be inferred. Failed attempts excluded from timing means.',
      '', '### Case review','', '| Case | Result / alerts | Missed | Unmatched (verify manually) | Review |',
      '|---|---|---|---|---|');
    for (const r of rows) lines.push('|'+[r.id+' #'+r.trial,
      safe([r.failure,...r.critical,...r.flags].filter(Boolean).join(', ') || (r.complete ? 'covered' : 'incomplete')),
      display(r.missed),display(r.extra),safe(r.review ? Object.entries(r.review).map(([k,v])=>k+' '+v).join(', ') : 'pending')].join('|')+'|');
  }
  return lines.join('\n')+'\n';
}

export function writeReports(path, result, other = []) {
  mkdirSync(join(path,'..'),{recursive:true});
  mkdirSync(path);
  const write = (name,content) => writeFileSync(join(path,name),content);
  const json = v => JSON.stringify(v,null,2)+'\n';
  write('results.json',json(result));
  write('report.md',markdown([...other,result]));
  write('reviews.json',json({ run:result.run, environment:result.environment,
    cases:Object.fromEntries(result.rows.map(r=>[r.key,{ id:r.id,trial:r.trial,...(r.review ?? reviewTemplate) }])) }));
  const table = result.rows.map(r=>({
    id:r.id, trial:r.trial, category:r.category, json:r.json, schema:r.schema, complete:r.complete,
    failure:r.failure, timeout:r.timeout, critical:r.critical.join(';'), flags:r.flags.join(';'),
    missed:display(r.missed), unmatched:display(r.extra), review:r.review?.notes ?? 'pending',
    ...Object.fromEntries(Object.entries(r.metrics).flatMap(([k,values])=>
      values.map((v,i)=>[k+['Hits','Returned','Expected'][i],v]))),
    ...r.performance,
  }));
  const columns = [...new Set(table.flatMap(Object.keys))];
  const csv = v => '"'+String(v ?? '').replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"';
  write('cases.csv',[columns,...table.map(row=>columns.map(k=>row[k]))].map(row=>row.map(csv).join(',')).join('\n')+'\n');
}
