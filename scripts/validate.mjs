import path from 'node:path';
import { findDuplicates, incidentPath, loadAll, validate } from './lib.mjs';

const entries = loadAll();
const incidents = entries.map((e) => e.incident);
const ids = new Set();
let failed = 0;

for (const { file, incident } of entries) {
  const problems = validate(incident ?? {});
  if (incident?.id && path.resolve(file) !== incidentPath(incident.id)) problems.push('file name or folder does not match id');
  if (incident?.id && ids.has(incident.id)) problems.push('id is used twice');
  ids.add(incident?.id);
  const name = path.relative(process.cwd(), file);
  for (const p of problems) console.error(`${name}: ${p}`);
  if (problems.length) { failed++; continue; }
  for (const d of findDuplicates(incident, incidents)) {
    if (d.id < incident.id) console.warn(`warning: ${incident.id} may be the same incident as ${d.id}`);
  }
}
console.log(`${entries.length} incidents checked, ${failed} invalid`);
process.exitCode = failed ? 1 : 0;
