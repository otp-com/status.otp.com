import { HISTORY_SCHEMA_VERSION, STATUS } from '../src/constants.js';
import { listedComponents } from '../src/components.js';
import { dayWindow } from '../src/history.js';
import { FIXTURE_MAINTENANCE_COMPONENT_ID } from './probe.js';

const SEED = 0x5eed;
const MIN_CHECKS = 250;
const CHECK_SPREAD = 41;
const EMPTY_OLDEST_DAYS = 20;

// Each event degrades one day of one component, picked by index so no component list is hardcoded.
const EVENTS = Object.freeze([
  { daysBack: 3, componentIndex: 0, status: STATUS.DEGRADED, checks: 9 },
  { daysBack: 12, componentIndex: 1, status: STATUS.PARTIAL_OUTAGE, checks: 14 },
  { daysBack: 17, componentIndex: 3, status: STATUS.DEGRADED, checks: 20 },
  { daysBack: 25, componentIndex: 0, status: STATUS.MAJOR_OUTAGE, checks: 30 },
  { daysBack: 40, componentIndex: 2, status: STATUS.PARTIAL_OUTAGE, checks: 11 },
  { daysBack: 61, componentIndex: 4, status: STATUS.DEGRADED, checks: 16 },
]);
const MAINTENANCE_DAYS_BACK = 33;
const MAINTENANCE_CHECKS = 40;

function mulberry32(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function fixtureHistory(now, allComponents) {
  const components = listedComponents(allComponents);
  const random = mulberry32(SEED);
  const window = dayWindow(now);
  const emptyComponent = components.at(-1);
  const days = {};

  window.forEach((day, index) => {
    const daysBack = window.length - 1 - index;
    days[day] = {};
    components.forEach((component, componentIndex) => {
      const total = MIN_CHECKS + Math.floor(random() * CHECK_SPREAD);
      if (component === emptyComponent && daysBack >= window.length - EMPTY_OLDEST_DAYS) return;

      const counts = {};
      let operational = total;
      const event = EVENTS.find((e) => e.daysBack === daysBack && e.componentIndex % components.length === componentIndex);
      if (event) {
        counts[event.status] = event.checks;
        operational -= event.checks;
      }
      if (daysBack === MAINTENANCE_DAYS_BACK && component.id === FIXTURE_MAINTENANCE_COMPONENT_ID) {
        counts[STATUS.MAINTENANCE] = MAINTENANCE_CHECKS;
        operational -= MAINTENANCE_CHECKS;
      }
      days[day][component.id] = { [STATUS.OPERATIONAL]: operational, ...counts };
    });
  });

  return { schemaVersion: HISTORY_SCHEMA_VERSION, updatedAt: now.toISOString(), days };
}
