import { country, date, el, incidents } from './shared.js';

const $ = (id) => document.getElementById(id);
const i = incidents.find((x) => x.id === new URLSearchParams(location.search).get('id'));
const MEANING = {
  Confirmed: 'by the victim or an authority',
  Claimed: 'only by the attacker or a third party, not verified',
  Disputed: 'the victim denies it',
};

const link = (text, href) => {
  const a = el('a', '', text);
  a.href = href;
  return a;
};
const fact = (name, ...value) => {
  if (!value[0]) return;
  const row = el('div');
  const dd = el('dd');
  dd.append(...value);
  row.append(el('dt', '', name), dd);
  $('facts').append(row);
};

if (i) {
  document.title = `${i.title}, YASI`;
  for (const name of ['id', 'title', 'summary']) $(name).textContent = i[name];
  fact('Victim', i.victim);
  fact('Status', `${i.status}, ${MEANING[i.status]}`);
  fact('Country', ...i.countries.flatMap((c, n) => [...(n ? [', '] : []), link(country(c), `incidents.html?country=${c}`)]));
  fact('Industry', link(i.industry, `incidents.html?industry=${encodeURIComponent(i.industry)}`));
  fact('Type', link(i.type, `incidents.html?type=${encodeURIComponent(i.type)}`));
  fact('Attacker', i.attacker);
  fact('People or records affected', i.affected?.toLocaleString('en'));
  fact('Occurred', i.occurred && date(i.occurred));
  fact('Discovered', i.discovered && date(i.discovered));
  fact('Disclosed', date(i.disclosed));
  fact('In this database since', date(i.added) + (i.updated ? `, updated ${date(i.updated)}` : ''));
  for (const url of i.sources) {
    const item = el('li');
    item.append(link(url, url));
    $('sources').append(item);
  }
  $('update').href = `https://github.com/costaruitiago/yasi.fyi/issues/new?template=update-incident.yml&incident_id=${i.id}`;
  $('record').hidden = false;
} else {
  $('missing').hidden = false;
}
