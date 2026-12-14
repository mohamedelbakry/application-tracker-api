export const STATUSES = ['applied', 'interviewing', 'offer', 'rejected', 'withdrawn'];

const MAX_TEXT = 500;

class Invalid extends Error {
  constructor(field, message) {
    super(message);
    this.field = field;
  }
}

function text(value, field, { required = false, max = MAX_TEXT } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new Invalid(field, `${field} is required`);
    return null;
  }
  if (typeof value !== 'string') throw new Invalid(field, `${field} must be a string`);
  const trimmed = value.trim();
  if (!trimmed && required) throw new Invalid(field, `${field} is required`);
  if (trimmed.length > max) throw new Invalid(field, `${field} must be ${max} characters or fewer`);
  return trimmed || null;
}

function isoDate(value, field, { required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new Invalid(field, `${field} is required`);
    return null;
  }
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Invalid(field, `${field} must be a date in YYYY-MM-DD format`);
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Invalid(field, `${field} is not a real calendar date`);
  }
  return value;
}

function status(value, field) {
  if (value === undefined) return undefined;
  if (!STATUSES.includes(value)) {
    throw new Invalid(field, `${field} must be one of: ${STATUSES.join(', ')}`);
  }
  return value;
}

function httpUrl(value, field) {
  const raw = text(value, field, { max: 2000 });
  if (!raw) return null;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Invalid(field, `${field} must be a valid URL`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Invalid(field, `${field} must start with http:// or https://`);
  }
  return parsed.toString();
}

/** Validate a create payload. Returns a clean object ready for SQL. */
export function validateCreate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Invalid('body', 'request body must be a JSON object');
  }
  return {
    company: text(body.company, 'company', { required: true, max: 200 }),
    role: text(body.role, 'role', { required: true, max: 200 }),
    status: status(body.status, 'status') ?? 'applied',
    source: text(body.source, 'source', { max: 100 }),
    url: httpUrl(body.url, 'url'),
    applied_on: isoDate(body.applied_on, 'applied_on', { required: true }),
    notes: text(body.notes, 'notes', { max: 2000 }),
  };
}

/** Validate a patch payload. Every field is optional; at least one must be present. */
export function validatePatch(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Invalid('body', 'request body must be a JSON object');
  }
  const patch = {};
  if ('company' in body) patch.company = text(body.company, 'company', { required: true, max: 200 });
  if ('role' in body) patch.role = text(body.role, 'role', { required: true, max: 200 });
  if ('status' in body) patch.status = status(body.status, 'status');
  if ('source' in body) patch.source = text(body.source, 'source', { max: 100 });
  if ('url' in body) patch.url = httpUrl(body.url, 'url');
  if ('applied_on' in body) patch.applied_on = isoDate(body.applied_on, 'applied_on', { required: true });
  if ('notes' in body) patch.notes = text(body.notes, 'notes', { max: 2000 });

  if (Object.keys(patch).length === 0) {
    throw new Invalid('body', 'provide at least one field to update');
  }
  return patch;
}

/** Parse and range-check pagination query parameters. */
export function validatePagination(query) {
  const parse = (name, fallback, min, max) => {
    const raw = query.get(name);
    if (raw === null) return fallback;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < min || n > max) {
      throw new Invalid(name, `${name} must be an integer between ${min} and ${max}`);
    }
    return n;
  };
  return {
    limit: parse('limit', 20, 1, 100),
    offset: parse('offset', 0, 0, 100000),
    status: query.get('status') ? status(query.get('status'), 'status') : undefined,
  };
}

export { Invalid };
