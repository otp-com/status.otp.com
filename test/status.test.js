import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  COMPONENT_KIND,
  DEPENDENCY_STATE,
  HEALTH_STATUS,
  IMPACT,
  INCIDENT_STATE,
  OVERALL_DESCRIPTION,
  PROBE_ERROR,
  STATUS,
  STATUS_SEVERITY,
} from '../src/constants.js';
import { mergeComponentStatuses, overallStatus, resolveProbeStatuses, worstStatus } from '../src/status.js';

const LOCAL_COMPONENTS = Object.freeze([
  { id: 'local-api', name: 'Local API', kind: COMPONENT_KIND.API_HEALTH, env: 'LOCAL_API_URL', maintenanceKey: 'localApi' },
  { id: 'local-panel', name: 'Local panel', kind: COMPONENT_KIND.HTTP_OK, env: 'LOCAL_PANEL_URL', maintenanceKey: 'localPanel' },
  { id: 'local-site', name: 'Local site', kind: COMPONENT_KIND.HTTP_OK, env: 'LOCAL_SITE_URL' },
  { id: 'local-manual', name: 'Local manual', kind: COMPONENT_KIND.MANUAL },
  { id: 'local-other-manual', name: 'Local other manual', kind: COMPONENT_KIND.MANUAL },
]);

const api = LOCAL_COMPONENTS.find((c) => c.kind === COMPONENT_KIND.API_HEALTH);
const panel = LOCAL_COMPONENTS.find((c) => c.maintenanceKey && c.kind === COMPONENT_KIND.HTTP_OK);
const website = LOCAL_COMPONENTS.find((c) => c.env && !c.maintenanceKey && c.kind === COMPONENT_KIND.HTTP_OK);
const [manual, otherManual] = LOCAL_COMPONENTS.filter((c) => c.kind === COMPONENT_KIND.MANUAL);

function health(maintenance = {}, overrides = {}) {
  return {
    status: HEALTH_STATUS.OK,
    redis: DEPENDENCY_STATE.UP,
    db: DEPENDENCY_STATE.UP,
    maintenance,
    ...overrides,
  };
}

const ok = (extra = {}) => ({ ok: true, attempts: 1, ...extra });
const failed = () => ({ ok: false, attempts: 3, error: PROBE_ERROR.TIMEOUT });

function incident(overrides) {
  return {
    id: 'incident-1',
    title: 'Incident',
    impact: IMPACT.DEGRADED,
    components: [manual.id],
    state: INCIDENT_STATE.INVESTIGATING,
    resolved: false,
    updates: [],
    ...overrides,
  };
}

test('worstStatus orders all six statuses by severity', () => {
  for (let i = 0; i < STATUS_SEVERITY.length; i += 1) {
    for (let j = 0; j < STATUS_SEVERITY.length; j += 1) {
      const expected = STATUS_SEVERITY[Math.max(i, j)];
      assert.equal(worstStatus([STATUS_SEVERITY[i], STATUS_SEVERITY[j]]), expected);
    }
  }
  assert.equal(Object.values(STATUS).length, STATUS_SEVERITY.length);
});

test('worstStatus of empty input is unknown', () => {
  assert.equal(worstStatus([]), STATUS.UNKNOWN);
});

test('panel is in maintenance when health says so, even if its own probe failed', () => {
  const raw = { [api.id]: ok({ health: health({ [panel.maintenanceKey]: true }) }), [panel.id]: failed(), [website.id]: ok() };
  assert.equal(resolveProbeStatuses(LOCAL_COMPONENTS, raw)[panel.id], STATUS.MAINTENANCE);
});

test('api maintenance flag puts the api in maintenance', () => {
  const raw = { [api.id]: ok({ health: health({ [api.maintenanceKey]: true }) }), [panel.id]: ok(), [website.id]: ok() };
  assert.equal(resolveProbeStatuses(LOCAL_COMPONENTS, raw)[api.id], STATUS.MAINTENANCE);
});

test('panel falls back to its own probe when the api probe failed', () => {
  const rawOk = { [api.id]: failed(), [panel.id]: ok(), [website.id]: ok() };
  const rawFailed = { [api.id]: failed(), [panel.id]: failed(), [website.id]: ok() };
  assert.equal(resolveProbeStatuses(LOCAL_COMPONENTS, rawOk)[panel.id], STATUS.OPERATIONAL);
  assert.equal(resolveProbeStatuses(LOCAL_COMPONENTS, rawFailed)[panel.id], STATUS.MAJOR_OUTAGE);
  assert.equal(resolveProbeStatuses(LOCAL_COMPONENTS, rawOk)[api.id], STATUS.MAJOR_OUTAGE);
});

test('api status follows the health mapping', () => {
  const raw = { [api.id]: ok({ health: health({}, { status: HEALTH_STATUS.DEGRADED }) }), [panel.id]: ok(), [website.id]: ok() };
  assert.equal(resolveProbeStatuses(LOCAL_COMPONENTS, raw)[api.id], STATUS.DEGRADED);
});

test('manual components are operational and every component is present', () => {
  const raw = { [api.id]: ok({ health: health() }), [panel.id]: ok(), [website.id]: ok() };
  const statuses = resolveProbeStatuses(LOCAL_COMPONENTS, raw);
  assert.equal(statuses[manual.id], STATUS.OPERATIONAL);
  assert.deepEqual(Object.keys(statuses), LOCAL_COMPONENTS.map((c) => c.id));
});

test('a probed component without a result is unknown', () => {
  const statuses = resolveProbeStatuses(LOCAL_COMPONENTS, { [api.id]: ok({ health: health() }), [panel.id]: ok() });
  assert.equal(statuses[website.id], STATUS.UNKNOWN);
});

test('an unresolved incident raises a manual component to its impact', () => {
  const probe = { [manual.id]: STATUS.OPERATIONAL };
  const merged = mergeComponentStatuses(LOCAL_COMPONENTS, probe, [incident({ impact: IMPACT.PARTIAL_OUTAGE })]);
  assert.equal(merged[manual.id], STATUS.PARTIAL_OUTAGE);
});

test('a resolved incident is ignored', () => {
  const probe = { [manual.id]: STATUS.OPERATIONAL };
  const resolved = incident({ resolved: true, state: INCIDENT_STATE.RESOLVED, impact: IMPACT.MAJOR_OUTAGE });
  assert.equal(mergeComponentStatuses(LOCAL_COMPONENTS, probe, [resolved])[manual.id], STATUS.OPERATIONAL);
});

test('an incident naming other components does not affect this one', () => {
  const probe = { [manual.id]: STATUS.OPERATIONAL, [otherManual.id]: STATUS.OPERATIONAL };
  const merged = mergeComponentStatuses(LOCAL_COMPONENTS, probe, [incident({ components: [otherManual.id] })]);
  assert.equal(merged[manual.id], STATUS.OPERATIONAL);
  assert.equal(merged[otherManual.id], STATUS.DEGRADED);
});

test('probe major outage plus degraded incident stays major outage', () => {
  const probe = { [api.id]: STATUS.MAJOR_OUTAGE };
  const merged = mergeComponentStatuses(LOCAL_COMPONENTS, probe, [incident({ components: [api.id] })]);
  assert.equal(merged[api.id], STATUS.MAJOR_OUTAGE);
});

test('probe maintenance plus major outage incident gives major outage', () => {
  const probe = { [api.id]: STATUS.MAINTENANCE };
  const merged = mergeComponentStatuses(LOCAL_COMPONENTS, probe, [
    incident({ components: [api.id], impact: IMPACT.MAJOR_OUTAGE }),
  ]);
  assert.equal(merged[api.id], STATUS.MAJOR_OUTAGE);
});

test('probe operational plus maintenance incident gives maintenance', () => {
  const probe = { [api.id]: STATUS.OPERATIONAL };
  const merged = mergeComponentStatuses(LOCAL_COMPONENTS, probe, [
    incident({ components: [api.id], impact: IMPACT.MAINTENANCE }),
  ]);
  assert.equal(merged[api.id], STATUS.MAINTENANCE);
});

test('a missing probe status is unknown', () => {
  assert.equal(mergeComponentStatuses(LOCAL_COMPONENTS, {}, [])[manual.id], STATUS.UNKNOWN);
});

test('overallStatus returns the worst status and its description', () => {
  const result = overallStatus({ a: STATUS.OPERATIONAL, b: STATUS.PARTIAL_OUTAGE, c: STATUS.DEGRADED });
  assert.deepEqual(result, { status: STATUS.PARTIAL_OUTAGE, description: OVERALL_DESCRIPTION[STATUS.PARTIAL_OUTAGE] });
});
