import { IMPACT, INCIDENT_STATE, MS_PER_DAY, MS_PER_MINUTE } from '../src/constants.js';
import { parseIncident } from '../src/incidents.js';
import { utcDay } from '../src/history.js';

const HOUR_MS = 60 * MS_PER_MINUTE;
const ISO_SECONDS_LENGTH = 19;

function headingTime(date) {
  return `${date.toISOString().slice(0, ISO_SECONDS_LENGTH)}Z`;
}

export function incidentFileText({ title, impact, components, updates }) {
  const head = ['---', `title: ${title}`, `impact: ${impact}`, `components: ${components.join(', ')}`, '---', ''];
  const body = updates.flatMap((update) => [
    `## ${headingTime(update.at)} ${update.state}`,
    ...update.paragraphs.flatMap((paragraph) => [paragraph, '']),
  ]);
  return [...head, ...body].join('\n');
}

export function incidentFileName(startedAt, slug) {
  return `${utcDay(startedAt)}-${slug}.md`;
}

export function fixtureIncidentFiles(now) {
  const ago = (ms) => new Date(now.getTime() - ms);
  const specs = [
    {
      slug: 'whatsapp-delivery-delay',
      title: 'Delayed WhatsApp messages <partial>',
      impact: IMPACT.PARTIAL_OUTAGE,
      components: ['whatsapp'],
      updates: [
        { at: ago(40 * MS_PER_MINUTE), state: INCIDENT_STATE.INVESTIGATING, paragraphs: ['Some WhatsApp messages take longer than 30s to arrive & we are investigating.'] },
        { at: ago(15 * MS_PER_MINUTE), state: INCIDENT_STATE.IDENTIFIED, paragraphs: ['The messaging provider reported a "capacity" problem.\nWe are rerouting traffic.'] },
      ],
    },
    {
      slug: 'api-and-panel-outage',
      title: 'API and Panel unavailable',
      impact: IMPACT.MAJOR_OUTAGE,
      components: ['api', 'panel'],
      updates: [
        { at: ago(MS_PER_DAY + 4 * HOUR_MS), state: INCIDENT_STATE.INVESTIGATING, paragraphs: ['Requests to the API and the Panel are failing.'] },
        { at: ago(MS_PER_DAY + 3 * HOUR_MS), state: INCIDENT_STATE.IDENTIFIED, paragraphs: ['A failed database migration is the cause.'] },
        { at: ago(MS_PER_DAY + 2 * HOUR_MS), state: INCIDENT_STATE.MONITORING, paragraphs: ["The migration was rolled back and it's recovering."] },
        { at: ago(MS_PER_DAY + HOUR_MS), state: INCIDENT_STATE.RESOLVED, paragraphs: ['Everything is back to normal.'] },
      ],
    },
    {
      slug: 'api-slow-responses',
      title: 'Slow API responses',
      impact: IMPACT.DEGRADED,
      components: ['api'],
      updates: [
        { at: ago(5 * MS_PER_DAY + 2 * HOUR_MS), state: INCIDENT_STATE.INVESTIGATING, paragraphs: ['API responses arrive late.', 'Requests themselves succeed.'] },
        { at: ago(5 * MS_PER_DAY + HOUR_MS), state: INCIDENT_STATE.RESOLVED, paragraphs: ['Response times are back to normal.'] },
      ],
    },
    {
      slug: 'panel-login-errors',
      title: 'Panel login errors for some users',
      impact: IMPACT.DEGRADED,
      components: ['panel'],
      updates: [
        { at: ago(30 * MS_PER_DAY + 2 * HOUR_MS), state: INCIDENT_STATE.IDENTIFIED, paragraphs: ['An expired certificate caused login errors.'] },
        { at: ago(30 * MS_PER_DAY + HOUR_MS), state: INCIDENT_STATE.RESOLVED, paragraphs: ['The certificate was renewed.'] },
      ],
    },
  ];
  return specs.map((spec) => ({
    fileName: incidentFileName(spec.updates[0].at, spec.slug),
    text: incidentFileText(spec),
  }));
}

export function makeIncident({ slug, ...spec }, componentIds) {
  return parseIncident(incidentFileText(spec), incidentFileName(spec.updates[0].at, slug), { componentIds });
}

export function parseIncidentFiles(files, componentIds) {
  return files
    .map(({ fileName, text }) => parseIncident(text, fileName, { componentIds }))
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
}
