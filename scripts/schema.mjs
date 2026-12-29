// Checks a value against the part of JSON Schema that schema/incident.schema.json uses.
const FORMATS = {
  date: (v) => /^\d{4}-\d{2}-\d{2}$/.test(v),
  uri: (v) => URL.canParse(v),
};
const TYPES = {
  string: (v) => typeof v === 'string',
  integer: Number.isInteger,
  array: Array.isArray,
  object: (v) => typeof v === 'object' && v !== null && !Array.isArray(v),
};
const RULES = {
  minLength: (v, n) => [...v].length >= n || `is shorter than ${n} characters`,
  maxLength: (v, n) => [...v].length <= n || `is longer than ${n} characters`,
  pattern: (v, p) => new RegExp(p, 'u').test(v) || 'has the wrong format, or starts with a space or one of = + - @',
  format: (v, f) => FORMATS[f](v) || `is not a valid ${f}`,
  oneOf: (v, options) => options.some((o) => o.const === v) || 'is not one of the allowed values',
  minimum: (v, n) => v >= n || `is below ${n}`,
  minItems: (v, n) => v.length >= n || 'is empty',
  uniqueItems: (v) => new Set(v).size === v.length || 'has a value twice',
  required: (v, keys) => keys.filter((k) => !Object.hasOwn(v, k)).map((k) => `is missing ${k}`),
  additionalProperties: (v, _, schema) =>
    Object.keys(v).every((k) => Object.hasOwn(schema.properties, k)) || 'has a field that is not in the schema',
};
const IGNORED = new Set(['$schema', '$id', 'title', 'description', 'type', 'properties', 'items']);

/** Returns problems as "field message". A schema keyword without a rule here throws, so none is skipped silently. */
export function check(value, schema, field = '') {
  if (!TYPES[schema.type](value)) return [`${field || 'incident'} is not of type ${schema.type}`];
  const problems = [];
  for (const [keyword, setting] of Object.entries(schema)) {
    if (IGNORED.has(keyword)) continue;
    if (!RULES[keyword]) throw new Error(`schema keyword ${keyword} is not supported`);
    const result = RULES[keyword](value, setting, schema);
    if (result !== true) problems.push(...[result].flat().map((message) => `${field || 'incident'} ${message}`));
  }
  const inside = (name) => (field ? `${field}.${name}` : String(name));
  for (const [key, child] of Object.entries(schema.properties ?? {})) {
    if (Object.hasOwn(value, key)) problems.push(...check(value[key], child, inside(key)));
  }
  if (schema.items) value.forEach((item, n) => problems.push(...check(item, schema.items, inside(n + 1))));
  return problems;
}
