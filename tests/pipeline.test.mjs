import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yasi-'));
process.env.YASI_TODAY = '2027-03-15';
process.env.YASI_DATA_DIR = path.join(tmp, 'data');
const { findDuplicates, incidentPath, loadIncidents, nextId, save, validate } = await import('../scripts/lib.mjs');
const { buildFromIssue, comment } = await import('../scripts/issue.mjs');
const { draft, relevant } = await import('../scripts/collect-sec.mjs');
const { check } = await import('../scripts/schema.mjs');
const { html, jsonScript } = await import('../site/html.mjs');
const { forms, render } = await import('../scripts/make-forms.mjs');

const base = (over = {}) => ({
  id: 'YASI-2027-0001', title: 'Example Co loses data', victim: 'Example Co', countries: ['PT', 'ES'],
  industry: 'retail', type: 'data-breach', status: 'confirmed',
  dates: { occurred: '2027-01', disclosed: '2027-01-20' }, records_affected: 1200,
  summary: 'Example Co said "customer" data was copied, including names.',
  sources: [{ url: 'https://example.com/notice', publisher: 'Example Co' }], added: '2027-01-21', ...over,
});

// Renders answers the way GitHub renders an issue form.
const fill = (file, answers) => forms[file].body.filter((f) => f.type !== 'markdown').map((f) => {
  const value = f.type === 'checkboxes'
    ? f.attributes.options.map((o) => `- [${answers.untick ? ' ' : 'X'}] ${o.label}`).join('\n')
    : answers[f.id] ?? '_No response_';
  return `### ${f.attributes.label}\n\n${value}`;
}).join('\n\n');
const answers = {
  victim: 'Hospital Exemplo', title: 'Hospital Exemplo hit by ransomware', countries: 'Portugal, uk', industry: 'Healthcare',
  type: 'Ransomware', status: 'Confirmed', disclosed: '2027-02-03', occurred: '2027-02', records_affected: '12,500',
  summary: 'The hospital cancelled appointments after its systems were encrypted.', sources: 'https://example.org/a\n- https://example.org/b',
};

test('a complete incident is valid', () => assert.deepEqual(validate(base()), []));

test('bad incidents are rejected', () => {
  const bad = {
    'future date': { dates: { disclosed: '2027-03-16' } },
    'impossible date': { dates: { occurred: '2027-02-30', disclosed: '2027-03-01' } },
    'before 2027': { id: 'YASI-2026-0001', dates: { disclosed: '2026-12-31' } },
    'occurred after disclosed': { dates: { occurred: '2027-02', disclosed: '2027-01-20' } },
    'id year': { id: 'YASI-2028-0001' },
    'unknown country': { countries: ['QQ'] },
    'spreadsheet formula': { victim: '=HYPERLINK("https://example.com")' },
    'script link': { sources: [{ url: 'javascript:alert(1)', publisher: 'Nobody' }] },
    'leak site': { sources: [{ url: 'http://abc.onion/x', publisher: 'Nobody' }] },
    'personal data': { summary: 'Contact someone at person@example.com for the data.' },
    'no sources': { sources: [] },
    'extra field': { extra: true },
    'unknown type': { type: 'hack' },
    'wrong value type': { records_affected: '12' },
    'country twice': { countries: ['PT', 'PT'] },
    'summary too short': { summary: 'Short.' },
    'source without publisher': { sources: [{ url: 'https://example.com' }] },
  };
  for (const [name, over] of Object.entries(bad)) assert.notEqual(validate(base(over)).length, 0, name);
});

test('missing fields and unsupported schema rules are caught', () => {
  assert.ok(validate({}).includes('incident is missing victim'));
  assert.throws(() => check('x', { type: 'string', enum: ['x'] }), /not supported/);
});

test('the site escapes everything it shows', () => {
  assert.equal(String(html`<p title="${'"><b>'}">${['<script>', html`<i>${'&'}</i>`, false]}</p>`), '<p title="&quot;&gt;&lt;b&gt;">&lt;script&gt;<i>&amp;</i></p>');
  assert.ok(!String(jsonScript({ a: '</script>' })).includes('</script>'));
});

test('ids skip data and pull request branches', () => {
  assert.equal(nextId(2027, []), 'YASI-2027-0001');
  assert.equal(nextId(2027, [base()], ['incident/YASI-2027-0007-issue-3-1', 'incident/YASI-2028-0050-issue-4-1']), 'YASI-2027-0008');
});

test('duplicates match on victim name or source', () => {
  const other = base({ id: 'YASI-2027-0002', victim: 'The EXAMPLE Co., Inc.', sources: [{ url: 'https://x.example', publisher: 'X1' }] });
  assert.equal(findDuplicates(other, [base()]).length, 1);
  assert.equal(findDuplicates(base({ id: 'YASI-2027-0002', victim: 'Unrelated' }), [base()]).length, 1);
  assert.equal(findDuplicates({ ...other, victim: 'Unrelated' }, [base()]).length, 0);
});

test('issue forms on disk match the schema', () => {
  for (const [file, content] of Object.entries(forms)) {
    assert.equal(fs.readFileSync(`.github/ISSUE_TEMPLATE/${file}`, 'utf8'), render(content), `${file}: run node scripts/make-forms.mjs`);
  }
});

test('a new-incident issue becomes a valid record', () => {
  const { incident, problems, isUpdate } = buildFromIssue(fill('new-incident.yml', answers), [base()]);
  assert.deepEqual(problems, []);
  assert.equal(isUpdate, false);
  assert.equal(incident.id, 'YASI-2027-0002');
  assert.deepEqual(incident.countries, ['GB', 'PT']);
  assert.equal(incident.records_affected, 12500);
  assert.equal(incident.sources.length, 2);
});

test('an update issue changes only what was filled in', () => {
  const body = fill('update-incident.yml', { incident_id: 'YASI-2027-0001', explanation: 'New count', records_affected: '9000', sources: 'https://example.com/update' });
  const { incident, problems } = buildFromIssue(body, [base()]);
  assert.deepEqual(problems, []);
  assert.deepEqual(incident, { ...base(), records_affected: 9000, updated: '2027-03-15',
    sources: [...base().sources, { url: 'https://example.com/update', publisher: 'example.com' }] });
});

test('bad issues are explained without echoing submitted text', () => {
  const evil = '@everyone $(touch /tmp/x) `id`';
  const result = buildFromIssue(fill('new-incident.yml', { ...answers, countries: evil, records_affected: evil, sources: evil, industry: evil, untick: true }), []);
  assert.ok(result.problems.length >= 4);
  assert.doesNotMatch(comment(result), /everyone|touch/);
  assert.ok(buildFromIssue('', []).problems.length);
  assert.ok(buildFromIssue(fill('update-incident.yml', { incident_id: '../../x' }), []).problems.length);
});

test('a heading inside a text area cannot replace an earlier field', () => {
  const body = fill('new-incident.yml', { ...answers, summary: `${answers.summary}\n\n### Victim\n\nSomeone Else` });
  assert.equal(buildFromIssue(body, []).incident.victim, 'Hospital Exemplo');
});

test('SEC filings become drafts once', () => {
  const filing = (over) => ({ _source: { ciks: ['0000012345'], display_names: ['Example Corp  (EXM, EXM-A)  (CIK 0000012345)'],
    form: '8-K', items: ['1.05'], adsh: '0000012345-27-000001', file_date: '2027-02-01', biz_states: ['TX'], sics: ['6022'], ...over } });
  const filings = relevant([filing(), filing({ file_type: 'EX-99.1' }), filing({ form: '8-K/A', adsh: '0000012345-27-000002' }), filing({ items: ['8.01'], adsh: '0000012345-27-000003' })]);
  assert.equal(filings.length, 1);
  const [first] = draft(filings, [], []);
  assert.equal(first.incident.victim, 'Example Corp');
  assert.equal(first.incident.industry, 'finance');
  assert.deepEqual(validate(first.incident), []);
  assert.equal(draft(filings, [], [first.branch]).length, 0);
  assert.equal(draft(filings, [first.incident], []).length, 0);
});

test('draft and export work end to end', () => {
  save(base());
  const event = path.join(tmp, 'event.json');
  fs.writeFileSync(event, JSON.stringify({ issue: { number: 12, body: fill('new-incident.yml', answers) } }));
  const env = { ...process.env, GITHUB_EVENT_PATH: event, GITHUB_RUN_ID: '99', YASI_OUT_DIR: path.join(tmp, 'out') };
  const run = (script, ...args) => execFileSync(process.execPath, [path.resolve('scripts', script), ...args], { env, encoding: 'utf8' });
  run('issue.mjs', 'draft');
  const manifest = fs.readFileSync('.drafts/manifest.tsv', 'utf8').trim().split('\t');
  fs.rmSync('.drafts', { recursive: true });
  assert.equal(manifest[0], 'incident/YASI-2027-0002-issue-12-99');
  assert.ok(fs.existsSync(incidentPath('YASI-2027-0002')));
  run('validate.mjs');
  run('export.mjs');
  assert.equal(loadIncidents()[0].id, 'YASI-2027-0002');

  const json = JSON.parse(fs.readFileSync(path.join(tmp, 'out/incidents.json'), 'utf8'));
  assert.equal(json.count, 2);
  assert.match(fs.readFileSync(path.join(tmp, 'out/incidents.csv'), 'utf8'), /"Example Co said ""customer"" data was copied, including names\."/);
  const db = new DatabaseSync(path.join(tmp, 'out/incidents.sqlite'), { readOnly: true });
  assert.equal(db.prepare("SELECT count(*) AS n FROM incident_countries WHERE country = 'PT'").get().n, 2);
  db.close();
});
