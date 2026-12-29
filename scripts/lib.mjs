import fs from 'node:fs';
import path from 'node:path';
import { check } from './schema.mjs';

// Everything runs from the repository root, including the site build.
const readJson = (file) => JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));

export const schema = readJson('schema/incident.schema.json');
export const countries = readJson('schema/countries.json');
export const dataDir = () => path.resolve(process.env.YASI_DATA_DIR ?? 'data/incidents');
export const today = () => process.env.YASI_TODAY ?? new Date().toISOString().slice(0, 10);
export const FIRST_DAY = '2027-01-01';

const labels = (field) =>
  Object.fromEntries(schema.properties[field].oneOf.map((o) => [o.const, o.title]));
export const industries = labels('industry');
export const types = labels('type');
export const statuses = labels('status');

const isRealDate = (value) => {
  const full = value + '-01-01'.slice(value.length === 4 ? 0 : value.length === 7 ? 3 : 6);
  const date = new Date(`${full}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().startsWith(full);
};

// Compares only as many characters as both dates have: 2027-03 is not after 2027-03-14.
const isAfter = (a, b) => {
  const n = Math.min(a.length, b.length);
  return a.slice(0, n) > b.slice(0, n);
};

const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
// Places that host stolen data or the leak itself. Linking to them spreads it.
const BLOCKED_HOSTS = /(^|\.)(onion|t\.me|telegram\.me|mega\.nz|gofile\.io|pastebin\.com|anonfiles\.com|breachforums\.[a-z]+)$/i;

/** Returns a list of problems. Messages name the field, never the submitted value. */
export function validate(incident) {
  const problems = check(incident, schema);
  if (problems.length) return problems;

  const { dates } = incident;
  for (const [name, value] of Object.entries(dates)) {
    if (!isRealDate(value)) problems.push(`dates.${name} is not a real date`);
    else if (isAfter(value, today())) problems.push(`dates.${name} is in the future`);
  }
  if (dates.disclosed < FIRST_DAY) problems.push(`dates.disclosed is before ${FIRST_DAY}, when YASI starts`);
  if (dates.occurred && isAfter(dates.occurred, dates.disclosed)) problems.push('dates.occurred is after dates.disclosed');
  if (dates.discovered && isAfter(dates.discovered, dates.disclosed)) problems.push('dates.discovered is after dates.disclosed');
  if (dates.occurred && dates.discovered && isAfter(dates.occurred, dates.discovered)) problems.push('dates.occurred is after dates.discovered');
  if (incident.id.slice(5, 9) !== dates.disclosed.slice(0, 4)) problems.push('id does not use the year of disclosure');

  for (const code of incident.countries) if (!countries[code]) problems.push('countries has an unknown country code');
  if (incident.countries.includes('XX') && incident.countries.length > 1) problems.push('countries mixes XX (unknown) with known countries');

  for (const field of ['title', 'victim', 'summary', 'actor']) {
    if (EMAIL.test(incident[field] ?? '')) problems.push(`${field} contains an email address; personal data is not allowed`);
  }
  for (const { url } of incident.sources) {
    if (BLOCKED_HOSTS.test(new URL(url).hostname)) problems.push('sources links to a site that hosts leaked data');
  }
  return [...new Set(problems)];
}

export function loadAll(dir = dataDir()) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { recursive: true })
    .filter((f) => f.endsWith('.json'))
    .map((f) => ({ file: path.join(dir, f), incident: readJson(path.join(dir, f)) }));
}

/** Incidents, newest disclosure first. */
export const loadIncidents = () =>
  loadAll().map((x) => x.incident)
    .sort((a, b) => b.dates.disclosed.localeCompare(a.dates.disclosed) || b.id.localeCompare(a.id));

export const incidentPath = (id) => path.join(dataDir(), id.slice(5, 9), `${id}.json`);

const ORDER = Object.keys(schema.properties);
export function save(incident) {
  const file = incidentPath(incident.id);
  const ordered = Object.fromEntries(ORDER.filter((k) => incident[k] !== undefined).map((k) => [k, incident[k]]));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(ordered, null, 2) + '\n');
  return file;
}

/** Next free ID, skipping those already used in data or by any pull request branch. */
export function nextId(year, incidents, branches = []) {
  const used = [...incidents.map((i) => i.id), ...branches]
    .map((s) => s.match(/YASI-(\d{4})-(\d{4,})/))
    .filter((m) => m && m[1] === String(year))
    .map((m) => Number(m[2]));
  return `YASI-${year}-${String(Math.max(0, ...used) + 1).padStart(4, '0')}`;
}

const normalise = (name) =>
  name.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N} ]/gu, '')
    .replace(/\b(the|inc|incorporated|ltd|limited|llc|plc|corp|corporation|co|company|holdings|group|gmbh|ag|sa|lda|bv|nv)\b/g, '')
    .replace(/\s+/g, ' ').trim();

/** Existing incidents with the same victim or a shared source. */
export function findDuplicates(incident, incidents) {
  const name = normalise(incident.victim);
  const urls = new Set(incident.sources.map((s) => s.url));
  return incidents.filter((other) => other.id !== incident.id
    && ((name && normalise(other.victim) === name) || other.sources.some((s) => urls.has(s.url))));
}

/**
 * Hands drafts to scripts/open-prs.sh: one line per pull request in .drafts/manifest.tsv.
 * Every value in a line is generated here, never taken from submitted text.
 */
export function writeDrafts(drafts) {
  fs.mkdirSync('.drafts', { recursive: true });
  const lines = drafts.map(({ incident, branch, body, verb = 'add' }) => {
    const file = path.relative(process.cwd(), save(incident));
    const bodyFile = `.drafts/${incident.id}.md`;
    fs.writeFileSync(bodyFile, body);
    return [branch, file, bodyFile, `data: ${verb} ${incident.id}`].join('\t') + '\n';
  });
  fs.writeFileSync('.drafts/manifest.tsv', lines.join(''));
}

/** Pull requests listed by `gh pr list`, one "STATE<tab>branch" per line. */
export function readBranches(file = process.env.YASI_PRS) {
  if (!file || !fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => {
    const [state, name] = line.split('\t');
    return { state, name };
  });
}
