import { DEPENDENCY_STATE, HEALTH_STATUS, PROBE_ERROR, STATUS } from './constants.js';
import { ProbeError } from './probe-error.js';

const HEALTH_STATUS_VALUES = Object.values(HEALTH_STATUS);
const DEPENDENCY_STATE_VALUES = Object.values(DEPENDENCY_STATE);

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalid() {
  return new ProbeError(PROBE_ERROR.INVALID_BODY);
}

export function parseHealth(value) {
  if (!isPlainObject(value)) throw invalid();
  const { status, redis, db, maintenance } = value;
  if (!HEALTH_STATUS_VALUES.includes(status)) throw invalid();
  if (!DEPENDENCY_STATE_VALUES.includes(redis)) throw invalid();
  if (!DEPENDENCY_STATE_VALUES.includes(db)) throw invalid();
  if (!isPlainObject(maintenance)) throw invalid();

  const flags = {};
  for (const [key, flag] of Object.entries(maintenance)) {
    if (typeof flag === 'boolean') flags[key] = flag;
  }
  return { status, redis, db, maintenance: flags };
}

export function statusFromHealth(health, maintenanceKey) {
  if (maintenanceKey !== undefined && health.maintenance[maintenanceKey] === true) {
    return STATUS.MAINTENANCE;
  }
  if (health.redis === DEPENDENCY_STATE.DOWN || health.db === DEPENDENCY_STATE.DOWN) {
    return STATUS.MAJOR_OUTAGE;
  }
  if (health.status === HEALTH_STATUS.DEGRADED) return STATUS.DEGRADED;
  return STATUS.OPERATIONAL;
}
