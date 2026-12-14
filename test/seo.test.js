import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMPONENTS } from '../config/components.js';
import { SITE } from '../config/site.js';
import { fixtureProbeDocument } from '../fixtures/probe.js';
import { makeIncident } from '../fixtures/incidents.js';
import { IMPACT, INCIDENT_STATE, INCIDENT_STATE_LABEL, OUTPUT_FILE, OVERALL_DESCRIPTION, STATUS } from '../src/constants.js';
import { buildSite } from '../src/build.js';
import { emptyHistory } from '../src/history.js';
import { escapeHtml, escapeXml } from '../src/render/escape.js';
import { incidentPagePath } from '../src/render/incident-parts.js';
import { TEXT } from '../src/render/text.js';

const NOW = new Date('2026-12-10T10:30:00.000Z');
const HOSTILE_TITLE = 'Delays <b> & "quoted"';
const componentIds = COMPONENTS.map((component) => component.id);

function seoSite(title = HOSTILE_TITLE) {
  const incident = makeIncident(
    {
      slug: 'seo',
      title,
      impact: IMPACT.DEGRADED,
      components: ['api'],
      updates: [{ at: new Date('2026-12-10T10:00:00.000Z'), state: INCIDENT_STATE.INVESTIGATING, paragraphs: ['Looking.'] }],
    },
    componentIds,
  );
  const { files } = buildSite({
    components: COMPONENTS,
    site: SITE,
    probeDocument: fixtureProbeDocument(NOW, COMPONENTS),
    history: emptyHistory(),
    incidents: [incident],
    now: NOW,
  });
  return { incident, index: files.get(OUTPUT_FILE.INDEX), page: files.get(incidentPagePath(incident.id)), files };
}

const metaDescription = (html) => /<meta name="description" content="([^"]*)">/.exec(html)[1];
const titleOf = (html) => /<title>([^<]*)<\/title>/.exec(html)[1];
const h1Count = (html) => html.split('<h1').length - 1;

test('SEO strings in config/site.js are pinned', () => {
  assert.equal(SITE.title, 'otp.com Status | Real-Time Service Availability');
  assert.equal(SITE.heading, 'otp.com Service Status');
  assert.equal(
    SITE.description,
    'Check otp.com service status in real time: API, panel and website availability, plus incidents and updates affecting SMS, WhatsApp, Telegram and Email delivery.',
  );
});

test('index title, static meta description and single h1 come from SITE', () => {
  const { index } = seoSite();
  assert.equal(titleOf(index), escapeHtml(SITE.title));
  assert.equal(metaDescription(index), escapeHtml(SITE.description));
  for (const status of Object.values(STATUS)) {
    assert.ok(!metaDescription(index).includes(OVERALL_DESCRIPTION[status]));
  }
  assert.equal(h1Count(index), 1);
  assert.match(index, new RegExp(`<h1[^>]*>.*${escapeHtml(SITE.heading)}.*</h1>`));
});

test('incident page has the suffixed title, report description, escaped values and single h1', () => {
  const { incident, page } = seoSite();
  const label = INCIDENT_STATE_LABEL[incident.state];
  assert.equal(titleOf(page), `${escapeHtml(HOSTILE_TITLE)}${TEXT.TITLE_SEPARATOR}${escapeHtml(SITE.name)}`);
  assert.equal(
    metaDescription(page),
    escapeHtml(`${TEXT.INCIDENT_REPORT_PREFIX} ${HOSTILE_TITLE}. ${TEXT.CURRENT_STATE_PREFIX} ${label}.`),
  );
  assert.ok(!titleOf(page).includes('<'));
  assert.ok(!metaDescription(page).includes('<'));
  assert.equal(h1Count(page), 1);
  assert.match(page, new RegExp(`<h1[^>]*>.*${escapeHtml(SITE.heading)}.*</h1>`));
});

test('incident meta description does not double sentence ending punctuation', () => {
  const cases = [
    ['API is down.', 'API is down.'],
    ['Is SMS delayed?', 'Is SMS delayed?'],
    ['Outage!', 'Outage!'],
    ['Plain title', 'Plain title.'],
  ];
  for (const [title, sentence] of cases) {
    const { incident, page } = seoSite(title);
    const label = INCIDENT_STATE_LABEL[incident.state];
    const description = metaDescription(page);
    assert.equal(description, `${TEXT.INCIDENT_REPORT_PREFIX} ${sentence} ${TEXT.CURRENT_STATE_PREFIX} ${label}.`);
    for (const doubled of ['..', '?.', '!.']) {
      assert.ok(!description.includes(doubled), `${title} ${doubled}`);
    }
  }
});

test('feed titles and author use the short site name', () => {
  const { files } = seoSite();
  const title = escapeXml(`${SITE.name} ${TEXT.FEED_SUFFIX}`);
  for (const name of [OUTPUT_FILE.FEED_ATOM, OUTPUT_FILE.FEED_RSS]) {
    assert.ok(files.get(name).includes(`<title>${title}</title>`), name);
  }
  assert.ok(files.get(OUTPUT_FILE.FEED_ATOM).includes(`<author><name>${escapeXml(SITE.name)}</name></author>`));
});
