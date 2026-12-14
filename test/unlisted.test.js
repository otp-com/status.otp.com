import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMPONENTS } from '../config/components.js';
import { SITE } from '../config/site.js';
import { buildFixtureSite } from '../fixtures/index.js';
import { fixtureIncidentFiles, makeIncident, parseIncidentFiles } from '../fixtures/incidents.js';
import { fixtureProbeDocument } from '../fixtures/probe.js';
import { buildSite } from '../src/build.js';
import { isListed, listedComponents } from '../src/components.js';
import {
  COMPONENT_KIND,
  DEFAULT_INCIDENTS_DIR,
  IMPACT,
  INCIDENT_STATE,
  MS_PER_DAY,
  MS_PER_MINUTE,
  OUTPUT_FILE,
  OVERALL_DESCRIPTION,
  STATUS,
  STATUS_LABEL,
  STATUS_SEVERITY,
} from '../src/constants.js';
import { emptyHistory, utcDay } from '../src/history.js';
import { readIncidents } from '../src/incidents.js';
import { incidentPagePath } from '../src/render/incident-parts.js';
import { TEXT } from '../src/render/text.js';

const NOW = new Date('2026-12-10T10:30:00.000Z');
const CHECKED_AT = new Date('2026-12-10T10:28:00.000Z');
const HOUR_MS = 60 * MS_PER_MINUTE;
const LISTED_API = { id: 'local-api', name: 'Local API', kind: COMPONENT_KIND.API_HEALTH, env: 'LOCAL_API_URL' };
const LISTED_HTTP = { id: 'local-http', name: 'Local HTTP', kind: COMPONENT_KIND.HTTP_OK, env: 'LOCAL_HTTP_URL' };
const UNLISTED = { id: 'local-hidden', name: 'Hidden Service Name', kind: COMPONENT_KIND.MANUAL, listed: false };
const LOCAL_COMPONENTS = Object.freeze([LISTED_API, LISTED_HTTP, UNLISTED]);
const LISTED_IDS = [LISTED_API.id, LISTED_HTTP.id];
const ALL_IDS = LOCAL_COMPONENTS.map((component) => component.id);
const REAL_LISTED_IDS = ['api', 'panel', 'website'];
const REAL_SMS_ID = 'sms';
const REAL_WHATSAPP_ID = 'whatsapp';
const REAL_EMAIL_ID = 'email';
const REAL_UNLISTED_IDS = [REAL_SMS_ID, REAL_WHATSAPP_ID, 'telegram', REAL_EMAIL_ID];
const REAL_UNLISTED = COMPONENTS.find((component) => component.id === REAL_WHATSAPP_ID);

function probe(components = LOCAL_COMPONENTS) {
  const document = fixtureProbeDocument(CHECKED_AT, components);
  for (const component of components) document.components[component.id] = { status: STATUS.OPERATIONAL };
  return document;
}

function incident({ components, impact = IMPACT.PARTIAL_OUTAGE, resolved = false, ids = ALL_IDS }) {
  const start = new Date(NOW.getTime() - HOUR_MS);
  const updates = [{ at: start, state: INCIDENT_STATE.INVESTIGATING, paragraphs: ['Looking into it.'] }];
  if (resolved) {
    updates.push({ at: new Date(start.getTime() + MS_PER_MINUTE), state: INCIDENT_STATE.RESOLVED, paragraphs: ['Done.'] });
  }
  return makeIncident({ slug: 'hidden-issue', title: 'Hidden issue', impact, components, updates }, ids);
}

function build(incidents = [], probeDocument = probe()) {
  const result = buildSite({
    components: LOCAL_COMPONENTS,
    site: SITE,
    probeDocument,
    history: emptyHistory(),
    incidents,
    now: NOW,
  });
  const index = result.files.get(OUTPUT_FILE.INDEX);
  const document = JSON.parse(result.files.get(OUTPUT_FILE.STATUS_JSON));
  return { ...result, index, document, day: result.history.days[utcDay(CHECKED_AT)] };
}

function statusOf(document, id) {
  return document.components.find((component) => component.id === id).status;
}

function rowCount(index) {
  return index.split('<div class="row-head">').length - 1;
}

function barCount(index) {
  return index.split('<div class="bar"').length - 1;
}

test('components are listed by default and listed false hides them, keeping order', () => {
  assert.equal(isListed(LISTED_API), true);
  assert.equal(isListed(UNLISTED), false);
  assert.deepEqual(listedComponents(LOCAL_COMPONENTS), [LISTED_API, LISTED_HTTP]);
  assert.deepEqual(listedComponents([UNLISTED, LISTED_HTTP, LISTED_API]), [LISTED_HTTP, LISTED_API]);
});

test('without incidents only listed components get rows, bars, json entries and history', () => {
  const { index, document, history, day } = build();
  assert.equal(rowCount(index), LISTED_IDS.length);
  assert.equal(barCount(index), LISTED_IDS.length);
  assert.ok(!index.includes(UNLISTED.name));
  assert.deepEqual(document.components.map((component) => component.id), LISTED_IDS);
  assert.deepEqual(Object.keys(day), LISTED_IDS);
  assert.ok(Object.values(history.days).every((entry) => !(UNLISTED.id in entry)));
  assert.equal(document.overall.status, STATUS.OPERATIONAL);
});

test('an open incident naming only the unlisted component drives the banner and shows its name', () => {
  const open = incident({ components: [UNLISTED.id] });
  const { files, index, document, day } = build([open]);
  assert.equal(document.overall.status, STATUS.PARTIAL_OUTAGE);
  assert.ok(index.includes(`banner s-${STATUS.PARTIAL_OUTAGE}`));
  for (const id of LISTED_IDS) assert.equal(statusOf(document, id), STATUS.OPERATIONAL);
  assert.equal(rowCount(index), LISTED_IDS.length);
  assert.equal((index.match(/class="state s-operational"/g) ?? []).length, LISTED_IDS.length);
  for (const id of LISTED_IDS) assert.deepEqual(day[id], { [STATUS.OPERATIONAL]: 1 });
  assert.ok(!(UNLISTED.id in day));
  assert.ok(index.includes(`${TEXT.AFFECTED}: ${UNLISTED.name}`));
  assert.ok(files.get(incidentPagePath(open.id)).includes(`${TEXT.AFFECTED}: ${UNLISTED.name}`));
  assert.deepEqual(document.openIncidents[0].components, [UNLISTED.id]);
});

test('a resolved incident on the unlisted component leaves the overall status operational', () => {
  const done = incident({ components: [UNLISTED.id], resolved: true });
  const { index, document } = build([done]);
  assert.equal(document.overall.status, STATUS.OPERATIONAL);
  assert.ok(index.includes(`${TEXT.AFFECTED}: ${UNLISTED.name}`));
});

test('an incident naming a listed and the unlisted component impacts only the listed one in history', () => {
  const open = incident({ components: [LISTED_API.id, UNLISTED.id] });
  const { document, day } = build([open]);
  assert.equal(statusOf(document, LISTED_API.id), STATUS.PARTIAL_OUTAGE);
  assert.equal(statusOf(document, LISTED_HTTP.id), STATUS.OPERATIONAL);
  assert.deepEqual(day[LISTED_API.id], { [STATUS.PARTIAL_OUTAGE]: 1 });
  assert.ok(!(UNLISTED.id in day));
});

function listedOnlyProbe() {
  return probe(listedComponents(LOCAL_COMPONENTS));
}

function componentList(index) {
  const start = index.indexOf('<ul class="list">');
  return index.slice(start, index.indexOf('</ul>', start));
}

test('an older probe document without the unlisted component builds and leaves everything operational', () => {
  const { index, document, history } = build([], listedOnlyProbe());
  assert.equal(document.overall.status, STATUS.OPERATIONAL);
  assert.equal(document.overall.description, OVERALL_DESCRIPTION[STATUS.OPERATIONAL]);
  assert.deepEqual(document.components.map((component) => component.id), LISTED_IDS);
  for (const id of LISTED_IDS) assert.equal(statusOf(document, id), STATUS.OPERATIONAL);
  for (const entry of Object.values(history.days)) {
    assert.deepEqual(Object.keys(entry), LISTED_IDS);
    for (const counts of Object.values(entry)) assert.ok(!(STATUS.UNKNOWN in counts));
  }
  assert.ok(!index.includes(UNLISTED.name));
  // Past days without history legitimately render No Data cells, so only the row state labels are checked.
  const stateLabels = componentList(index).match(/<span class="state [^"]*">.*?<\/span><\/span>/g);
  assert.equal(stateLabels.length, LISTED_IDS.length);
  assert.ok(stateLabels.every((label) => !label.includes(STATUS_LABEL[STATUS.UNKNOWN])));
});

test('an open incident on the unlisted component with an older probe document drives only the overall status', () => {
  const open = incident({ components: [UNLISTED.id] });
  const { document, history, day } = build([open], listedOnlyProbe());
  assert.equal(document.overall.status, STATUS.PARTIAL_OUTAGE);
  for (const id of LISTED_IDS) {
    assert.equal(statusOf(document, id), STATUS.OPERATIONAL);
    assert.deepEqual(day[id], { [STATUS.OPERATIONAL]: 1 });
  }
  assert.ok(Object.values(history.days).every((entry) => !(UNLISTED.id in entry)));
});

test('shipped setup: real incidents load, the build lists only listed components and names WhatsApp', async () => {
  assert.ok(REAL_UNLISTED);
  const { incidents, errors } = await readIncidents(DEFAULT_INCIDENTS_DIR, {
    componentIds: COMPONENTS.map((component) => component.id),
  });
  assert.deepEqual(errors, []);
  const real = incidents.find((candidate) => candidate.components.includes(REAL_UNLISTED.id));
  assert.ok(real);

  const { files } = buildSite({
    components: COMPONENTS,
    site: SITE,
    probeDocument: probe(COMPONENTS),
    history: emptyHistory(),
    incidents,
    now: NOW,
  });
  const document = JSON.parse(files.get(OUTPUT_FILE.STATUS_JSON));
  assert.deepEqual(document.components.map((component) => component.id), REAL_LISTED_IDS);
  assert.equal(document.overall.status, STATUS.OPERATIONAL);

  const page = files.get(incidentPagePath(real.id));
  const affected = page.match(new RegExp(`${TEXT.AFFECTED}: ([^<]*)<`))[1];
  assert.equal(affected, REAL_UNLISTED.name);
  assert.ok(!affected.split(', ').includes(COMPONENTS[0].name));
});

test('fixture build shows the open unlisted incident in the banner while listing only listed components', () => {
  const { files } = buildFixtureSite(NOW);
  const index = files.get(OUTPUT_FILE.INDEX);
  const document = JSON.parse(files.get(OUTPUT_FILE.STATUS_JSON));
  const componentIds = COMPONENTS.map((component) => component.id);
  const open = parseIncidentFiles(fixtureIncidentFiles(NOW), componentIds).filter((candidate) => !candidate.resolved);
  const unlistedOpen = open.filter((candidate) =>
    candidate.components.some((id) => !isListed(COMPONENTS.find((component) => component.id === id))),
  );
  assert.equal(unlistedOpen.length, 1);
  const [driver] = unlistedOpen;
  const severity = (status) => STATUS_SEVERITY.indexOf(status);
  const worstListed = Math.max(...document.components.map((component) => severity(component.status)));
  assert.equal(document.overall.status, driver.impact);
  assert.ok(severity(driver.impact) > worstListed);
  assert.ok(index.includes(`banner s-${document.overall.status}`));
  assert.deepEqual(document.components.map((component) => component.id), REAL_LISTED_IDS);
  assert.equal(rowCount(index), REAL_LISTED_IDS.length);
  assert.equal(barCount(index), REAL_LISTED_IDS.length);
  assert.ok(!index.includes(`<span>${REAL_UNLISTED.name}</span>`));
  assert.ok(!index.includes(`aria-label="${REAL_UNLISTED.name}`));
});

test('real config: four unlisted manual channels can be named without appearing as components', () => {
  const listedIds = listedComponents(COMPONENTS).map((component) => component.id);
  const unlisted = COMPONENTS.filter((component) => !isListed(component));
  assert.deepEqual(listedIds, REAL_LISTED_IDS);
  assert.deepEqual(unlisted.map((component) => component.id), REAL_UNLISTED_IDS);
  for (const component of unlisted) {
    assert.equal(component.kind, COMPONENT_KIND.MANUAL);
    assert.ok(!('env' in component));
    assert.ok(!('maintenanceKey' in component));
  }

  const named = unlisted.filter((component) => component.id === REAL_SMS_ID || component.id === REAL_EMAIL_ID);
  const open = incident({
    components: named.map((component) => component.id),
    impact: IMPACT.DEGRADED,
    ids: COMPONENTS.map((component) => component.id),
  });
  const { files, history } = buildSite({
    components: COMPONENTS,
    site: SITE,
    probeDocument: probe(listedComponents(COMPONENTS)),
    history: emptyHistory(),
    incidents: [open],
    now: NOW,
  });
  const index = files.get(OUTPUT_FILE.INDEX);
  const document = JSON.parse(files.get(OUTPUT_FILE.STATUS_JSON));
  assert.equal(document.overall.status, STATUS.DEGRADED);
  for (const id of REAL_LISTED_IDS) assert.equal(statusOf(document, id), STATUS.OPERATIONAL);
  assert.deepEqual(document.components.map((component) => component.id), REAL_LISTED_IDS);
  for (const entry of Object.values(history.days)) assert.deepEqual(Object.keys(entry), REAL_LISTED_IDS);
  assert.ok(index.includes(`${TEXT.AFFECTED}: ${named.map((component) => component.name).join(', ')}`));
});
