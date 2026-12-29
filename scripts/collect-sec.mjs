// Drafts incidents from SEC Form 8-K filings under Item 1.05, "Material Cybersecurity Incidents".
import { pathToFileURL } from 'node:url';
import { FIRST_DAY, findDuplicates, loadIncidents, nextId, readBranches, today, validate, writeDrafts } from './lib.mjs';

const US = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA PR RI SC SD TN TX UT VT VA VI WA WV WI WY'.split(' '));

// SIC ranges, first match wins. A reviewer corrects the odd ones.
const SIC = [
  [100, 999, 'agriculture-food'], [1000, 1499, 'energy'], [1500, 1799, 'construction-real-estate'],
  [2000, 2199, 'agriculture-food'], [2700, 2799, 'media'], [2830, 2836, 'healthcare'], [2900, 2999, 'energy'],
  [3570, 3579, 'technology'], [3660, 3679, 'technology'], [3760, 3769, 'defense'], [3840, 3851, 'healthcare'],
  [2000, 3999, 'manufacturing'], [4000, 4799, 'transportation'], [4830, 4841, 'media'], [4800, 4899, 'telecommunications'],
  [4900, 4999, 'energy'], [5000, 5999, 'retail'], [6500, 6599, 'construction-real-estate'], [6000, 6799, 'finance'],
  [7000, 7099, 'hospitality'], [7370, 7379, 'technology'], [7800, 7999, 'media'], [8000, 8099, 'healthcare'],
  [8200, 8299, 'education'], [8600, 8699, 'nonprofit'], [8700, 8799, 'professional-services'], [9100, 9799, 'government'],
];
export const industryOf = (sic) => SIC.find(([from, to]) => sic >= from && sic <= to)?.[2] ?? 'unknown';

export function toIncident(filing, id) {
  const cik = String(Number(filing.ciks[0]));
  const victim = filing.display_names[0].replace(/\s*\([^()]*\)/g, '').replace(/\s*\/[A-Z]{2,3}\/?\s*$/, '').replace(/\s+/g, ' ').trim();
  return {
    id,
    title: `${victim} reports material cybersecurity incident`,
    victim,
    countries: [US.has(filing.biz_states?.[0]) ? 'US' : 'XX'],
    industry: industryOf(Number(filing.sics?.[0])),
    type: 'unknown',
    status: 'confirmed',
    dates: { disclosed: filing.file_date },
    summary: `${victim} told the US Securities and Exchange Commission about a material cybersecurity incident, in a Form 8-K filed on ${filing.file_date}.`,
    sources: [{
      url: `https://www.sec.gov/Archives/edgar/data/${cik}/${filing.adsh.replaceAll('-', '')}/${filing.adsh}-index.htm`,
      publisher: 'US Securities and Exchange Commission',
      title: 'Form 8-K, Item 1.05',
    }],
    added: today(),
  };
}

/** Original filings that report Item 1.05, one per accession number. Exhibits and amendments are dropped. */
export const relevant = (hits) =>
  [...new Map(hits.map((h) => h._source).filter((f) => f.form === '8-K' && f.items?.includes('1.05')).map((f) => [f.adsh, f])).values()]
    .sort((a, b) => a.file_date.localeCompare(b.file_date));

async function search(from, to) {
  const hits = [];
  for (;;) {
    const query = new URLSearchParams({ q: '"Item 1.05"', forms: '8-K', startdt: from, enddt: to, from: String(hits.length) });
    const response = await fetch(`https://efts.sec.gov/LATEST/search-index?${query}`, {
      headers: { 'User-Agent': process.env.SEC_USER_AGENT || 'yasi.fyi incident collector' },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`SEC search answered ${response.status}`);
    const page = (await response.json()).hits;
    hits.push(...page.hits);
    if (!page.hits.length || hits.length >= page.total.value) return hits;
    await new Promise((r) => setTimeout(r, 500));
  }
}

export function draft(filings, incidents, branches) {
  const taken = [...branches];
  const drafts = [];
  for (const filing of filings) {
    if (!/^\d{10}-\d{2}-\d{6}$/.test(filing.adsh)) throw new Error('unexpected accession number format');
    const seen = taken.some((b) => b.includes(filing.adsh))
      || incidents.some((i) => i.sources.some((s) => s.url.includes(filing.adsh.replaceAll('-', ''))));
    if (seen) continue;
    const incident = toIncident(filing, nextId(filing.file_date.slice(0, 4), incidents, taken));
    const branch = `incident/${incident.id}-sec-${filing.adsh}`;
    taken.push(branch);
    const problems = validate(incident);
    if (problems.length) { console.warn(`skipped ${filing.adsh}: ${problems.join('; ')}`); continue; }
    const duplicates = findDuplicates(incident, incidents);
    drafts.push({
      incident,
      branch,
      body: [
        `Drafted from [this SEC filing](${incident.sources[0].url}).`, '',
        ...(duplicates.length ? ['**Possibly a follow-up to:**', ...duplicates.map((d) => `- ${d.id}`), ''] : []),
        'Before merging, read the filing and fix:', '',
        '- [ ] incident type and summary', '- [ ] dates occurred and discovered',
        '- [ ] countries affected (guessed from the company address)', '- [ ] industry (guessed from the SIC code)', '',
        'Closing this without merging stops the filing from being drafted again.', '',
      ].join('\n'),
    });
  }
  return drafts;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const to = today();
  const lookback = new Date(Date.parse(to) - 14 * 86_400_000).toISOString().slice(0, 10);
  const from = lookback > FIRST_DAY ? lookback : FIRST_DAY;
  if (to < FIRST_DAY) {
    console.log(`nothing to collect before ${FIRST_DAY}`);
  } else {
    const drafts = draft(relevant(await search(from, to)), loadIncidents(), readBranches().map((b) => b.name));
    writeDrafts(drafts);
    console.log(`${drafts.length} new drafts, filings from ${from} to ${to}`);
  }
}
