// A template tag that escapes every value, unless it was made by the same tag.
class Html {
  constructor(text) { this.text = text; }
  toString() { return this.text; }
}
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const render = (value) => {
  if (value instanceof Html) return value.text;
  if (Array.isArray(value)) return value.map(render).join('');
  if (value === undefined || value === null || value === false) return '';
  return String(value).replace(/[&<>"']/g, (c) => ENTITIES[c]);
};
export const html = (strings, ...values) =>
  new Html(strings.reduce((text, part, n) => text + render(values[n - 1]) + part));

/** JSON for a <script type="application/json"> element. */
export const jsonScript = (value) => new Html(JSON.stringify(value).replaceAll('<', '\\u003c'));
