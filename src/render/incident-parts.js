import { INCIDENT_PAGE_EXTENSION, INCIDENT_STATE_LABEL, OUTPUT_FILE, STATUS_LABEL } from '../constants.js';
import { escapeHtml, renderInlineText } from './escape.js';
import { renderTime } from './layout.js';
import { TEXT } from './text.js';

export function incidentPagePath(id) {
  return `${OUTPUT_FILE.INCIDENTS_DIR}/${id}${INCIDENT_PAGE_EXTENSION}`;
}

export function componentNames(incident, components) {
  const names = new Map(components.map((component) => [component.id, component.name]));
  return incident.components.map((id) => names.get(id) ?? id);
}

export function renderParagraphs(paragraphs) {
  return paragraphs.map((paragraph) => `<p>${renderInlineText(paragraph)}</p>`).join('\n');
}

export function renderUpdates(incident) {
  return [...incident.updates]
    .reverse()
    .map(
      (update) =>
        `<div class="update">\n<p class="when"><strong>${escapeHtml(INCIDENT_STATE_LABEL[update.state])}</strong> ${renderTime(new Date(update.at))}</p>\n${renderParagraphs(update.paragraphs)}\n</div>`,
    )
    .join('\n');
}

export function renderPill(status) {
  return `<span class="pill s-${status}">${escapeHtml(STATUS_LABEL[status])}</span>`;
}

export function renderIncidentCard(incident, components, headingLevel) {
  const names = componentNames(incident, components).map(escapeHtml).join(', ');
  return `<article class="card s-${incident.impact}">
<h${headingLevel}><a href="${escapeHtml(incidentPagePath(incident.id))}">${escapeHtml(incident.title)}</a></h${headingLevel}>
<p class="meta">${renderPill(incident.impact)} ${escapeHtml(TEXT.AFFECTED)}: ${names}</p>
${renderUpdates(incident)}
</article>`;
}
