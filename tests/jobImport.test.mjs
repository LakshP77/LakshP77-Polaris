import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moduleLoader } from './helpers/loadTs.mjs';

const { greenhousePath, publicIPv4 } = moduleLoader({ URL })('services/opportunities/jobSource.ts');
const { extractQualifications, skillsIn, explicitDeadline } = moduleLoader()('services/opportunities/jobExtraction.ts');

test('only approved job paths contribute to the fixed API request', () => {
  const source = 'https://job-boards.greenhouse.io';
  assert.equal(greenhousePath(source + '/example/jobs/123?ref=ad'), '/v1/boards/example/jobs/123');
  for (const host of ['http://boards.greenhouse.io', 'https://localhost', 'https://[::1]', 'https://127.1',
    source + '.example.org', source + '@example.org', source + ':8080', 'https://user@boards.greenhouse.io']) {
    assert.throws(() => greenhousePath(host + '/example/jobs/123'));
  }
  assert.throws(() => greenhousePath(source + '/example%2fadmin/jobs/123'));
  for (const ip of ['0.0.0.0', '10.1.1.1', '127.0.0.1', '100.64.1.2', '192.168.1.1', '172.31.1.1',
    '169.254.169.254', '198.18.1.1', '224.1.1.1', '::1', '::ffff:127.0.0.1']) assert.equal(publicIPv4(ip), false);
  assert.equal(publicIPv4('8.8.8.8'), true);
});

test('connection lookup blocks private answers and redirects never cause another request', async () => {
  for (const ip of ['127.0.0.1', '8.8.8.8']) {
    let calls = 0;
    let blocked;
    const load = moduleLoader({ URL }, {
      'node:dns': { lookup: (_, options, done) => done(null, ip) },
      'node:https': { get(options, receive) {
        calls++;
        options.lookup(options.hostname, {}, error => { blocked = Boolean(error); });
        if (blocked) throw new Error('blocked');
        receive({ statusCode: 302, headers: { location: 'http://localhost/' }, on() {}, destroy() {} });
        return { on() {} };
      } },
    });
    const { POST } = load('app/api/opportunities/import/route.ts');
    const response = await POST(new Request('http://localhost/', {
      method: 'POST', body: JSON.stringify({ url: 'https://boards.greenhouse.io/example/jobs/123' }),
    }));
    assert.equal(response.status, 502);
    assert.equal(blocked, ip === '127.0.0.1');
    assert.equal(calls, 1);
  }
});

test('qualification lines retain their wording and do not become confirmed skills', () => {
  const groups = extractQualifications('Build with Git.\nRequirements:\n• SQL or Python\nAWS preferred\nNice to have:\nC++\nBenefits:\nExcel');
  assert.equal(groups.required, '• SQL or Python');
  assert.equal(groups.preferred, 'AWS preferred\nC++');
  assert.equal(groups.keywords, 'Git'); // Excel occurs only under Benefits.
  assert.equal(skillsIn(groups.required).join(','), 'Python,SQL');
  assert.equal(skillsIn(groups.preferred).join(','), 'C++,AWS');
  assert.equal(groups.requiredSkills, undefined);
  assert.equal(explicitDeadline('2026-12-10 posted'), '');
  assert.equal(explicitDeadline('Apply by January 12, 2027'), '2027-01-12');
  assert.equal(explicitDeadline('Deadline: 2027-02-30'), '');
  assert.equal(explicitDeadline('', '2027-01-07T22:30:00-08:00'), '2027-01-07');
});

test('qualification sections end before employer disclosures and eligibility stays out of skills', () => {
  const groups = extractQualifications([
    'Responsibilities', 'Build dashboards with Tableau.',
    'Minimum Qualifications', '• SQL and Python',
    'Applicants must be authorized to work in the US.',
    'What You’ll Need:', '• Experience with Git',
    'Nice to Have', '• Docker',
    'Benefits', 'Excel training is required for reimbursement.',
    'E-Verify Statement: The employer is required to share Form I-9 data.',
    'Our Workday system uses AI.', 'EEO: AWS and Azure are mentioned here.',
  ].join('\n'));
  assert.equal(groups.required, '• SQL and Python\n• Experience with Git');
  assert.equal(groups.preferred, '• Docker');
  assert.equal(groups.eligibility, 'Applicants must be authorized to work in the US.');
  assert.equal(groups.keywords, 'Tableau');
});

test('internship qualifications survive without inventing preferences or employer requirements', () => {
  const groups = extractQualifications([
    'What You Will Leverage in this Internship:', '•Technical background', 'HTML and JavaScript',
    '•Team player with a spark', '## How We Work Together', 'Leadership and communication',
    'Work Schedule: 20 hours per week', 'Equal Opportunity Statement:', 'We value collaboration.',
    'The employer is required to give notice under E-Verify.',
  ].join('\n'));
  assert.equal(groups.required.split('\n').length, 3);
  assert.equal(skillsIn(groups.required).join(','), 'JavaScript,HTML');
  assert.equal(groups.preferred, '');
  assert.equal(groups.keywords, '');
  assert.equal(groups.eligibility, 'Work Schedule: 20 hours per week');
});
