import { PROBE_RESULT_SCHEMA_VERSION, STATUS } from '../src/constants.js';

export const FIXTURE_MAINTENANCE_COMPONENT_ID = 'panel';

export function fixtureProbeDocument(now, components) {
  const entries = {};
  for (const component of components) {
    const maintenance = component.id === FIXTURE_MAINTENANCE_COMPONENT_ID;
    entries[component.id] = { status: maintenance ? STATUS.MAINTENANCE : STATUS.OPERATIONAL };
  }
  return { schemaVersion: PROBE_RESULT_SCHEMA_VERSION, checkedAt: now.toISOString(), components: entries };
}
