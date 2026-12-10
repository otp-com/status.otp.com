import { INCIDENT_STATE_LABEL, OUTPUT_FILE } from '../constants.js';
import { escapeHtml } from './escape.js';
import { componentNames, incidentPagePath, renderPill, renderUpdates } from './incident-parts.js';
import { renderPage, renderTime } from './layout.js';
import { TEXT } from './text.js';

const PARENT = '../';

export function renderIncidentPage({ site, components, incident, now }) {
  const names = componentNames(incident, components).map(escapeHtml).join(', ');
  const resolved = incident.resolvedAt
    ? `\n<p class="meta">${escapeHtml(TEXT.RESOLVED)} ${renderTime(new Date(incident.resolvedAt))}</p>`
    : '';

  const body = `<p><a href="${escapeHtml(`${PARENT}${OUTPUT_FILE.INDEX}`)}">${escapeHtml(TEXT.BACK_TO_STATUS)}</a></p>
<article class="card s-${incident.impact}">
<h2>${escapeHtml(incident.title)}</h2>
<p class="meta">${escapeHtml(TEXT.IMPACT)} ${renderPill(incident.impact)}</p>
<p class="meta">${escapeHtml(TEXT.CURRENT_STATE)}: ${escapeHtml(INCIDENT_STATE_LABEL[incident.state])}</p>
<p class="meta">${escapeHtml(TEXT.AFFECTED)}: ${names}</p>
<p class="meta">${escapeHtml(TEXT.STARTED)} ${renderTime(new Date(incident.startedAt))}</p>${resolved}
${renderUpdates(incident)}
</article>`;

  return renderPage({
    site,
    title: `${incident.title} | ${site.name}`,
    description: `${incident.title}: ${INCIDENT_STATE_LABEL[incident.state]}`,
    canonicalUrl: `${site.url}/${incidentPagePath(incident.id)}`,
    root: PARENT,
    body,
    now,
  });
}
