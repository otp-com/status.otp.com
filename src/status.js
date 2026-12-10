import { COMPONENT_KIND, OVERALL_DESCRIPTION, STATUS, STATUS_SEVERITY } from './constants.js';
import { statusFromHealth } from './health.js';

export function worstStatus(statuses) {
  let worst = STATUS.UNKNOWN;
  for (const status of statuses) {
    if (STATUS_SEVERITY.indexOf(status) > STATUS_SEVERITY.indexOf(worst)) worst = status;
  }
  return worst;
}

export function resolveProbeStatuses(components, rawResults) {
  const healthSource = components.find(
    (component) => component.kind === COMPONENT_KIND.API_HEALTH && rawResults[component.id]?.ok,
  );
  const health = healthSource ? rawResults[healthSource.id].health : undefined;

  const statuses = {};
  for (const component of components) {
    const result = rawResults[component.id];
    if (component.maintenanceKey && health?.maintenance[component.maintenanceKey] === true) {
      statuses[component.id] = STATUS.MAINTENANCE;
    } else if (component.env && !result) {
      statuses[component.id] = STATUS.UNKNOWN;
    } else if (component.kind === COMPONENT_KIND.API_HEALTH) {
      statuses[component.id] = result.ok
        ? statusFromHealth(result.health, component.maintenanceKey)
        : STATUS.MAJOR_OUTAGE;
    } else if (component.kind === COMPONENT_KIND.HTTP_OK) {
      statuses[component.id] = result.ok ? STATUS.OPERATIONAL : STATUS.MAJOR_OUTAGE;
    } else {
      statuses[component.id] = STATUS.OPERATIONAL;
    }
  }
  return statuses;
}

export function mergeComponentStatuses(components, probeStatuses, incidents) {
  const merged = {};
  for (const component of components) {
    const impacts = incidents
      .filter((incident) => !incident.resolved && incident.components.includes(component.id))
      .map((incident) => incident.impact);
    merged[component.id] = worstStatus([probeStatuses[component.id] ?? STATUS.UNKNOWN, ...impacts]);
  }
  return merged;
}

export function overallStatus(componentStatuses) {
  const status = worstStatus(Object.values(componentStatuses));
  return { status, description: OVERALL_DESCRIPTION[status] };
}
