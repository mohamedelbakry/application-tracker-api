import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Invalid, validateCreate, validatePatch, validatePagination } from '../src/validate.js';

describe('validateCreate', () => {
  it('trims whitespace and fills the default status', () => {
    const value = validateCreate({
      company: '  OpenTrain  ',
      role: 'Engineer',
      applied_on: '2026-12-01',
    });
    assert.equal(value.company, 'OpenTrain');
    assert.equal(value.status, 'applied');
    assert.equal(value.notes, null);
  });

  it('throws Invalid with the field name', () => {
    assert.throws(
      () => validateCreate({ role: 'Engineer', applied_on: '2026-12-01' }),
      (err) => err instanceof Invalid && err.field === 'company',
    );
  });

  it('rejects a body that is not an object', () => {
    assert.throws(() => validateCreate([]), Invalid);
    assert.throws(() => validateCreate(null), Invalid);
  });

  it('rejects text longer than the limit', () => {
    assert.throws(() => validateCreate({ company: 'x'.repeat(201), role: 'r', applied_on: '2026-12-01' }), Invalid);
  });
});

describe('validatePatch', () => {
  it('accepts a single field', () => {
    assert.deepEqual(validatePatch({ status: 'offer' }), { status: 'offer' });
  });

  it('rejects an empty patch', () => {
    assert.throws(() => validatePatch({}), Invalid);
  });

  it('rejects an unknown status', () => {
    assert.throws(() => validatePatch({ status: 'hired' }), Invalid);
  });
});

describe('validatePagination', () => {
  it('applies defaults', () => {
    assert.deepEqual(validatePagination(new URLSearchParams()), { limit: 20, offset: 0, status: undefined });
  });

  it('reads valid values', () => {
    const value = validatePagination(new URLSearchParams('limit=5&offset=10&status=offer'));
    assert.deepEqual(value, { limit: 5, offset: 10, status: 'offer' });
  });

  it('rejects out-of-range and non-integer values', () => {
    assert.throws(() => validatePagination(new URLSearchParams('limit=0')), Invalid);
    assert.throws(() => validatePagination(new URLSearchParams('offset=abc')), Invalid);
    assert.throws(() => validatePagination(new URLSearchParams('limit=1.5')), Invalid);
  });
});
