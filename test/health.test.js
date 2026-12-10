import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEPENDENCY_STATE, HEALTH_STATUS, PROBE_ERROR, STATUS } from '../src/constants.js';
import { parseHealth, statusFromHealth } from '../src/health.js';
import { ProbeError } from '../src/probe-error.js';

const KEY = 'panel';
const OTHER_KEY = 'api';

function health(overrides = {}) {
  return {
    status: HEALTH_STATUS.OK,
    redis: DEPENDENCY_STATE.UP,
    db: DEPENDENCY_STATE.UP,
    maintenance: {},
    ...overrides,
  };
}

test('ok with all dependencies up is operational', () => {
  assert.equal(statusFromHealth(health(), KEY), STATUS.OPERATIONAL);
});

test('degraded health status is degraded', () => {
  assert.equal(statusFromHealth(health({ status: HEALTH_STATUS.DEGRADED }), KEY), STATUS.DEGRADED);
});

test('redis down is major outage', () => {
  assert.equal(statusFromHealth(health({ redis: DEPENDENCY_STATE.DOWN }), KEY), STATUS.MAJOR_OUTAGE);
});

test('db down is major outage', () => {
  assert.equal(statusFromHealth(health({ db: DEPENDENCY_STATE.DOWN }), KEY), STATUS.MAJOR_OUTAGE);
});

test('maintenance flag for the key wins over every other signal', () => {
  const value = health({
    status: HEALTH_STATUS.DEGRADED,
    redis: DEPENDENCY_STATE.DOWN,
    db: DEPENDENCY_STATE.DOWN,
    maintenance: { [KEY]: true },
  });
  assert.equal(statusFromHealth(value, KEY), STATUS.MAINTENANCE);
});

test('maintenance flag for a different key is ignored', () => {
  const value = health({ maintenance: { [OTHER_KEY]: true } });
  assert.equal(statusFromHealth(value, KEY), STATUS.OPERATIONAL);
});

test('no maintenance key never selects maintenance', () => {
  const value = health({ maintenance: { [KEY]: true } });
  assert.equal(statusFromHealth(value, undefined), STATUS.OPERATIONAL);
});

test('unknown extra fields are ignored', () => {
  const parsed = parseHealth({
    ...health({ maintenance: { [KEY]: false, future: true } }),
    uptime: 42,
  });
  assert.deepEqual(parsed, health({ maintenance: { [KEY]: false, future: true } }));
});

test('non boolean maintenance values are ignored', () => {
  const parsed = parseHealth(health({ maintenance: { [KEY]: false, window: '02:00 to 04:00', jobs: null, nested: { a: true } } }));
  assert.deepEqual(parsed.maintenance, { [KEY]: false });
  assert.equal(statusFromHealth(parsed, KEY), STATUS.OPERATIONAL);
});

test('a string maintenance flag does not put the component in maintenance', () => {
  const parsed = parseHealth(health({ maintenance: { [KEY]: 'true' } }));
  assert.deepEqual(parsed.maintenance, {});
  assert.equal(statusFromHealth(parsed, KEY), STATUS.OPERATIONAL);
});

test('a missing maintenance flag means false', () => {
  const parsed = parseHealth(health());
  assert.equal(statusFromHealth(parsed, KEY), STATUS.OPERATIONAL);
});

const INVALID_BODIES = {
  'not an object': 'ok',
  null: null,
  array: [],
  'missing status': { redis: DEPENDENCY_STATE.UP, db: DEPENDENCY_STATE.UP, maintenance: {} },
  'unknown status value': health({ status: 'sideways' }),
  'missing redis': { status: HEALTH_STATUS.OK, db: DEPENDENCY_STATE.UP, maintenance: {} },
  'bad db value': health({ db: 'sideways' }),
  'missing maintenance': { status: HEALTH_STATUS.OK, redis: DEPENDENCY_STATE.UP, db: DEPENDENCY_STATE.UP },
  'maintenance not an object': health({ maintenance: 'none' }),
};

for (const [name, body] of Object.entries(INVALID_BODIES)) {
  test(`invalid body (${name}) throws invalid_body`, () => {
    assert.throws(
      () => parseHealth(body),
      (error) => error instanceof ProbeError && error.kind === PROBE_ERROR.INVALID_BODY,
    );
  });
}
