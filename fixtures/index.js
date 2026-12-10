import { COMPONENTS } from '../config/components.js';
import { SITE } from '../config/site.js';
import { buildSite } from '../src/build.js';
import { fixtureHistory } from './history.js';
import { fixtureIncidentFiles, parseIncidentFiles } from './incidents.js';
import { fixtureProbeDocument } from './probe.js';

export function buildFixtureSite(now) {
  const componentIds = COMPONENTS.map((component) => component.id);
  return buildSite({
    components: COMPONENTS,
    site: SITE,
    probeDocument: fixtureProbeDocument(now, COMPONENTS),
    history: fixtureHistory(now, COMPONENTS),
    incidents: parseIncidentFiles(fixtureIncidentFiles(now), componentIds),
    now,
  });
}
