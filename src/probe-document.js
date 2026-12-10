import { PROBE_ERROR, PROBE_RESULT_SCHEMA_VERSION, STATUS } from './constants.js';
import { resolveProbeStatuses } from './status.js';

const STATUS_VALUES = Object.values(STATUS);
const PROBE_ERROR_VALUES = Object.values(PROBE_ERROR);

export class ProbeDocumentError extends Error {
  constructor(reason) {
    super(reason);
    this.name = 'ProbeDocumentError';
  }
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIsoDate(value) {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value;
}

export function parseProbeDocument(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ProbeDocumentError('probe document is not valid JSON');
  }
  if (!isPlainObject(data)) throw new ProbeDocumentError('probe document is not a JSON object');
  if (data.schemaVersion !== PROBE_RESULT_SCHEMA_VERSION) {
    throw new ProbeDocumentError(
      `unsupported probe schemaVersion ${JSON.stringify(data.schemaVersion)}, expected ${PROBE_RESULT_SCHEMA_VERSION}`,
    );
  }
  if (!isIsoDate(data.checkedAt)) throw new ProbeDocumentError('probe checkedAt is not an ISO date string');
  if (!isPlainObject(data.components)) throw new ProbeDocumentError('probe components is not an object');
  for (const entry of Object.values(data.components)) {
    if (!isPlainObject(entry) || !STATUS_VALUES.includes(entry.status)) {
      throw new ProbeDocumentError('probe component has an unknown status');
    }
    if ('error' in entry && !PROBE_ERROR_VALUES.includes(entry.error)) {
      throw new ProbeDocumentError('probe component has an unknown error class');
    }
  }
  return data;
}

export function buildProbeDocument(components, rawResults, now) {
  const statuses = resolveProbeStatuses(components, rawResults);
  const entries = {};
  for (const component of components) {
    const entry = { status: statuses[component.id] };
    const result = rawResults[component.id];
    if (result && !result.ok) entry.error = result.error;
    entries[component.id] = entry;
  }
  return {
    schemaVersion: PROBE_RESULT_SCHEMA_VERSION,
    checkedAt: now.toISOString(),
    components: entries,
  };
}
