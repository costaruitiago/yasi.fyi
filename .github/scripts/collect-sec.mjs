// Opens an issue for each new SEC Form 8-K filed under Item 1.05, "Material Cybersecurity Incidents".
import { execFileSync } from 'node:child_process';

const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 1e9 });
const day = (ago) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
const from = day(14) > '2027-01-01' ? day(14) : '2027-01-01';
const to = day(0);
if (to < from) {
  console.log('nothing to collect before 2027');
  process.exit();
}

const query = new URLSearchParams({ q: '"Item 1.05"', forms: '8-K', startdt: from, enddt: to });
const response = await fetch(`https://efts.sec.gov/LATEST/search-index?${query}`, {
  headers: { 'User-Agent': process.env.SEC_USER_AGENT || 'yasi.fyi incident collector' },
});
if (!response.ok) throw new Error(`SEC search answered ${response.status}`);
const filings = new Map((await response.json()).hits.hits.map((h) => h._source)
  .filter((f) => f.form === '8-K' && f.items?.includes('1.05')).map((f) => [f.adsh, f]));
const known = gh('issue', 'list', '--state', 'all', '--label', 'incident', '--limit', '10000', '--json', 'body');

for (const [number, filing] of filings) {
  if (known.includes(`${number}-index.htm`)) continue;
  const victim = filing.display_names[0].replace(/\s*\(.*$/, '').replace(/\s*\/[A-Z]{2,3}\/?\s*$/, '').trim();
  const fields = {
    Victim: victim,
    Headline: `${victim} reports material cybersecurity incident`,
    Countries: 'US',
    Industry: 'Unknown',
    'Incident type': 'Unknown',
    Status: 'Confirmed',
    'Date disclosed': filing.file_date,
    'Date occurred': '_No response_',
    'Date discovered': '_No response_',
    'People or records affected': '_No response_',
    Attacker: '_No response_',
    Summary: `${victim} told the US Securities and Exchange Commission about a material cybersecurity incident, in a Form 8-K filed on ${filing.file_date}.`,
    Sources: `https://www.sec.gov/Archives/edgar/data/${Number(filing.ciks[0])}/${number.replaceAll('-', '')}/${number}-index.htm`,
  };
  const body = `Read the filing, edit the fields below, then add the \`approved\` label. Close the issue to skip it.\n\n${
    Object.entries(fields).map(([name, value]) => `### ${name}\n\n${value}`).join('\n\n')}\n`;
  gh('issue', 'create', '--title', `New: ${victim}`, '--label', 'incident', '--body', body);
  console.log(`opened an issue for ${number}`);
}
