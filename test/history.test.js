import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HISTORY_RETENTION_DAYS, HISTORY_SCHEMA_VERSION, STATUS } from '../src/constants.js';
import {
  HistoryError,
  componentHistory,
  dayStatus,
  dayWindow,
  emptyHistory,
  formatUptime,
  parseHistory,
  pruneHistory,
  recordCheck,
  uptimeRatio,
  utcDay,
} from '../src/history.js';

const NOW = new Date('2026-12-10T10:02:11.000Z');

function historyWith(days) {
  return { schemaVersion: HISTORY_SCHEMA_VERSION, updatedAt: null, days };
}

test('emptyHistory has the current schema version and no days', () => {
  assert.deepEqual(emptyHistory(), { schemaVersion: HISTORY_SCHEMA_VERSION, updatedAt: null, days: {} });
});

test('utcDay formats in UTC', () => {
  assert.equal(utcDay(new Date('2026-12-10T23:59:59.999Z')), '2026-12-10');
  assert.equal(utcDay(new Date('2026-12-11T00:00:00.000Z')), '2026-12-11');
});

test('dayWindow has the requested length, oldest first, ending today', () => {
  const days = dayWindow(NOW);
  assert.equal(days.length, HISTORY_RETENTION_DAYS);
  assert.equal(days.at(-1), '2026-12-10');
  assert.equal(days[0], '2026-09-12');
  assert.deepEqual(days, [...days].sort());
  assert.equal(new Set(days).size, days.length);
  assert.deepEqual(dayWindow(NOW, 3), ['2026-12-08', '2026-12-09', '2026-12-10']);
});

test('dayWindow is correct across a year boundary', () => {
  assert.deepEqual(dayWindow(new Date('2027-01-02T00:00:00Z'), 4), [
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
    '2027-01-02',
  ]);
});

test('dayWindow includes a leap day', () => {
  assert.deepEqual(dayWindow(new Date('2028-03-01T12:00:00Z'), 3), ['2028-02-28', '2028-02-29', '2028-03-01']);
  assert.deepEqual(dayWindow(new Date('2027-03-01T12:00:00Z'), 2), ['2027-02-28', '2027-03-01']);
});

test('recordCheck creates day and component entries and increments', () => {
  const first = recordCheck(emptyHistory(), { api: STATUS.OPERATIONAL, panel: STATUS.MAJOR_OUTAGE }, NOW);
  assert.deepEqual(first.days['2026-12-10'], {
    api: { [STATUS.OPERATIONAL]: 1 },
    panel: { [STATUS.MAJOR_OUTAGE]: 1 },
  });
  assert.equal(first.updatedAt, NOW.toISOString());
  assert.equal(first.schemaVersion, HISTORY_SCHEMA_VERSION);

  const second = recordCheck(first, { api: STATUS.OPERATIONAL, panel: STATUS.OPERATIONAL }, NOW);
  assert.equal(second.days['2026-12-10'].api[STATUS.OPERATIONAL], 2);
  assert.equal(second.days['2026-12-10'].panel[STATUS.MAJOR_OUTAGE], 1);
  assert.equal(second.days['2026-12-10'].panel[STATUS.OPERATIONAL], 1);
});

test('recordCheck does not mutate its input', () => {
  const input = historyWith({ '2026-12-10': { api: { [STATUS.OPERATIONAL]: 5 } } });
  const snapshot = structuredClone(input);
  const output = recordCheck(input, { api: STATUS.OPERATIONAL, panel: STATUS.DEGRADED }, NOW);
  assert.deepEqual(input, snapshot);
  assert.notEqual(output.days['2026-12-10'], input.days['2026-12-10']);
  assert.notEqual(output.days['2026-12-10'].api, input.days['2026-12-10'].api);
});

test('recordCheck skips unknown status', () => {
  const output = recordCheck(emptyHistory(), { api: STATUS.UNKNOWN }, NOW);
  assert.deepEqual(output.days, {});
  assert.equal(output.updatedAt, NOW.toISOString());
});

test('checks on one UTC day aggregate and a check after midnight lands on the next day', () => {
  const late = new Date('2026-12-10T23:59:30Z');
  const early = new Date('2026-12-11T00:00:30Z');
  let history = recordCheck(emptyHistory(), { api: STATUS.OPERATIONAL }, NOW);
  history = recordCheck(history, { api: STATUS.OPERATIONAL }, late);
  history = recordCheck(history, { api: STATUS.OPERATIONAL }, early);
  assert.equal(history.days['2026-12-10'].api[STATUS.OPERATIONAL], 2);
  assert.equal(history.days['2026-12-11'].api[STATUS.OPERATIONAL], 1);
});

test('pruneHistory keeps exactly the retention window and does not mutate', () => {
  const input = historyWith({
    '2026-09-11': { api: { [STATUS.OPERATIONAL]: 1 } },
    '2026-09-12': { api: { [STATUS.OPERATIONAL]: 1 } },
    '2026-12-10': { api: { [STATUS.OPERATIONAL]: 1 } },
    '2026-12-11': { api: { [STATUS.OPERATIONAL]: 1 } },
  });
  const snapshot = structuredClone(input);
  const pruned = pruneHistory(input, NOW);
  assert.deepEqual(Object.keys(pruned.days), ['2026-09-12', '2026-12-10']);
  assert.deepEqual(input, snapshot);
  assert.equal(dayWindow(NOW)[0], '2026-09-12');
});

test('recordCheck prunes old days', () => {
  const input = historyWith({ '2026-01-01': { api: { [STATUS.OPERATIONAL]: 3 } } });
  const output = recordCheck(input, { api: STATUS.OPERATIONAL }, NOW);
  assert.deepEqual(Object.keys(output.days), ['2026-12-10']);
});

test('dayStatus picks the worst status with a positive count', () => {
  assert.equal(dayStatus({ [STATUS.OPERATIONAL]: 10, [STATUS.PARTIAL_OUTAGE]: 1 }), STATUS.PARTIAL_OUTAGE);
  assert.equal(dayStatus({ [STATUS.OPERATIONAL]: 10, [STATUS.DEGRADED]: 2 }), STATUS.DEGRADED);
  assert.equal(dayStatus({ [STATUS.OPERATIONAL]: 1, [STATUS.MAJOR_OUTAGE]: 0 }), STATUS.OPERATIONAL);
  assert.equal(dayStatus({}), STATUS.UNKNOWN);
  assert.equal(dayStatus(undefined), STATUS.UNKNOWN);
  assert.equal(dayStatus({ [STATUS.MAJOR_OUTAGE]: 0 }), STATUS.UNKNOWN);
});

test('uptimeRatio counts degraded as up and partial and major as down', () => {
  assert.equal(uptimeRatio([{ [STATUS.OPERATIONAL]: 1, [STATUS.DEGRADED]: 1 }]), 1);
  assert.equal(uptimeRatio([{ [STATUS.OPERATIONAL]: 2, [STATUS.PARTIAL_OUTAGE]: 1, [STATUS.MAJOR_OUTAGE]: 1 }]), 0.5);
});

test('uptimeRatio excludes maintenance and returns null without data', () => {
  assert.equal(uptimeRatio([{ [STATUS.MAINTENANCE]: 50 }]), null);
  assert.equal(uptimeRatio([{ [STATUS.OPERATIONAL]: 1, [STATUS.MAINTENANCE]: 50 }]), 1);
  assert.equal(uptimeRatio([]), null);
  assert.equal(uptimeRatio([undefined, {}]), null);
});

test('uptimeRatio weighs by check count, not by day', () => {
  const ratio = uptimeRatio([{ [STATUS.OPERATIONAL]: 1000 }, { [STATUS.MAJOR_OUTAGE]: 10 }, undefined]);
  assert.equal(ratio, 1000 / 1010);
});

test('formatUptime', () => {
  assert.equal(formatUptime(null), 'No data');
  assert.equal(formatUptime(1), '100%');
  assert.equal(formatUptime(0), '0%');
  assert.equal(formatUptime(0.999999), '99.99%');
  assert.equal(formatUptime(0.99999999995), '99.99%');
  assert.equal(formatUptime(0.995), '99.50%');
  assert.equal(formatUptime(0.9995), '99.95%');
  assert.equal(formatUptime(0.57), '57.00%');
  assert.equal(formatUptime(0.5), '50.00%');
  assert.equal(formatUptime(0.9999), '99.99%');
  assert.equal(formatUptime(0.123456), '12.34%');
  assert.equal(formatUptime(0.00001), '0.00%');
});

test('componentHistory covers the full window with per day and overall values', () => {
  const history = historyWith({
    '2026-12-09': { api: { [STATUS.OPERATIONAL]: 9, [STATUS.MAJOR_OUTAGE]: 1 }, panel: { [STATUS.OPERATIONAL]: 4 } },
    '2026-12-10': { api: { [STATUS.OPERATIONAL]: 10 } },
  });
  const result = componentHistory(history, 'api', NOW);
  assert.equal(result.days.length, HISTORY_RETENTION_DAYS);
  assert.equal(result.days[0].date, '2026-09-12');
  assert.deepEqual(result.days[0], { date: '2026-09-12', status: STATUS.UNKNOWN, counts: {}, uptime: null });
  assert.deepEqual(result.days.at(-2), {
    date: '2026-12-09',
    status: STATUS.MAJOR_OUTAGE,
    counts: { [STATUS.OPERATIONAL]: 9, [STATUS.MAJOR_OUTAGE]: 1 },
    uptime: 0.9,
  });
  assert.equal(result.days.at(-1).status, STATUS.OPERATIONAL);
  assert.equal(result.days.at(-1).uptime, 1);
  assert.equal(result.uptime, 19 / 20);
  assert.equal(componentHistory(history, 'missing', NOW).uptime, null);
});

test('parseHistory round trips a valid history and keeps unknown component ids', () => {
  const history = historyWith({
    '2026-12-10': { api: { [STATUS.OPERATIONAL]: 280, [STATUS.MAJOR_OUTAGE]: 2 }, removed_component: { [STATUS.DEGRADED]: 1 } },
  });
  history.updatedAt = NOW.toISOString();
  assert.deepEqual(parseHistory(JSON.stringify(history)), history);
});

test('parseHistory rejects invalid input with a HistoryError', () => {
  const day = (value) => JSON.stringify(historyWith(value));
  const cases = [
    ['{not json', /not valid JSON/],
    ['[]', /not a JSON object/],
    ['null', /not a JSON object/],
    ['"text"', /not a JSON object/],
    [day([]), /days is not an object/],
    [JSON.stringify({ schemaVersion: HISTORY_SCHEMA_VERSION, updatedAt: null }), /days is not an object/],
    [day({ '2026-1-1': {} }), /day key/],
    [day({ '2026-13-01': {} }), /day key/],
    [day({ '2026-02-30': {} }), /day key/],
    [day({ '2026-12-10': [] }), /day entry/],
    [day({ '2026-12-10': { api: [] } }), /component entry/],
    [day({ '2026-12-10': { api: { sideways: 1 } } }), /unknown status/],
    [day({ '2026-12-10': { api: { [STATUS.OPERATIONAL]: -1 } } }), /non negative integer/],
    [day({ '2026-12-10': { api: { [STATUS.OPERATIONAL]: 1.5 } } }), /non negative integer/],
    [day({ '2026-12-10': { api: { [STATUS.OPERATIONAL]: '3' } } }), /non negative integer/],
  ];
  for (const [text, pattern] of cases) {
    assert.throws(() => parseHistory(text), (error) => error instanceof HistoryError && pattern.test(error.message), text);
  }
});

test('parseHistory names found and expected schema versions', () => {
  const wrong = JSON.stringify({ schemaVersion: HISTORY_SCHEMA_VERSION + 1, updatedAt: null, days: {} });
  assert.throws(
    () => parseHistory(wrong),
    (error) =>
      error instanceof HistoryError &&
      error.message.includes(String(HISTORY_SCHEMA_VERSION + 1)) &&
      error.message.includes(`expected ${HISTORY_SCHEMA_VERSION}`),
  );
  assert.throws(() => parseHistory(JSON.stringify({ days: {} })), HistoryError);
});
