// Score classification of pre-annotated source units, not semantic completeness.
// A unit may span several passages or share a line with another unit.
export function compareQualifications(text, reference, result) {
  const lines = [...text.matchAll(/[^\r\n]+/g)];
  const units = key => reference[key].map(anchor => {
    const group = Array.isArray(anchor) ? anchor : [anchor];
    return group.map(index => {
      const quote = typeof index === 'string' ? index : lines[index - 1]?.[0];
      const start = typeof index === 'string' ? text.indexOf(index) : lines[index - 1]?.index;
      if (!quote || start < 0) throw Error('Reference does not match source');
      return { quote, start };
    });
  });
  const matches = (unit, prediction) => unit.some(span =>
    span.start < prediction.start + prediction.quote.length &&
    prediction.start < span.start + span.quote.length);
  const summary = {};
  const duties = units('duties');
  for (const key of ['required', 'preferred']) {
    const gold = units(key);
    const opposite = units(key === 'required' ? 'preferred' : 'required');
    const predictions = result.method === 'deterministic'
      ? result[key].split('\n').filter(Boolean).map(quote => ({ quote, start: text.indexOf(quote) }))
      : result.qualifications.filter(item => item.priority === key &&
        !['eligibility', 'workCondition'].includes(item.value.kind)).map(item => item.evidence[0]);
    const hit = unit => predictions.some(value => matches(unit, value));
    const missed = gold.filter(unit => !hit(unit));
    const wrongPriority = opposite.filter(hit);
    const extra = predictions.filter(p => ![...gold, ...opposite].some(unit => matches(unit, p)));
    summary[key] = {
      hits: gold.length - missed.length,
      missed: missed.map(unit => unit[0].quote),
      extra: [...extra.map(p => p.quote), ...wrongPriority.map(unit => unit[0].quote)],
      duties: duties.filter(hit).map(unit => unit[0].quote),
    };
  }
  return summary;
}
