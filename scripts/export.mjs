import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { countries, industries, loadIncidents, schema, statuses, types } from './lib.mjs';

const out = path.resolve(process.env.YASI_OUT_DIR ?? 'dist/data');
// Exporting comes first in a build, so it also clears what the last build left behind.
fs.rmSync(process.env.YASI_OUT_DIR ? out : 'dist', { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const incidents = loadIncidents();

fs.writeFileSync(path.join(out, 'incidents.json'), JSON.stringify({
  name: 'YASI: yet another security incident',
  homepage: 'https://yasi.fyi',
  license: 'CC-BY-4.0',
  attribution: 'YASI (https://yasi.fyi), CC BY 4.0',
  count: incidents.length,
  incidents,
}));

const row = (i) => ({
  id: i.id, title: i.title, victim: i.victim, countries: i.countries.join(';'),
  industry: i.industry, type: i.type, status: i.status,
  occurred: i.dates.occurred ?? null, discovered: i.dates.discovered ?? null, disclosed: i.dates.disclosed,
  records_affected: i.records_affected ?? null, actor: i.actor ?? null, summary: i.summary,
  sources: i.sources.map((s) => s.url).join(' '), added: i.added, updated: i.updated ?? null,
});
const columns = ['id', 'title', 'victim', 'countries', 'industry', 'type', 'status', 'occurred', 'discovered',
  'disclosed', 'records_affected', 'actor', 'summary', 'sources', 'added', 'updated'];
const cell = (v) => (v === null ? '' : /[",\r\n]/.test(v) ? `"${String(v).replaceAll('"', '""')}"` : String(v));
fs.writeFileSync(path.join(out, 'incidents.csv'),
  [columns, ...incidents.map((i) => columns.map((c) => row(i)[c]))].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n');

const db = new DatabaseSync(path.join(out, 'incidents.sqlite'));
db.exec(`
  CREATE TABLE countries (code TEXT PRIMARY KEY, name TEXT NOT NULL);
  CREATE TABLE industries (slug TEXT PRIMARY KEY, name TEXT NOT NULL);
  CREATE TABLE types (slug TEXT PRIMARY KEY, name TEXT NOT NULL);
  CREATE TABLE statuses (slug TEXT PRIMARY KEY, name TEXT NOT NULL);
  CREATE TABLE incidents (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, victim TEXT NOT NULL,
    industry TEXT NOT NULL REFERENCES industries(slug), type TEXT NOT NULL REFERENCES types(slug),
    status TEXT NOT NULL REFERENCES statuses(slug),
    occurred TEXT, discovered TEXT, disclosed TEXT NOT NULL,
    records_affected INTEGER, actor TEXT, summary TEXT NOT NULL, added TEXT NOT NULL, updated TEXT);
  CREATE TABLE incident_countries (
    incident_id TEXT NOT NULL REFERENCES incidents(id), country TEXT NOT NULL REFERENCES countries(code),
    PRIMARY KEY (incident_id, country));
  CREATE TABLE sources (
    incident_id TEXT NOT NULL REFERENCES incidents(id), url TEXT NOT NULL, publisher TEXT NOT NULL, title TEXT);
  CREATE INDEX incidents_disclosed ON incidents(disclosed);
  BEGIN;`);
for (const [table, values] of Object.entries({ countries, industries, types, statuses })) {
  const add = db.prepare(`INSERT INTO ${table} VALUES (?, ?)`);
  for (const entry of Object.entries(values)) add.run(...entry);
}
const fields = columns.filter((c) => c !== 'countries' && c !== 'sources');
const addIncident = db.prepare(`INSERT INTO incidents (${fields}) VALUES (${fields.map(() => '?')})`);
const addCountry = db.prepare('INSERT INTO incident_countries VALUES (?, ?)');
const addSource = db.prepare('INSERT INTO sources VALUES (?, ?, ?, ?)');
for (const i of incidents) {
  addIncident.run(...fields.map((f) => row(i)[f]));
  for (const c of i.countries) addCountry.run(i.id, c);
  for (const s of i.sources) addSource.run(i.id, s.url, s.publisher, s.title ?? null);
}
db.exec('COMMIT');
db.close();

fs.writeFileSync(path.join(out, 'incident.schema.json'), JSON.stringify(schema, null, 2));
console.log(`exported ${incidents.length} incidents to ${path.relative(process.cwd(), out)}`);
