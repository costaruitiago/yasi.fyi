// Checks the data, then writes the downloads and the whole site to dist/.
import '../scripts/validate.mjs';
import '../scripts/export.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { countries, industries, loadIncidents, statuses, types } from '../scripts/lib.mjs';
import { html, jsonScript } from './html.mjs';

const SITE = 'https://yasi.fyi';
const REPO = `https://github.com/${process.env.GITHUB_REPOSITORY ?? 'costaruitiago/yasi.fyi'}`;
const NEW_INCIDENT = `${REPO}/issues/new?template=new-incident.yml`;
const incidents = loadIncidents();
const pages = [];

const write = (file, content) => {
  const target = path.join('dist', file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, String(content));
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Formats YYYY, YYYY-MM or YYYY-MM-DD without inventing precision. */
const date = (value) => {
  const [y, m, d] = value.split('-');
  return [d && Number(d), m && MONTHS[m - 1], y].filter(Boolean).join(' ');
};
/** Short form for the incident log. */
const shortDate = (value) => date(value).replace(/[A-Z][a-z]+/, (month) => month.slice(0, 3));
const amount = (n) => `${n.toLocaleString('en')} ${n === 1 ? 'incident' : 'incidents'}`;

function page(url, title, description, content, { file = `${url}index.html`, scripts = [], layout = '' } = {}) {
  if (file.endsWith('index.html')) pages.push(url);
  write(file, html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${SITE}${url}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="alternate" type="application/rss+xml" title="YASI incidents" href="/rss.xml">
<link rel="stylesheet" href="/style.css">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${SITE}${url}">
${scripts.map((src) => html`<script type="module" src="${src}"></script>`)}
</head>
<body class="${layout}">
<header class="wrap top">
<a class="name" href="/">yasi.fyi</a>
<a href="/incidents/">Incidents</a>
<a href="/data/">Data</a>
<a href="/about/">About</a>
<a class="button" href="${NEW_INCIDENT}">Report<span class="long">&nbsp;an incident</span></a>
</header>
<main class="wrap">
${content}
</main>
<footer class="wrap">
<p>Data: <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Code: MIT, on <a href="${REPO}">GitHub</a>. New incidents by <a href="/rss.xml">RSS</a>.</p>
</footer>
</body>
</html>
`);
}

const table = (rows, id) => html`<table class="list" id="${id}">
<thead><tr><th scope="col">Disclosed</th><th scope="col">Incident</th><th scope="col">Country</th><th scope="col">Industry</th><th scope="col">Type</th></tr></thead>
<tbody>
${rows.map((i) => html`<tr>
<td>${shortDate(i.dates.disclosed)}</td>
<td><a href="/incident/${i.id}/">${i.title}</a>${i.status !== 'confirmed' && html`<span class="status"> (${statuses[i.status].toLowerCase()})</span>`}</td>
<td>${i.countries.map((c) => countries[c]).join(', ')}</td>
<td>${industries[i.industry]}</td>
<td>${types[i.type]}</td>
</tr>
`)}</tbody>
</table>`;

function home() {
  const last = incidents[0]?.dates.disclosed;
  page('/', 'YASI: yet another security incident', 'An open database of publicly disclosed security incidents in 2027, by country, industry, type and date.', html`<div class="board">
<p class="motto">Security first</p>
<p class="digits" id="days" data-last="${last}"><span class="plate">${last ? '0' : '–'}</span></p>
<h1 class="caption" id="caption">${last ? 'days since the last security incident' : 'Counting starts on 1 January 2027'}</h1>
</div>`, { scripts: last ? ['/days.js'] : [], layout: 'home' });
}

function incidentList() {
  const filter = (name, label, labels, values) => html`<label>${label}<select name="${name}"><option value="">All</option>${
    Object.entries(labels).filter(([k]) => values.has(k)).sort((a, b) => a[1].localeCompare(b[1]))
      .map(([value, text]) => html`<option value="${value}">${text}</option>`)}</select></label>`;
  const used = (field) => new Set(incidents.flatMap((i) => i[field]));

  const empty = html`<section class="stack empty">
<h2>No incidents yet</h2>
<p>The first ones appear here as soon as they are disclosed and reviewed. Know of one? <a href="${NEW_INCIDENT}">Report&nbsp;it</a>.</p>
</section>`;
  const explorer = html`<form class="filters" id="filters" role="search" hidden>
<label class="search">Search<input type="search" name="q" autocomplete="off"></label>
${filter('country', 'Country', countries, used('countries'))}
${filter('industry', 'Industry', industries, used('industry'))}
${filter('type', 'Type', types, used('type'))}
${filter('status', 'Status', statuses, used('status'))}
<input type="hidden" name="month">
</form>
<p class="count" aria-live="polite"><span id="count">${amount(incidents.length)}</span> <button type="button" id="clear" hidden>Clear filters</button></p>
<section class="charts" id="charts" hidden>
<div class="chart months"><h2>Disclosed per month</h2><div data-chart="month"></div></div>
<div class="chart"><h2>Country</h2><div data-chart="country"></div><p class="note">An incident in two countries counts once in each.</p></div>
<div class="chart"><h2>Industry</h2><div data-chart="industry"></div></div>
<div class="chart"><h2>Type</h2><div data-chart="type"></div></div>
</section>
${table(incidents.slice(0, 100), 'results')}
<p class="more"><button type="button" id="more" class="button quiet" hidden>Show 100 more</button></p>
<noscript><p>This list shows the latest 100. The <a href="/data/">downloads</a> have all of them.</p></noscript>
<script type="application/json" id="labels">${jsonScript({ country: countries, industry: industries, type: types, status: statuses })}</script>`;

  page('/incidents/', 'Security incidents 2027, YASI', 'Search and filter publicly disclosed security incidents of 2027 by country, industry, type and status.', html`<div class="stack">
<h1>Yet another security incident</h1>
<p class="lede">A public record of the security incidents disclosed in 2027, each with its source. Free to download and reuse.</p>
</div>
${incidents.length ? explorer : empty}`, { scripts: incidents.length ? ['/explore.js'] : [] });
}

const STATUS_MEANING = {
  confirmed: 'by the victim or an authority',
  claimed: 'only by the attacker or a third party, not verified',
  disputed: 'the victim denies it',
};

function incidentPage(i) {
  const row = (name, value) => value && html`<div><dt>${name}</dt><dd>${value}</dd></div>\n`;
  page(`/incident/${i.id}/`, `${i.title} (${i.id})`, i.summary.slice(0, 155), html`<article class="stack record">
<p class="plate">${i.id}</p>
<h1>${i.title}</h1>
<p class="summary">${i.summary}</p>
<dl>
${row('Victim', i.victim)}${
  row('Status', `${statuses[i.status]}, ${STATUS_MEANING[i.status]}`)}${
  row('Country', i.countries.map((c, n) => html`${n > 0 && ', '}<a href="/country/${c.toLowerCase()}/">${countries[c]}</a>`))}${
  row('Industry', html`<a href="/industry/${i.industry}/">${industries[i.industry]}</a>`)}${
  row('Type', types[i.type])}${
  row('Attacker', i.actor)}${
  row('People or records affected', i.records_affected?.toLocaleString('en'))}${
  row('Occurred', i.dates.occurred && date(i.dates.occurred))}${
  row('Discovered', i.dates.discovered && date(i.dates.discovered))}${
  row('Disclosed', date(i.dates.disclosed))}${
  row('In this database since', date(i.added) + (i.updated ? `, updated ${date(i.updated)}` : ''))}</dl>
<h2>Sources</h2>
<ul>${i.sources.map((s) => html`<li><a href="${s.url}" rel="nofollow noopener ugc">${s.title ?? s.url}</a>, ${s.publisher}</li>`)}</ul>
<p><a class="button quiet" href="${REPO}/issues/new?template=update-incident.yml&amp;incident_id=${i.id}">Suggest an update</a></p>
</article>`);
}

function groupPages(kind, labels, valuesOf) {
  for (const value of new Set(incidents.flatMap(valuesOf))) {
    const rows = incidents.filter((i) => valuesOf(i).includes(value));
    page(`/${kind}/${value.toLowerCase()}/`, `Security incidents 2027: ${labels[value]}`,
      `${amount(rows.length)} publicly disclosed in 2027: ${labels[value]}.`, html`<div class="stack">
<h1>${labels[value]}</h1>
<p class="lede">${amount(rows.length)} disclosed in 2027. <a href="/incidents/?${kind}=${value}">Filter and chart these</a></p>
${table(rows)}
</div>`);
  }
}

function textPages() {
  const files = {
    'incidents.csv': 'One row per incident, for spreadsheets. Several countries in one cell are separated by semicolons.',
    'incidents.json': 'Everything, including source titles.',
    'incidents.sqlite': 'Relational database, with countries and sources in their own tables.',
    'incident.schema.json': 'JSON Schema that describes every field and allowed value.',
  };
  page('/data/', 'Download the data, YASI', 'Download the YASI security incident database as CSV, JSON or SQLite. Free to use, commercially too, with credit.', html`<div class="stack">
<h1>Download the data</h1>
<p class="lede">${amount(incidents.length)}, rebuilt after every change. The addresses never change, so scripts can fetch them.</p>
<table class="list">
<thead><tr><th scope="col">File</th><th scope="col">Contents</th></tr></thead>
<tbody>${Object.entries(files).map(([file, text]) => html`<tr><td><a href="/data/${file}" download>${file}</a></td><td>${text}</td></tr>`)}</tbody>
</table>
<p>For a version that never changes, use a monthly snapshot from <a href="${REPO}/releases">GitHub Releases</a>. The original records, one JSON file per incident, are in <a href="${REPO}">the repository</a>.</p>
<h2>Licence</h2>
<p>Use it for anything, including commercial work, under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. The one condition is credit:</p>
<p><code>YASI (https://yasi.fyi), CC BY 4.0</code></p>
</div>`);

  page('/about/', 'How YASI works', 'What YASI counts as a security incident, where the data comes from, and what it misses.', html`<div class="stack">
<h1>How it works</h1>
<p>Anyone can <a href="${NEW_INCIDENT}">report an incident</a> or suggest an update through a GitHub issue. A script also drafts records from cybersecurity filings at the US Securities and Exchange Commission. A person checks every record before it is published, and <a href="${REPO}">the repository</a> keeps the full history of changes.</p>
<h2>What counts</h2>
<p>An incident belongs to the year it was first made public, even if it started earlier. It needs at least one public source. An incident that hit several countries counts once in the total and once in each country.</p>
<h2>Confirmed, claimed, disputed</h2>
<p>Confirmed means the victim or an authority said it happened. Claimed means only the attacker or a third party said so. Disputed means the victim denies it.</p>
<h2>What is missing</h2>
<p>Most incidents are never made public. Countries and industries with strict disclosure rules look worse here than those without, and the US is overrepresented because its filings are collected automatically. Do not read the counts as a ranking of who is safest.</p>
<h2>Never included</h2>
<p>Leaked data, links to leaked data, and personal data. If a record is wrong, use the “Suggest an update” button on its page.</p>
</div>`);

  page('/404.html', 'Page not found, YASI', 'This page does not exist.', html`<div class="stack">
<h1>Page not found</h1>
<p>Yet another incident, but a small one. <a href="/incidents/">Go to all incidents</a>.</p>
</div>`, { file: '404.html' });
}

function feeds() {
  const day = (value) => new Date(`${value}T00:00:00Z`).toUTCString();
  const link = (i) => `${SITE}/incident/${i.id}/`;
  write('rss.xml', html`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>YASI: yet another security incident</title>
<link>${SITE}/</link>
<description>Newly disclosed security incidents.</description>
${incidents.slice(0, 50).map((i) => html`<item><title>${i.title}</title><link>${link(i)}</link><guid>${link(i)}</guid><pubDate>${day(i.dates.disclosed)}</pubDate><description>${i.summary}</description></item>
`)}</channel></rss>
`);
  write('sitemap.xml', html`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((url) => html`<url><loc>${SITE}${url}</loc></url>
`)}</urlset>
`);
  write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
}

fs.cpSync('site/static', 'dist', { recursive: true });
home();
incidentList();
incidents.forEach(incidentPage);
groupPages('country', countries, (i) => i.countries);
groupPages('industry', industries, (i) => [i.industry]);
textPages();
feeds();
console.log(`built ${pages.length} pages in dist/`);
