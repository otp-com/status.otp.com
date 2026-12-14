import {
  ARIA_MAX_LISTED_DAYS,
  HEADING_LEVEL,
  HISTORY_RETENTION_DAYS,
  OUTPUT_FILE,
  PAST_INCIDENT_DAYS,
  STATUS,
  STATUS_LABEL,
} from '../constants.js';
import { listedComponents } from '../components.js';
import { componentHistory, dayWindow, formatUptime, utcDay } from '../history.js';
import { escapeHtml } from './escape.js';
import { renderIcon } from './icons.js';
import { renderIncidentCard } from './incident-parts.js';
import { formatDay } from './format.js';
import { renderPage, renderTime } from './layout.js';
import { TEXT } from './text.js';

const NON_REPORTED_STATUSES = new Set([STATUS.OPERATIONAL, STATUS.UNKNOWN]);

function renderStatusLabel(status) {
  return `<span class="state s-${status}">${renderIcon(status)}<span>${escapeHtml(STATUS_LABEL[status])}</span></span>`;
}

function cellTitle(day) {
  if (day.uptime === null) return `${day.date}: ${STATUS_LABEL[day.status]}`;
  return `${day.date}: ${STATUS_LABEL[day.status]}, ${formatUptime(day.uptime)} ${TEXT.UPTIME_WORD}`;
}

function uptimeText(ratio) {
  return ratio === null ? formatUptime(ratio) : `${formatUptime(ratio)} ${TEXT.UPTIME_WORD}`;
}

function barAlternative(name, history) {
  const issues = history.days.filter((day) => !NON_REPORTED_STATUSES.has(day.status)).reverse();
  const summary = `${name}: ${uptimeText(history.uptime)} ${TEXT.ALT_OVER_THE_LAST} ${HISTORY_RETENTION_DAYS} ${TEXT.ALT_DAYS}.`;
  if (issues.length === 0) return `${summary} ${TEXT.NO_INCIDENTS_RECORDED}`;
  const listed = issues
    .slice(0, ARIA_MAX_LISTED_DAYS)
    .map((day) => `${day.date} ${STATUS_LABEL[day.status]}`)
    .join(', ');
  const more = issues.length - ARIA_MAX_LISTED_DAYS;
  const remainder = more > 0 ? `, ${TEXT.ALT_AND} ${more} ${TEXT.ALT_MORE}` : '';
  return `${summary} ${TEXT.ALT_DAYS_WITH_ISSUES}: ${listed}${remainder}.`;
}

function renderComponentRow(component, shown, history) {
  const cells = history.days
    .map((day) => `<span class="cell s-${day.status}" title="${escapeHtml(cellTitle(day))}"></span>`)
    .join('');
  return `<li>
<div class="row-head"><span>${escapeHtml(component.name)}</span>${renderStatusLabel(shown)}</div>
<div class="bar" role="img" aria-label="${escapeHtml(barAlternative(component.name, history))}">${cells}</div>
<div class="caps"><span><span class="cap-wide">${escapeHtml(TEXT.BAR_START_WIDE)}</span><span class="cap-narrow">${escapeHtml(TEXT.BAR_START_NARROW)}</span></span><span>${escapeHtml(uptimeText(history.uptime))}</span><span>${escapeHtml(TEXT.BAR_END)}</span></div>
</li>`;
}

function renderLegend() {
  const items = Object.values(STATUS)
    .map((status) => `<li class="s-${status}">${renderIcon(status)}<span>${escapeHtml(STATUS_LABEL[status])}</span></li>`)
    .join('\n');
  return `<ul class="legend" aria-label="${escapeHtml(TEXT.LEGEND)}">\n${items}\n</ul>`;
}

function renderOpenIncidents(open, components) {
  if (open.length === 0) return '';
  const cards = open.map((incident) => renderIncidentCard(incident, components, HEADING_LEVEL.OPEN_INCIDENT)).join('\n');
  return `<section>\n<h2>${escapeHtml(TEXT.OPEN_INCIDENTS_HEADING)}</h2>\n${cards}\n</section>`;
}

function renderPastIncidents(incidents, components, now) {
  const days = dayWindow(now, PAST_INCIDENT_DAYS).reverse();
  const sections = days
    .map((day) => {
      const started = incidents.filter((incident) => utcDay(new Date(incident.startedAt)) === day);
      const content =
        started.length === 0
          ? `<p class="muted">${escapeHtml(TEXT.NO_INCIDENTS)}</p>`
          : started.map((incident) => renderIncidentCard(incident, components, HEADING_LEVEL.PAST_INCIDENT)).join('\n');
      return `<div>\n<h3>${escapeHtml(formatDay(new Date(`${day}T00:00:00Z`)))}</h3>\n${content}\n</div>`;
    })
    .join('\n');
  return `<section>\n<h2>${escapeHtml(TEXT.PAST_INCIDENTS_HEADING)}</h2>\n${sections}\n</section>`;
}

function renderFooter(probeDocument, now) {
  const links = [
    [OUTPUT_FILE.STATUS_JSON, TEXT.LINK_STATUS_JSON],
    [OUTPUT_FILE.FEED_ATOM, TEXT.LINK_ATOM],
    [OUTPUT_FILE.FEED_RSS, TEXT.LINK_RSS],
  ]
    .map(([href, label]) => `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`)
    .join('\n');
  return `<footer class="site-footer">
<p>${escapeHtml(TEXT.LAST_CHECKED)} ${renderTime(new Date(probeDocument.checkedAt))}</p>
<p>${escapeHtml(TEXT.PAGE_GENERATED)} ${renderTime(now)}</p>
<nav>
${links}
</nav>
</footer>`;
}

export function renderIndexPage({ site, components, shown, overall, history, incidents, probeDocument, now }) {
  const rows = listedComponents(components)
    .map((component) =>
      renderComponentRow(component, shown[component.id], componentHistory(history, component.id, now)),
    )
    .join('\n');
  const open = incidents.filter((incident) => !incident.resolved);

  const body = `<section class="banner s-${overall.status}">${renderIcon(overall.status)}<p>${escapeHtml(overall.description)}</p></section>
${renderOpenIncidents(open, components)}
<section>
<h2>${escapeHtml(TEXT.COMPONENTS_HEADING)}</h2>
<ul class="list">
${rows}
</ul>
${renderLegend()}
</section>
${renderPastIncidents(incidents, components, now)}
${renderFooter(probeDocument, now)}`;

  return renderPage({
    site,
    title: site.name,
    description: `${site.name}: ${overall.description}`,
    canonicalUrl: `${site.url}/`,
    root: '',
    body,
    now,
  });
}
