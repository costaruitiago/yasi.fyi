// Filters, charts and list on the incidents page. All text goes in through textContent.
const $ = (id) => document.getElementById(id);
const form = $('filters');
const labels = JSON.parse($('labels').textContent);
const NAMES = ['q', 'country', 'industry', 'type', 'status', 'month'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PAGE = 100;
let shown = PAGE;
let incidents = [];

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const plain = (s) => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');
const values = {
  country: (i) => i.countries,
  industry: (i) => [i.industry],
  type: (i) => [i.type],
  status: (i) => [i.status],
  month: (i) => [i.dates.disclosed.slice(0, 7)],
};

const state = () => Object.fromEntries(NAMES.map((n) => [n, form.elements[n].value.trim()]));
const matches = (i, filter, except) => NAMES.every((n) => {
  if (!filter[n] || n === except) return true;
  return n === 'q' ? i.text.includes(plain(filter.q)) : values[n](i).includes(filter[n]);
});

const toggle = (name, value) => {
  form.elements[name].value = form.elements[name].value === value ? '' : value;
  changed();
};

function count(name, filter) {
  const totals = new Map();
  // A chart ignores its own filter, so the other choices stay visible.
  for (const i of incidents) if (matches(i, filter, name)) for (const v of values[name](i)) totals.set(v, (totals.get(v) ?? 0) + 1);
  return totals;
}

function drawBars(name, filter) {
  const all = [...count(name, filter)].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const rows = all.slice(0, 8);
  const chosen = all.find(([v]) => v === filter[name]);
  if (chosen && !rows.includes(chosen)) rows[rows.length - 1] = chosen;
  const max = all[0]?.[1] ?? 1;
  const nodes = rows.map(([value, n]) => {
    const bar = el('button', filter[name] === value ? 'bar lead' : 'bar');
    bar.type = 'button';
    bar.dataset.value = value;
    bar.setAttribute('aria-pressed', String(filter[name] === value));
    const fill = el('span', 'fill');
    fill.style.setProperty('--size', `${(n / max) * 100}%`);
    bar.append(el('span', 'label', labels[name][value]), fill, el('span', 'value', n));
    bar.onclick = () => toggle(name, value);
    return bar;
  });
  if (all.length > rows.length) nodes.push(el('p', 'note', `${all.length - rows.length} more in the ${name} filter`));
  if (!all.length) nodes.push(el('p', 'note', 'None'));
  return nodes;
}

function drawMonths(filter) {
  const totals = count('month', filter);
  const year = incidents[0].dates.disclosed.slice(0, 4);
  const max = Math.max(1, ...totals.values());
  // The chosen month stands out, or else the latest one with incidents.
  const lead = filter.month || [...totals.keys()].sort().at(-1);
  const box = el('div', 'columns');
  MONTHS.forEach((label, index) => {
    const value = `${year}-${String(index + 1).padStart(2, '0')}`;
    const n = totals.get(value) ?? 0;
    const column = el('button', value === lead ? 'column lead' : 'column');
    column.type = 'button';
    column.dataset.value = value;
    column.disabled = !n && filter.month !== value;
    column.setAttribute('aria-pressed', String(filter.month === value));
    const fill = el('span', 'fill');
    fill.style.setProperty('--size', `${(n / max) * 100}%`);
    column.append(el('span', 'value', n || ''), fill, el('span', 'label', label));
    column.onclick = () => toggle('month', value);
    box.append(column);
  });
  return [box];
}

function drawRow(i) {
  const row = el('tr');
  const [y, m, d] = i.dates.disclosed.split('-');
  const link = el('a', '', i.title);
  link.href = `/incident/${i.id}/`;
  const title = el('td');
  title.append(link);
  if (i.status !== 'confirmed') title.append(el('span', 'status', ` (${labels.status[i.status].toLowerCase()})`));
  row.append(el('td', '', `${Number(d)} ${MONTHS[m - 1]} ${y}`), title, el('td', '', i.countries.map((c) => labels.country[c]).join(', ')),
    el('td', '', labels.industry[i.industry]), el('td', '', labels.type[i.type]));
  return row;
}

function draw() {
  const filter = state();
  const found = incidents.filter((i) => matches(i, filter));
  const focused = document.activeElement?.closest('[data-chart]') && document.activeElement;
  const focus = focused && [focused.closest('[data-chart]').dataset.chart, focused.dataset.value];
  for (const box of document.querySelectorAll('[data-chart]')) {
    const name = box.dataset.chart;
    box.replaceChildren(...(name === 'month' ? drawMonths(filter) : drawBars(name, filter)));
  }
  if (focus) document.querySelector(`[data-chart="${focus[0]}"] [data-value="${focus[1]}"]`)?.focus();
  $('count').textContent = `${found.length.toLocaleString('en')} ${found.length === 1 ? 'incident' : 'incidents'}`;
  $('clear').hidden = !NAMES.some((n) => filter[n]);
  $('results').tBodies[0].replaceChildren(...found.slice(0, shown).map(drawRow));
  $('results').hidden = !found.length;
  $('more').hidden = found.length <= shown;
}

function changed() {
  shown = PAGE;
  const query = new URLSearchParams(Object.entries(state()).filter(([, v]) => v)).toString();
  history.replaceState(null, '', query ? `?${query}` : location.pathname);
  draw();
}

const response = await fetch('/data/incidents.json');
if (response.ok) {
  incidents = (await response.json()).incidents;
  for (const i of incidents) i.text = plain([i.id, i.title, i.victim, i.actor ?? '', i.summary].join(' '));
  for (const [name, value] of new URLSearchParams(location.search)) if (NAMES.includes(name)) form.elements[name].value = value;
  form.hidden = false;
  $('charts').hidden = false;
  form.addEventListener('input', changed);
  form.addEventListener('submit', (e) => e.preventDefault());
  $('clear').onclick = () => { for (const n of NAMES) form.elements[n].value = ''; changed(); };
  $('more').onclick = () => { shown += PAGE; draw(); };
  draw();
}
