import {
  HISTORY_RETENTION_DAYS,
  HISTORY_SCHEMA_VERSION,
  ISO_DAY_LENGTH,
  MS_PER_DAY,
  STATUS,
  UPTIME_DECIMALS,
  UPTIME_DOWN_STATUSES,
  UPTIME_FLOOR_EPSILON,
  UPTIME_FULL_RATIO,
  UPTIME_NO_DATA_LABEL,
  UPTIME_PERCENT_SCALE,
  UPTIME_PERCENT_SUFFIX,
  UPTIME_UP_STATUSES,
  UPTIME_ZERO_RATIO,
} from './constants.js';
import { worstStatus } from './status.js';

const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const VALID_STATUSES = new Set(Object.values(STATUS));

export class HistoryError extends Error {
  constructor(reason) {
    super(reason);
    this.name = 'HistoryError';
  }
}

export function emptyHistory() {
  return { schemaVersion: HISTORY_SCHEMA_VERSION, updatedAt: null, days: {} };
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRealDay(key) {
  if (!DAY_KEY_PATTERN.test(key)) return false;
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return utcDay(date) === key;
}

export function parseHistory(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new HistoryError('history is not valid JSON');
  }
  if (!isPlainObject(data)) throw new HistoryError('history is not a JSON object');
  if (data.schemaVersion !== HISTORY_SCHEMA_VERSION) {
    throw new HistoryError(
      `unsupported history schemaVersion ${JSON.stringify(data.schemaVersion)}, expected ${HISTORY_SCHEMA_VERSION}`,
    );
  }
  if (!isPlainObject(data.days)) throw new HistoryError('history days is not an object');

  for (const [day, components] of Object.entries(data.days)) {
    if (!isRealDay(day)) throw new HistoryError('history contains a day key that is not a real YYYY-MM-DD date');
    if (!isPlainObject(components)) throw new HistoryError('history contains a day entry that is not an object');
    for (const counts of Object.values(components)) {
      if (!isPlainObject(counts)) throw new HistoryError('history contains a component entry that is not an object');
      for (const [status, count] of Object.entries(counts)) {
        if (!VALID_STATUSES.has(status)) throw new HistoryError('history contains an unknown status key');
        if (!Number.isInteger(count) || count < 0) {
          throw new HistoryError('history contains a count that is not a non negative integer');
        }
      }
    }
  }
  return data;
}

export function utcDay(date) {
  return date.toISOString().slice(0, ISO_DAY_LENGTH);
}

export function dayWindow(now, length = HISTORY_RETENTION_DAYS) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const days = [];
  for (let back = length - 1; back >= 0; back -= 1) {
    days.push(utcDay(new Date(today - back * MS_PER_DAY)));
  }
  return days;
}

export function pruneHistory(history, now) {
  const keep = new Set(dayWindow(now));
  const days = {};
  for (const [day, components] of Object.entries(history.days)) {
    if (keep.has(day)) days[day] = structuredClone(components);
  }
  return { ...history, days };
}

export function recordCheck(history, componentStatuses, now) {
  const next = structuredClone(history);
  const today = utcDay(now);
  for (const [componentId, status] of Object.entries(componentStatuses)) {
    if (status === STATUS.UNKNOWN) continue;
    const day = (next.days[today] ??= {});
    const counts = (day[componentId] ??= {});
    counts[status] = (counts[status] ?? 0) + 1;
  }
  next.updatedAt = now.toISOString();
  return pruneHistory(next, now);
}

export function dayStatus(counts) {
  const present = Object.entries(counts ?? {})
    .filter(([, count]) => count > 0)
    .map(([status]) => status);
  return worstStatus(present);
}

function sumCounts(counts, statuses) {
  return statuses.reduce((total, status) => total + (counts?.[status] ?? 0), 0);
}

export function uptimeRatio(countsList) {
  let up = 0;
  let down = 0;
  for (const counts of countsList) {
    up += sumCounts(counts, UPTIME_UP_STATUSES);
    down += sumCounts(counts, UPTIME_DOWN_STATUSES);
  }
  if (up + down === 0) return null;
  return up / (up + down);
}

export function formatUptime(ratio) {
  if (ratio === null) return UPTIME_NO_DATA_LABEL;
  if (ratio >= UPTIME_FULL_RATIO) return `${UPTIME_PERCENT_SCALE}${UPTIME_PERCENT_SUFFIX}`;
  if (ratio <= UPTIME_ZERO_RATIO) return `${UPTIME_ZERO_RATIO}${UPTIME_PERCENT_SUFFIX}`;

  const factor = 10 ** UPTIME_DECIMALS;
  const scale = UPTIME_PERCENT_SCALE * factor;
  // The epsilon absorbs binary float error such as 0.57 * 10000; the cap keeps a non 100 ratio below 100.
  const scaled = Math.min(Math.floor(ratio * scale + UPTIME_FLOOR_EPSILON), scale - 1);
  const whole = Math.floor(scaled / factor);
  const fraction = String(scaled % factor).padStart(UPTIME_DECIMALS, '0');
  return `${whole}.${fraction}${UPTIME_PERCENT_SUFFIX}`;
}

export function componentHistory(history, componentId, now) {
  const days = dayWindow(now).map((date) => {
    const counts = history.days[date]?.[componentId] ?? {};
    return { date, status: dayStatus(counts), counts, uptime: uptimeRatio([counts]) };
  });
  return { days, uptime: uptimeRatio(days.map((day) => day.counts)) };
}
