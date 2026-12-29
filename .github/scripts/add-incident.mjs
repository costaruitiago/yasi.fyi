// Puts an approved issue into incidents.json and feed.xml.
// Issue text is untrusted: it is only parsed here and never reaches a shell.
import fs from 'node:fs';

const { issue } = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
const today = new Date().toISOString().slice(0, 10);
const incidents = JSON.parse(fs.readFileSync('incidents.json', 'utf8'));
const options = fs.readFileSync('.github/ISSUE_TEMPLATE/new-incident.yml', 'utf8');
const problems = [];

const FIELDS = {
  'Incident ID': 'id', Headline: 'title', Victim: 'victim', Countries: 'countries', Industry: 'industry',
  'Incident type': 'type', Status: 'status', 'Date disclosed': 'disclosed', 'Date occurred': 'occurred',
  'Date discovered': 'discovered', 'People or records affected': 'affected', Attacker: 'attacker', Summary: 'summary', Sources: 'sources',
};

// "### Heading" followed by the answer. The first use of a heading wins.
const form = {};
for (const part of `\n${(issue.body ?? '').replaceAll('\r', '')}`.split(/\n### /).slice(1)) {
  const [heading, ...rest] = part.split('\n');
  const value = rest.join('\n').trim();
  const name = FIELDS[heading.trim()];
  if (name && !(name in form)) form[name] = ['', '_No response_', 'None'].includes(value) ? undefined : value;
}
const isUpdate = 'id' in form;

if (form.countries) {
  const regions = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' });
  const codes = new Map([['UNKNOWN', 'XX'], ['XX', 'XX'], ['UK', 'GB'], ['USA', 'US']]);
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
  for (const code of letters.flatMap((a) => letters.map((b) => a + b))) {
    const name = regions.of(code);
    if (name && !codes.has(code)) codes.set(code, code).set(name.toUpperCase(), code);
  }
  form.countries = [...new Set(form.countries.split(/[,;\n]/).map((c) => c.trim().toUpperCase()).filter(Boolean).map((c) => codes.get(c)))];
  if (form.countries.includes(undefined)) problems.push('Countries: use codes such as PT, ES, or XX if unknown');
}
for (const name of ['industry', 'type', 'status']) {
  if (form[name] && !options.includes(`- "${form[name]}"\n`)) problems.push(`${name}: pick one from the form`);
}
for (const name of ['disclosed', 'occurred', 'discovered']) {
  const value = form[name];
  if (!value) continue;
  const full = value + '-01-01'.slice(value.length - 4);
  const real = /^\d{4}(-\d\d){0,2}$/.test(value) && !Number.isNaN(Date.parse(full)) && new Date(full).toISOString().startsWith(full);
  if (!real || value > today || (name === 'disclosed' && value.length !== 10)) problems.push(`Date ${name}: not a valid date, or in the future`);
}
if (form.disclosed < '2027-01-01') problems.push('Date disclosed: YASI starts on 2027-01-01');
if (form.affected) {
  form.affected = Number(form.affected.replace(/[\s,.]/g, ''));
  if (!Number.isSafeInteger(form.affected) || form.affected < 1) problems.push('People or records affected: use a whole number');
}
if (form.sources) {
  form.sources = form.sources.split('\n').map((s) => s.replace(/^[-*]\s+/, '').trim()).filter(Boolean);
  if (!form.sources.every((s) => /^https?:\/\/\S+$/.test(s) && URL.canParse(s))) problems.push('Sources: one full link per line, nothing else');
}
for (const name of ['title', 'victim', 'attacker', 'summary']) {
  // A leading = + - @ would run as a formula when the CSV is opened in a spreadsheet.
  if (/^[=+\-@]/.test(form[name] ?? '')) problems.push(`${name}: cannot start with = + - or @`);
}

let incident;
if (isUpdate) {
  incident = incidents.find((i) => i.id === form.id);
  if (!incident) problems.push('Incident ID: does not exist');
  else {
    const sources = [...new Set([...incident.sources, ...(form.sources ?? [])])];
    Object.assign(incident, JSON.parse(JSON.stringify(form)), { sources, updated: today });
  }
} else {
  for (const name of ['title', 'victim', 'countries', 'industry', 'type', 'status', 'disclosed', 'summary', 'sources']) {
    if (!form[name]) problems.push(`${name}: missing`);
  }
  const year = form.disclosed?.slice(0, 4);
  const last = Math.max(0, ...incidents.filter((i) => i.id.startsWith(`YASI-${year}-`)).map((i) => Number(i.id.slice(10))));
  incident = { id: `YASI-${year}-${String(last + 1).padStart(4, '0')}`, ...form, added: today };
  incidents.push(incident);
}

if (problems.length) {
  // Problems name the field and never repeat what was submitted.
  fs.writeFileSync(`${process.env.RUNNER_TEMP}/comment.md`, `Not added yet. Fix these and add the \`approved\` label again:\n\n${problems.map((p) => `- ${p}`).join('\n')}\n`);
  process.exit(1);
}

fs.writeFileSync('incidents.json', JSON.stringify(incidents, null, 2) + '\n');

const xml = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const items = incidents.toSorted((a, b) => b.disclosed.localeCompare(a.disclosed) || b.id.localeCompare(a.id)).slice(0, 50).map((i) => {
  const link = `https://yasi.fyi/incident.html?id=${i.id}`;
  return `<item><title>${xml(i.title)}</title><link>${link}</link><guid>${link}</guid><pubDate>${new Date(i.disclosed).toUTCString()}</pubDate><description>${xml(i.summary)}</description></item>\n`;
});
const feed = fs.readFileSync('feed.xml', 'utf8').replace(/<item>[\s\S]*<\/item>\n/, '');
fs.writeFileSync('feed.xml', feed.replace('</channel>', () => `${items.join('')}</channel>`));
fs.appendFileSync(process.env.GITHUB_OUTPUT, `id=${incident.id}\n`);
