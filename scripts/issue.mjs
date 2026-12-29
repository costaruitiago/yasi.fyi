// Turns a GitHub issue form into an incident record.
//   node scripts/issue.mjs check   writes .drafts/comment.md with the validation result
//   node scripts/issue.mjs draft   also writes the record and the pull request manifest
// Issue text is untrusted: it is only ever parsed as data and never reaches a shell.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import {
  countries, findDuplicates, industries, loadIncidents, nextId, readBranches, statuses, today, types, validate, writeDrafts,
} from './lib.mjs';

export const FIELDS = {
  'Incident ID': 'id',
  Victim: 'victim',
  Headline: 'title',
  Countries: 'countries',
  Industry: 'industry',
  'Incident type': 'type',
  Status: 'status',
  'Date disclosed': 'disclosed',
  'Date occurred': 'occurred',
  'Date discovered': 'discovered',
  'People or records affected': 'records_affected',
  Attacker: 'actor',
  Summary: 'summary',
  Sources: 'sources',
};
const OTHER_HEADINGS = ['What should change', 'Rights and rules'];

/** Splits a rendered issue form into fields. The first use of a heading wins. */
export function parseForm(body) {
  const form = {};
  let current = null;
  for (const line of body.replaceAll('\r\n', '\n').split('\n')) {
    const heading = line.match(/^### (.+?)\s*$/)?.[1];
    if (heading && (Object.hasOwn(FIELDS, heading) || OTHER_HEADINGS.includes(heading))) {
      const key = FIELDS[heading] ?? heading;
      current = Object.hasOwn(form, key) ? null : key;
      if (current) form[current] = [];
    } else if (current) form[current].push(line);
  }
  for (const [key, lines] of Object.entries(form)) {
    const value = lines.join('\n').trim();
    if (!value || value === '_No response_' || value === 'None') delete form[key];
    else form[key] = value;
  }
  return form;
}

const byName = new Map(Object.entries(countries).flatMap(([code, name]) => [[code.toLowerCase(), code], [name.toLowerCase(), code]]));
for (const [alias, code] of Object.entries({
  uk: 'GB', 'great britain': 'GB', england: 'GB', usa: 'US', 'united states of america': 'US', 'the netherlands': 'NL',
  'czech republic': 'CZ', turkey: 'TR', 'south korea': 'KR', uae: 'AE', holland: 'NL',
})) byName.set(alias, code);

const pick = (labels, value) => Object.keys(labels).find((k) => labels[k] === value) ?? 'not-allowed';

export function toChanges(form) {
  const changes = {};
  const problems = [];
  for (const key of ['victim', 'title', 'actor']) if (form[key]) changes[key] = form[key].replace(/\s+/g, ' ');
  if (form.summary) changes.summary = form.summary;
  if (form.industry) changes.industry = pick(industries, form.industry);
  if (form.type) changes.type = pick(types, form.type);
  if (form.status) changes.status = pick(statuses, form.status);

  if (form.countries) {
    const codes = form.countries.split(/[,;\n]/).map((s) => s.trim().toLowerCase()).filter(Boolean).map((s) => byName.get(s));
    if (codes.includes(undefined)) problems.push('countries has a name or code that was not recognised; use ISO codes such as PT, US');
    changes.countries = [...new Set(codes.filter(Boolean))].sort();
  }
  if (form.records_affected) {
    const digits = form.records_affected.replace(/[\s,._]/g, '');
    if (/^\d{1,13}$/.test(digits)) changes.records_affected = Number(digits);
    else problems.push('records_affected must be a whole number, without words');
  }
  const dates = Object.fromEntries(['occurred', 'discovered', 'disclosed'].filter((k) => form[k]).map((k) => [k, form[k]]));
  if (Object.keys(dates).length) changes.dates = dates;

  if (form.sources) {
    changes.sources = [];
    for (const line of form.sources.split('\n').map((l) => l.replace(/^[-*]\s+/, '').trim()).filter(Boolean)) {
      const url = URL.canParse(line) ? new URL(line) : null;
      if (!url || !/^https?:$/.test(url.protocol)) problems.push('sources must be one full link per line, nothing else');
      else changes.sources.push({ url: url.href, publisher: url.hostname.replace(/^www\./, '') });
    }
  }
  return { changes, problems };
}

export function buildFromIssue(body, incidents, branches = []) {
  const form = parseForm(body);
  const { changes, problems } = toChanges(form);
  // The update form always renders its ID heading, even when left empty.
  const isUpdate = /^### Incident ID\s*$/m.test(body.replaceAll('\r\n', '\n'));
  if (!/- \[x\]/i.test(form['Rights and rules'] ?? '') || /- \[ \]/.test(form['Rights and rules'] ?? '')) {
    problems.push('every box under "Rights and rules" must be ticked');
  }

  let incident;
  if (isUpdate) {
    const current = incidents.find((i) => i.id === form.id);
    if (!current) return { isUpdate, problems: [...problems, 'incident ID does not exist'] };
    const known = new Set(current.sources.map((s) => s.url));
    const sources = [...current.sources, ...(changes.sources ?? []).filter((s) => !known.has(s.url))];
    incident = { ...current, ...changes, dates: { ...current.dates, ...changes.dates }, sources, updated: today() };
    if (Object.keys(changes).length === 0) {
      problems.push('no field is filled in, so there is nothing to apply automatically; a maintainer will read the explanation');
    }
  } else {
    const year = changes.dates?.disclosed?.match(/^\d{4}/)?.[0] ?? today().slice(0, 4);
    incident = { id: nextId(year, incidents, branches), ...changes, added: today() };
  }
  problems.push(...validate(incident));
  const duplicates = incident.victim && incident.sources ? findDuplicates(incident, incidents) : [];
  return { isUpdate, incident, problems: [...new Set(problems)], duplicates };
}

export function comment({ isUpdate, incident, problems, duplicates = [] }) {
  const lines = [];
  if (problems.length) {
    lines.push('**Some fields need fixing.** Edit the issue and this check runs again.', '', ...problems.map((p) => `- ${p}`));
  } else {
    lines.push(isUpdate
      ? `**Ready for review.** This updates \`${incident.id}\`.`
      : '**Ready for review.** All fields are valid.', '', 'A maintainer checks the sources before anything is published.');
  }
  if (duplicates.length) {
    lines.push('', 'Possible duplicates, same victim or same source:', '', ...duplicates.map((d) => `- [${d.id}](https://yasi.fyi/incident/${d.id}/)`),
      '', 'If this is the same incident, use the update form instead.');
  }
  return lines.join('\n') + '\n';
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { issue } = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const number = Number(issue.number);
  const prs = readBranches();
  const result = buildFromIssue(issue.body ?? '', loadIncidents(), prs.map((p) => p.name));
  const open = prs.find((p) => p.state === 'OPEN' && p.name.includes(`-issue-${number}-`));
  if (process.argv[2] === 'draft' && open) result.problems.push('a pull request for this issue is already open; close it before approving again');
  fs.mkdirSync('.drafts', { recursive: true });
  fs.writeFileSync('.drafts/comment.md', comment(result));

  if (process.argv[2] === 'draft') {
    if (result.problems.length) {
      console.error(result.problems.join('\n'));
      process.exit(1);
    }
    writeDrafts([{
      incident: result.incident,
      verb: result.isUpdate ? 'update' : 'add',
      branch: `incident/${result.incident.id}-issue-${number}-${Number(process.env.GITHUB_RUN_ID ?? 0)}`,
      body: `Closes #${number}\n\n${comment(result)}\nBefore merging: open every source, check the facts and the status, and make sure the summary is original wording.\n`,
    }]);
  }
}
