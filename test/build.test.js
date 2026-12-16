import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { COMPONENTS } from '../config/components.js';
import { SITE } from '../config/site.js';
import { buildFixtureSite } from '../fixtures/index.js';
import { makeIncident } from '../fixtures/incidents.js';
import { fixtureProbeDocument } from '../fixtures/probe.js';
import {
  HISTORY_RETENTION_DAYS,
  IMPACT,
  INCIDENT_STATE,
  MS_PER_DAY,
  MS_PER_MINUTE,
  OUTPUT_FILE,
  PAST_INCIDENT_DAYS,
  STATUS,
  STATUS_JSON_SCHEMA_VERSION,
  COMPONENT_KIND,
} from '../src/constants.js';
import { buildSite } from '../src/build.js';
import { listedComponents } from '../src/components.js';
import { emptyHistory, utcDay } from '../src/history.js';
import { incidentPagePath } from '../src/render/incident-parts.js';
import { TEXT } from '../src/render/text.js';
import { writeSite } from '../src/write-site.js';

const NOW = new Date('2026-12-10T10:30:00.000Z');
const CHECKED_AT = new Date('2026-12-10T10:28:00.000Z');
const EM_DASH = String.fromCharCode(0x2014);
const HOUR_MS = 60 * MS_PER_MINUTE;
const API_ID = 'local-api';
const MANUAL_ID = 'local-manual';
const LOCAL_COMPONENTS = Object.freeze([
  { id: API_ID, name: 'Local API', kind: COMPONENT_KIND.API_HEALTH, env: 'LOCAL_API_URL' },
  { id: 'local-http', name: 'Local HTTP', kind: COMPONENT_KIND.HTTP_OK, env: 'LOCAL_HTTP_URL' },
  { id: MANUAL_ID, name: 'Local manual', kind: COMPONENT_KIND.MANUAL },
]);
const componentIds = LOCAL_COMPONENTS.map((component) => component.id);

function probeWith(overrides = {}) {
  const document = fixtureProbeDocument(CHECKED_AT, LOCAL_COMPONENTS);
  for (const component of LOCAL_COMPONENTS) document.components[component.id] = { status: STATUS.OPERATIONAL };
  for (const [id, status] of Object.entries(overrides)) document.components[id] = { status };
  return document;
}

function incident({ slug, daysAgo = 0, impact = IMPACT.DEGRADED, components = [MANUAL_ID], resolved = false }) {
  const start = new Date(NOW.getTime() - daysAgo * MS_PER_DAY - HOUR_MS);
  const updates = [{ at: start, state: INCIDENT_STATE.INVESTIGATING, paragraphs: ['Looking into it.'] }];
  if (resolved) {
    updates.push({ at: new Date(start.getTime() + MS_PER_MINUTE), state: INCIDENT_STATE.RESOLVED, paragraphs: ['Done.'] });
  }
  return makeIncident({ slug, title: `Incident ${slug}`, impact, components, updates }, componentIds);
}

function build({ incidents = [], probe = probeWith(), history = emptyHistory() } = {}) {
  return buildSite({ components: LOCAL_COMPONENTS, site: SITE, probeDocument: probe, history, incidents, now: NOW });
}

function statusOf(result, id) {
  return result.statusDocument.components.find((component) => component.id === id).status;
}

test('file set has index, status.json, both feeds and one page per incident', () => {
  const open = incident({ slug: 'open-one' });
  const old = incident({ slug: 'old-one', daysAgo: 40, resolved: true });
  const { files } = build({ incidents: [open, old] });
  assert.deepEqual(
    [...files.keys()].sort(),
    [
      OUTPUT_FILE.INDEX,
      OUTPUT_FILE.STATUS_JSON,
      OUTPUT_FILE.FEED_ATOM,
      OUTPUT_FILE.FEED_RSS,
      incidentPagePath(open.id),
      incidentPagePath(old.id),
    ].sort(),
  );
});

test('builds the full site with zero incidents', async () => {
  const expectedFiles = [OUTPUT_FILE.INDEX, OUTPUT_FILE.STATUS_JSON, OUTPUT_FILE.FEED_ATOM, OUTPUT_FILE.FEED_RSS].sort();
  const { files } = build({ incidents: [] });
  assert.deepEqual([...files.keys()].sort(), expectedFiles);
  assert.ok(![...files.keys()].some((name) => name.startsWith(`${OUTPUT_FILE.INCIDENTS_DIR}/`)));

  const index = files.get(OUTPUT_FILE.INDEX);
  assert.equal(index.split(TEXT.NO_INCIDENTS).length - 1, PAST_INCIDENT_DAYS);
  assert.ok(!index.includes(TEXT.OPEN_INCIDENTS_HEADING));

  const document = JSON.parse(files.get(OUTPUT_FILE.STATUS_JSON));
  assert.deepEqual(document.openIncidents, []);
  assert.equal(document.overall.status, STATUS.OPERATIONAL);

  const outDir = await mkdtemp(path.join(tmpdir(), 'status-zero-incidents-'));
  try {
    await writeSite(outDir, files);
    assert.deepEqual((await readdir(outDir)).sort(), expectedFiles);
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
});

test('status.json has the documented shape, config order and only open incidents', () => {
  const open = incident({ slug: 'open-one' });
  const done = incident({ slug: 'done-one', resolved: true });
  const { files } = build({ incidents: [open, done] });
  const document = JSON.parse(files.get(OUTPUT_FILE.STATUS_JSON));
  assert.equal(document.schemaVersion, STATUS_JSON_SCHEMA_VERSION);
  assert.equal(document.generatedAt, NOW.toISOString());
  assert.equal(document.checkedAt, CHECKED_AT.toISOString());
  assert.deepEqual(
    document.components.map((component) => component.id),
    componentIds,
  );
  assert.deepEqual(document.openIncidents, [
    {
      id: open.id,
      title: open.title,
      impact: open.impact,
      state: open.state,
      components: open.components,
      startedAt: open.startedAt,
      updatedAt: open.updatedAt,
      url: `${SITE.url}/${incidentPagePath(open.id)}`,
    },
  ]);
});

test('an open incident raises a manual component and the overall status', () => {
  const open = incident({ slug: 'open-one', impact: IMPACT.PARTIAL_OUTAGE });
  const result = build({ incidents: [open] });
  assert.equal(statusOf(result, MANUAL_ID), STATUS.PARTIAL_OUTAGE);
  assert.equal(result.statusDocument.overall.status, STATUS.PARTIAL_OUTAGE);
});

test('a worse probe result is kept over a milder open incident', () => {
  const open = incident({ slug: 'open-one', components: [API_ID] });
  const result = build({ incidents: [open], probe: probeWith({ [API_ID]: STATUS.MAJOR_OUTAGE }) });
  assert.equal(statusOf(result, API_ID), STATUS.MAJOR_OUTAGE);
});

test('a resolved incident changes nothing', () => {
  const done = incident({ slug: 'done-one', impact: IMPACT.MAJOR_OUTAGE, resolved: true });
  const result = build({ incidents: [done] });
  assert.equal(statusOf(result, MANUAL_ID), STATUS.OPERATIONAL);
  assert.equal(result.statusDocument.overall.status, STATUS.OPERATIONAL);
});

test('history gains one check per component with the shown status and the input is untouched', () => {
  const open = incident({ slug: 'open-one', impact: IMPACT.PARTIAL_OUTAGE });
  const input = emptyHistory();
  const snapshot = structuredClone(input);
  const result = build({ incidents: [open], history: input });
  assert.deepEqual(input, snapshot);
  const day = result.history.days[utcDay(CHECKED_AT)];
  assert.deepEqual(Object.keys(day).sort(), [...componentIds].sort());
  assert.deepEqual(day[MANUAL_ID], { [STATUS.PARTIAL_OUTAGE]: 1 });
  assert.deepEqual(day[API_ID],{ [STATUS.OPERATIONAL]: 1 });
});

test('past incidents list the last 14 UTC days only but every incident has a page', () => {
  const inside = incident({ slug: 'inside', daysAgo: PAST_INCIDENT_DAYS - 1, resolved: true });
  const outside = incident({ slug: 'outside', daysAgo: PAST_INCIDENT_DAYS + 1, resolved: true });
  const { files } = build({ incidents: [inside, outside] });
  const index = files.get(OUTPUT_FILE.INDEX);
  assert.ok(index.includes(`href="${incidentPagePath(inside.id)}"`));
  assert.ok(!index.includes(`href="${incidentPagePath(outside.id)}"`));
  assert.ok(files.has(incidentPagePath(outside.id)));
  assert.equal(index.split('No incidents reported.').length - 1, PAST_INCIDENT_DAYS - 1);
});

test('each component bar has one cell per retained day and uptime is shown', () => {
  const { files } = buildFixtureSite(NOW);
  const index = files.get(OUTPUT_FILE.INDEX);
  const bars = index.split('<div class="bar"').slice(1);
  assert.equal(bars.length, listedComponents(COMPONENTS).length);
  for (const bar of bars) {
    const cells = bar.slice(0, bar.indexOf('</div>')).split('<span class="cell').length - 1;
    assert.equal(cells, HISTORY_RETENTION_DAYS);
  }
  assert.match(index, /\d+(?:\.\d+)?% uptime/);
});

test('a component without an uptime ratio reads No data, never No data uptime', () => {
  const index = build({ probe: probeWith({ [MANUAL_ID]: STATUS.UNKNOWN }) }).files.get(OUTPUT_FILE.INDEX);
  assert.ok(index.includes('<span>No data</span>'));
  assert.ok(!index.includes('No data uptime'));
  assert.ok(index.includes('No data over the last'));
});

const PAGES = () => {
  const { files } = buildFixtureSite(NOW);
  return [...files].filter(([name]) => name.endsWith('.html'));
};

test('CSP hashes match the inline style and script of index and incident pages', () => {
  const pages = PAGES();
  assert.ok(pages.length > 1);
  for (const [name, html] of pages) {
    const style = /<style>([^]*?)<\/style>/.exec(html)[1];
    const script = /<script>([^]*?)<\/script>/.exec(html)[1];
    const meta = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)[1];
    const hash = (text) => createHash('sha256').update(text).digest('base64');
    assert.ok(meta.includes(`sha256-${hash(style)}`), `${name} style hash`);
    assert.ok(meta.includes(`sha256-${hash(script)}`), `${name} script hash`);
  }
});

test('index and incident pages link both favicons with the right prefix and no empty icon', () => {
  const pages = PAGES();
  const incidentPages = pages.filter(([name]) => name.startsWith(`${OUTPUT_FILE.INCIDENTS_DIR}/`));
  assert.ok(incidentPages.length > 0);
  for (const [name, html] of pages) {
    const root = name.startsWith(`${OUTPUT_FILE.INCIDENTS_DIR}/`) ? '../' : '';
    const ico = `<link rel="icon" href="${root}${OUTPUT_FILE.FAVICON_ICO}" sizes="32x32">`;
    const svg = `<link rel="icon" type="image/svg+xml" href="${root}${OUTPUT_FILE.FAVICON_SVG}">`;
    assert.ok(html.includes(`${ico}\n${svg}`), `${name} favicon links`);
    assert.ok(!html.includes('href="data:,"'), `${name} empty icon`);
  }
});

test('CSP allows same origin images', () => {
  for (const [name, html] of PAGES()) {
    const meta = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)[1];
    assert.ok(meta.includes('img-src &#39;self&#39;;'), `${name} img-src`);
  }
});

test('pages use no style attributes, no inline handlers and exactly one script', () => {
  for (const [name, html] of PAGES()) {
    const tags = html.replace(/<style>[^]*?<\/style>/, '').replace(/<script>[^]*?<\/script>/, '');
    assert.ok(!/<[^>]*\sstyle=/.test(tags), `${name} style attribute`);
    assert.ok(!/<[^>]*\son[a-z]+=/.test(tags), `${name} inline handler`);
    assert.equal(html.split('<script').length - 1, 1, `${name} script count`);
  }
});

test('every href and src is relative, a data URI or the site URL', () => {
  for (const [name, html] of PAGES()) {
    for (const match of html.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
      const value = match[1];
      const relative = !/^[a-z][a-z0-9+.-]*:/i.test(value) && !value.startsWith('//');
      assert.ok(relative || value.startsWith('data:') || value.startsWith(SITE.url), `${name}: ${value}`);
    }
  }
});

test('no generated file contains the em dash character', () => {
  const { files } = buildFixtureSite(NOW);
  for (const [name, content] of files) assert.ok(!content.includes(EM_DASH), name);
});
