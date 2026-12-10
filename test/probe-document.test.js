import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  COMPONENT_KIND,
  DEPENDENCY_STATE,
  HEALTH_STATUS,
  PROBE_ERROR,
  PROBE_RESULT_SCHEMA_VERSION,
  STATUS,
} from '../src/constants.js';
import { buildProbeDocument } from '../src/probe-document.js';

const SENTINEL_URL = 'https://sentinel-api.invalid/health-path-secret';
const NOW = new Date('2026-01-02T03:04:05.000Z');

const LOCAL_COMPONENTS = Object.freeze([
  { id: 'local-api', name: 'Local API', kind: COMPONENT_KIND.API_HEALTH, env: 'LOCAL_API_URL', maintenanceKey: 'localApi' },
  { id: 'local-panel', name: 'Local panel', kind: COMPONENT_KIND.HTTP_OK, env: 'LOCAL_PANEL_URL', maintenanceKey: 'localPanel' },
  { id: 'local-site', name: 'Local site', kind: COMPONENT_KIND.HTTP_OK, env: 'LOCAL_SITE_URL' },
  { id: 'local-manual', name: 'Local manual', kind: COMPONENT_KIND.MANUAL },
]);

const api = LOCAL_COMPONENTS.find((c) => c.kind === COMPONENT_KIND.API_HEALTH);
const panel = LOCAL_COMPONENTS.find((c) => c.maintenanceKey && c.kind === COMPONENT_KIND.HTTP_OK);
const website = LOCAL_COMPONENTS.find((c) => c.env && !c.maintenanceKey && c.kind === COMPONENT_KIND.HTTP_OK);
const manual = LOCAL_COMPONENTS.find((c) => c.kind === COMPONENT_KIND.MANUAL);

const health = {
  status: HEALTH_STATUS.OK,
  redis: DEPENDENCY_STATE.UP,
  db: DEPENDENCY_STATE.UP,
  maintenance: {},
};

const raw = {
  [api.id]: { ok: true, attempts: 1, health },
  [panel.id]: { ok: false, attempts: 3, error: PROBE_ERROR.TIMEOUT },
  [website.id]: { ok: true, attempts: 2 },
};

test('document has schema version, ISO timestamp and every config component', () => {
  const doc = buildProbeDocument(LOCAL_COMPONENTS, raw, NOW);
  assert.equal(doc.schemaVersion, PROBE_RESULT_SCHEMA_VERSION);
  assert.equal(doc.checkedAt, NOW.toISOString());
  assert.deepEqual(Object.keys(doc.components), LOCAL_COMPONENTS.map((c) => c.id));
});

test('error is present only on failed probed components', () => {
  const doc = buildProbeDocument(LOCAL_COMPONENTS, raw, NOW);
  assert.deepEqual(doc.components[panel.id], { status: STATUS.MAJOR_OUTAGE, error: PROBE_ERROR.TIMEOUT });
  assert.deepEqual(doc.components[api.id], { status: STATUS.OPERATIONAL });
  assert.deepEqual(doc.components[website.id], { status: STATUS.OPERATIONAL });
  assert.deepEqual(doc.components[manual.id], { status: STATUS.OPERATIONAL });
});

test('serialized document contains no URL or health body', () => {
  const rawWithUrl = { ...raw, [website.id]: { ok: true, attempts: 1, url: SENTINEL_URL } };
  const text = JSON.stringify(buildProbeDocument(LOCAL_COMPONENTS, rawWithUrl, NOW));
  assert.ok(!text.includes(SENTINEL_URL));
  assert.ok(!text.includes('sentinel'));
  assert.ok(!text.includes('redis'));
});
