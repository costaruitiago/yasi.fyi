export const incidents = (await (await fetch('incidents.json')).json())
  .sort((a, b) => b.disclosed.localeCompare(a.disclosed) || b.id.localeCompare(a.id));

const regions = new Intl.DisplayNames('en', { type: 'region' });
export const country = (code) => (code === 'XX' ? 'Unknown' : regions.of(code));

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Dates can be YYYY, YYYY-MM or YYYY-MM-DD. */
export const date = (value) => {
  const [y, m, d] = value.split('-');
  return [d && Number(d), m && MONTHS[m - 1], y].filter(Boolean).join(' ');
};

/** Text always goes in through textContent, so data can never become HTML. */
export const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
