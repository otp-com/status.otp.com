import { OUTPUT_FILE, STATUS, STATUS_JSON_SCHEMA_VERSION } from './constants.js';
import { listedComponents } from './components.js';
import { recordCheck } from './history.js';
import { mergeComponentStatuses, overallStatus } from './status.js';
import { renderAtom, renderRss } from './render/feeds.js';
import { renderIncidentPage } from './render/incident-page.js';
import { incidentPagePath } from './render/incident-parts.js';
import { renderIndexPage } from './render/index-page.js';

const JSON_INDENT = 2;

function buildStatusDocument({ components, site, probeDocument, shown, overall, incidents, now }) {
  return {
    schemaVersion: STATUS_JSON_SCHEMA_VERSION,
    generatedAt: now.toISOString(),
    checkedAt: probeDocument.checkedAt,
    overall,
    components: listedComponents(components).map((component) => ({
      id: component.id,
      name: component.name,
      status: shown[component.id],
    })),
    openIncidents: incidents
      .filter((incident) => !incident.resolved)
      .map((incident) => ({
        id: incident.id,
        title: incident.title,
        impact: incident.impact,
        state: incident.state,
        components: incident.components,
        startedAt: incident.startedAt,
        updatedAt: incident.updatedAt,
        url: `${site.url}/${incidentPagePath(incident.id)}`,
      })),
  };
}

export function buildSite({ components, site, probeDocument, history, incidents, now }) {
  const probeStatuses = {};
  for (const component of components) {
    probeStatuses[component.id] = probeDocument.components[component.id]?.status ?? STATUS.UNKNOWN;
  }
  const shown = mergeComponentStatuses(components, probeStatuses, incidents);
  const overall = overallStatus(shown);
  const shownListed = Object.fromEntries(
    listedComponents(components).map((component) => [component.id, shown[component.id]]),
  );
  const updatedHistory = recordCheck(history, shownListed, new Date(probeDocument.checkedAt));

  const statusDocument = buildStatusDocument({ components, site, probeDocument, shown, overall, incidents, now });

  const files = new Map();
  files.set(
    OUTPUT_FILE.INDEX,
    renderIndexPage({ site, components, shown, overall, history: updatedHistory, incidents, probeDocument, now }),
  );
  files.set(OUTPUT_FILE.STATUS_JSON, `${JSON.stringify(statusDocument, null, JSON_INDENT)}\n`);
  files.set(OUTPUT_FILE.FEED_ATOM, renderAtom({ site, incidents }));
  files.set(OUTPUT_FILE.FEED_RSS, renderRss({ site, incidents }));
  for (const incident of incidents) {
    files.set(incidentPagePath(incident.id), renderIncidentPage({ site, components, incident, now }));
  }

  return { files, history: updatedHistory, statusDocument };
}
