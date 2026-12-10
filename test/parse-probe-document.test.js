import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMPONENTS } from '../config/components.js';
import { PROBE_ERROR, PROBE_RESULT_SCHEMA_VERSION, STATUS } from '../src/constants.js';
import { buildProbeDocument, parseProbeDocument } from '../src/probe-document.js';

const NOW = new Date('2026-01-02T03:04:05.000Z');

function valid() {
  return {
    schemaVersion: PROBE_RESULT_SCHEMA_VERSION,
    checkedAt: NOW.toISOString(),
    components: { api: { status: STATUS.MAJOR_OUTAGE, error: PROBE_ERROR.TIMEOUT }, website: { status: STATUS.OPERATIONAL } },
  };
}

const parse = (value) => parseProbeDocument(JSON.stringify(value));

test('a built probe document round trips through the parser', () => {
  const document = buildProbeDocument(COMPONENTS, {}, NOW);
  assert.deepEqual(parse(document), document);
});

test('a valid document with an error class parses', () => {
  assert.deepEqual(parse(valid()), valid());
});

test('invalid documents are rejected with a reason', () => {
  const cases = [
    () => parseProbeDocument('not json'),
    () => parse([]),
    () => parse({ ...valid(), schemaVersion: PROBE_RESULT_SCHEMA_VERSION + 1 }),
    () => parse({ ...valid(), checkedAt: 'yesterday' }),
    () => parse({ ...valid(), checkedAt: 5 }),
    () => parse({ ...valid(), components: [] }),
    () => parse({ ...valid(), components: { api: { status: 'fine' } } }),
    () => parse({ ...valid(), components: { api: { status: STATUS.OPERATIONAL, error: 'boom' } } }),
  ];
  for (const attempt of cases) assert.throws(attempt, Error);
});
