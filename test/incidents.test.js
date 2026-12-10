import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { COMPONENTS } from '../config/components.js';
import { DEFAULT_INCIDENTS_DIR, IMPACT, INCIDENT_STATE } from '../src/constants.js';
import { IncidentError, IncidentsError, loadIncidents, parseIncident, readIncidents } from '../src/incidents.js';

const FILE = '2026-12-01-api-delay.md';
const componentIds = COMPONENTS.map((component) => component.id);
const options = { componentIds };
const BOM = String.fromCodePoint(0xfeff);
const ESC = '\x1b';
const BAD_FILE_NAME = 'file name';
const NESTED_DIRECTORY = 'directly in the incidents directory';

const CANONICAL = `---
title: Elevated API error rates
impact: degraded
components: api, panel
---

## 2026-12-01T09:12Z investigating
We are investigating delayed deliveries.

Second paragraph of the same update.

## 2026-12-01T10:40Z resolved
Deliveries are back to normal.
`;

const FRONT = `---
title: T
impact: degraded
components: api
---
`;

const UPDATE = '\n## 2026-12-01T09:12Z investigating\nText.\n';

function parse(text, fileName = FILE) {
  return parseIncident(text, fileName, options);
}

function assertFails(text, fragment, { fileName = FILE, line } = {}) {
  assert.throws(
    () => parse(text, fileName),
    (error) => {
      assert.ok(error instanceof IncidentError, 'expected IncidentError');
      assert.equal(error.fileName, fileName);
      assert.ok(error.reason.includes(fragment), `reason "${error.reason}" lacks "${fragment}"`);
      if (line !== undefined) assert.ok(error.reason.includes(`line ${line}`), `reason "${error.reason}" lacks line ${line}`);
      assert.equal(error.message, `${fileName}: ${error.reason}`);
      return true;
    },
  );
}

test('canonical file parses to the exact expected object', () => {
  assert.deepEqual(parse(CANONICAL), {
    id: '2026-12-01-api-delay',
    title: 'Elevated API error rates',
    impact: IMPACT.DEGRADED,
    components: ['api', 'panel'],
    state: INCIDENT_STATE.RESOLVED,
    resolved: true,
    startedAt: '2026-12-01T09:12:00.000Z',
    updatedAt: '2026-12-01T10:40:00.000Z',
    resolvedAt: '2026-12-01T10:40:00.000Z',
    updates: [
      {
        at: '2026-12-01T09:12:00.000Z',
        state: INCIDENT_STATE.INVESTIGATING,
        paragraphs: ['We are investigating delayed deliveries.', 'Second paragraph of the same update.'],
      },
      { at: '2026-12-01T10:40:00.000Z', state: INCIDENT_STATE.RESOLVED, paragraphs: ['Deliveries are back to normal.'] },
    ],
  });
});

test('tolerates BOM, CRLF, trailing whitespace and blank lines around and inside front matter', () => {
  const text = `${BOM}\r\n\r\n---  \r\n\r\ntitle: T  \r\n\r\nimpact: degraded\r\ncomponents: api\r\n---   \r\n\r\n## 2026-12-01T09:12Z investigating  \r\nLine one   \r\nLine two\r\n`;
  const incident = parse(text);
  assert.equal(incident.title, 'T');
  assert.deepEqual(incident.updates[0].paragraphs, ['Line one\nLine two']);
});

test('tolerates key case, spacing, quotes and colons in values', () => {
  const quoted = `---\nTitle :  "API: elevated errors"\n IMPACT: 'Major Outage'\nComponents : API\n---${UPDATE}`;
  const incident = parse(quoted);
  assert.equal(incident.title, 'API: elevated errors');
  assert.equal(incident.impact, IMPACT.MAJOR_OUTAGE);
  assert.deepEqual(incident.components, ['api']);

  const bare = parse(`---\ntitle: API: elevated errors\nimpact: degraded\ncomponents: api\n---${UPDATE}`);
  assert.equal(bare.title, 'API: elevated errors');
});

test('impact accepts case, spaces and hyphens', () => {
  const impactOf = (value) => parse(`---\ntitle: T\nimpact: ${value}\ncomponents: api\n---${UPDATE}`).impact;
  assert.equal(impactOf('partial-outage'), IMPACT.PARTIAL_OUTAGE);
  assert.equal(impactOf('Partial Outage'), IMPACT.PARTIAL_OUTAGE);
  assert.equal(impactOf('MAJOR_OUTAGE'), IMPACT.MAJOR_OUTAGE);
  assert.equal(impactOf('Maintenance'), IMPACT.MAINTENANCE);
});

test('components accept inline, bracketed and list forms with dedupe and case folding', () => {
  const componentsOf = (lines) => parse(`---\ntitle: T\nimpact: degraded\n${lines}\n---${UPDATE}`).components;
  assert.deepEqual(componentsOf('components: api, panel'), ['api', 'panel']);
  assert.deepEqual(componentsOf('components: [api, panel]'), ['api', 'panel']);
  assert.deepEqual(componentsOf('components:\n- api\n- panel'), ['api', 'panel']);
  assert.deepEqual(componentsOf('components:\n  - API\n\n  - Panel'), ['api', 'panel']);
  assert.deepEqual(componentsOf('components: API, panel, api, PANEL'), ['api', 'panel']);
});

test('update headings accept levels, separators and timestamp variations', () => {
  const headings = [
    '# 2026-12-01T09:12Z investigating',
    '###### 2026-12-01t09:12z INVESTIGATING',
    '## 2026-12-01 09:12Z - investigating',
    '## 2026-12-01T09:12Z | investigating',
    '## 2026-12-01T09:12Z: investigating',
    '## 2026-12-01T09:12Z   :   investigating',
    '## 2026-12-01T09:12:00Z investigating',
    '## 2026-12-01T09:12:00.000Z investigating',
  ];
  for (const heading of headings) {
    const incident = parse(`${FRONT}\n${heading}\nText.\n`);
    assert.equal(incident.updates[0].at, '2026-12-01T09:12:00.000Z', heading);
    assert.equal(incident.updates[0].state, INCIDENT_STATE.INVESTIGATING, heading);
  }
  const fractional = parse(`${FRONT}\n## 2026-12-01T09:12:30.5Z identified\nText.\n`);
  assert.equal(fractional.updates[0].at, '2026-12-01T09:12:30.500Z');
});

test('updates in any order are sorted ascending and state follows the latest update', () => {
  const text = `${FRONT}
## 2026-12-01T10:40Z resolved
Done.

## 2026-12-01T09:12Z investigating
Looking.

## 2026-12-01T09:50Z monitoring
Watching.
`;
  const incident = parse(text);
  assert.deepEqual(
    incident.updates.map((update) => update.state),
    [INCIDENT_STATE.INVESTIGATING, INCIDENT_STATE.MONITORING, INCIDENT_STATE.RESOLVED],
  );
  assert.equal(incident.state, INCIDENT_STATE.RESOLVED);
  assert.equal(incident.startedAt, '2026-12-01T09:12:00.000Z');
  assert.equal(incident.updatedAt, '2026-12-01T10:40:00.000Z');

  const resolvedFirst = parse(`${FRONT}
## 2026-12-01T09:12Z resolved
Done.

## 2026-12-01T11:00Z investigating
Back again.
`);
  assert.equal(resolvedFirst.state, INCIDENT_STATE.INVESTIGATING);
  assert.equal(resolvedFirst.resolved, false);
  assert.equal(resolvedFirst.resolvedAt, null);
});

test('an unresolved incident has resolved false and resolvedAt null', () => {
  const incident = parse(`${FRONT}${UPDATE}`);
  assert.equal(incident.resolved, false);
  assert.equal(incident.resolvedAt, null);
  assert.equal(incident.state, INCIDENT_STATE.INVESTIGATING);
});

test('text is returned verbatim without Markdown interpretation or escaping', () => {
  const text = `${FRONT}
## 2026-12-01T09:12Z investigating
<script>alert(1)</script> & **bold** [link](x)
#1 priority is ordinary text
`;
  assert.deepEqual(parse(text).updates[0].paragraphs, [
    '<script>alert(1)</script> & **bold** [link](x)\n#1 priority is ordinary text',
  ]);
});

test('paragraphs split on blank lines, including several blank lines', () => {
  const text = `${FRONT}
## 2026-12-01T09:12Z investigating
One
two



Three
`;
  assert.deepEqual(parse(text).updates[0].paragraphs, ['One\ntwo', 'Three']);
});

test('rejects a bad file name', () => {
  for (const name of ['api-delay.md', '2026-12-01-API.md', '2026-12-01-api_delay.md', '2026-12-01-.md', '2026-12-01-a--b.md', '2026-12-01-api.txt']) {
    assertFails(`${FRONT}${UPDATE}`, 'file name', { fileName: name });
  }
});

test('rejects missing opening and closing delimiters', () => {
  assertFails('title: T\nimpact: degraded\n', 'missing opening ---', { line: 1 });
  assertFails('', 'missing opening ---');
  assertFails('---\ntitle: T\nimpact: degraded\ncomponents: api\n', 'missing closing ---');
});

test('rejects malformed front matter lines', () => {
  assertFails('---\ntitle: T\njust text\n---\n', 'not "key: value"', { line: 3 });
  assertFails('---\ntitle: T\n- api\n---\n', 'not "key: value"', { line: 3 });
  assertFails('---\ncomponents: api\n- panel\n---\n', 'not "key: value"', { line: 3 });
});

test('rejects unknown, duplicate and missing keys', () => {
  assertFails(`---\ntitle: T\nseverity: high\n---${UPDATE}`, 'unknown key "severity"', { line: 3 });
  assertFails(`---\ntitle: T\nseverity: high\n---${UPDATE}`, 'allowed keys: title, impact, components');
  assertFails(`---\ntitle: T\ntitle: U\n---${UPDATE}`, 'duplicate key "title"', { line: 3 });
  assertFails(`---\nimpact: degraded\ncomponents: api\n---${UPDATE}`, 'missing required key "title"');
  assertFails(`---\ntitle: T\ncomponents: api\n---${UPDATE}`, 'missing required key "impact"');
  assertFails(`---\ntitle: T\nimpact: degraded\n---${UPDATE}`, 'missing required key "components"');
});

test('rejects an empty title and an invalid impact', () => {
  assertFails(`---\ntitle:\nimpact: degraded\ncomponents: api\n---${UPDATE}`, 'title is empty');
  assertFails(`---\ntitle: ""\nimpact: degraded\ncomponents: api\n---${UPDATE}`, 'title is empty');
  assertFails(`---\ntitle: T\nimpact: catastrophic\ncomponents: api\n---${UPDATE}`, 'unknown impact');
  assertFails(
    `---\ntitle: T\nimpact: catastrophic\ncomponents: api\n---${UPDATE}`,
    `allowed values: ${Object.values(IMPACT).join(', ')}`,
  );
});

test('rejects empty and unknown components', () => {
  assertFails(`---\ntitle: T\nimpact: degraded\ncomponents:\n---${UPDATE}`, 'components list is empty');
  assertFails(`---\ntitle: T\nimpact: degraded\ncomponents: []\n---${UPDATE}`, 'components list is empty');
  assertFails(`---\ntitle: T\nimpact: degraded\ncomponents: api, fax\n---${UPDATE}`, 'unknown component "fax"');
  assertFails(
    `---\ntitle: T\nimpact: degraded\ncomponents: fax\n---${UPDATE}`,
    `known components: ${componentIds.join(', ')}`,
  );
});

test('rejects text before the first update heading', () => {
  assertFails(`${FRONT}\nStray note.\n${UPDATE}`, 'unexpected text before the first update heading', { line: 7 });
});

test('rejects invalid update headings loudly', () => {
  const heading = (text) => `${FRONT}\n${text}\nBody.\n`;
  assertFails(heading('## 2026-12-01 investigating'), 'invalid timestamp', { line: 7 });
  assertFails(heading('## yesterday investigating'), 'invalid timestamp', { line: 7 });
  assertFails(heading('## 2026-12-01T09:12 investigating'), 'must end with Z', { line: 7 });
  assertFails(heading('## 2026-13-01T09:12Z investigating'), 'not a real date and time', { line: 7 });
  assertFails(heading('## 2026-02-30T09:12Z investigating'), 'not a real date and time', { line: 7 });
  assertFails(heading('## 2026-12-01T25:12Z investigating'), 'not a real date and time', { line: 7 });
  assertFails(heading('## 2026-12-01T09:60Z investigating'), 'not a real date and time', { line: 7 });
  assertFails(heading('## 2026-12-01T09:12Z'), 'needs a state', { line: 7 });
  assertFails(heading('## 2026-12-01T09:12Zinvestigating'), 'needs a state', { line: 7 });
  assertFails(heading('## 2026-12-01T09:12Z fixed'), 'unknown update state', { line: 7 });
  assertFails(heading('## 2026-12-01T09:12Z fixed'), `allowed states: ${Object.values(INCIDENT_STATE).join(', ')}`);
  assertFails(heading('## Update'), 'invalid timestamp', { line: 7 });
  assertFails(heading('#'.repeat(6) + ' nonsense'), 'invalid timestamp', { line: 7 });
});

test('rejects a mistyped heading in the middle of an update instead of treating it as text', () => {
  assertFails(`${FRONT}${UPDATE}\n## 2026-12-01T10:00 identified\nMore.\n`, 'must end with Z', { line: 10 });
});

test('a heading marker without whitespace or with seven hashes is ordinary text', () => {
  const incident = parse(`${FRONT}${UPDATE}#1 priority\n####### seven\n`);
  assert.deepEqual(incident.updates[0].paragraphs, ['Text.\n#1 priority\n####### seven']);
});

test('a heading without a space after the hashes is accepted when a timestamp follows', () => {
  const incident = parse(`${FRONT}${UPDATE}\n##2026-12-01T10:40Z resolved\nDone.\n`);
  assert.equal(incident.resolved, true);
  assert.equal(incident.updates.length, 2);
  assert.deepEqual(incident.updates[0].paragraphs, ['Text.']);
});

test('an indented heading is accepted', () => {
  const incident = parse(`${FRONT}${UPDATE}\n   ## 2026-12-01T10:40Z resolved\nDone.\n`);
  assert.equal(incident.resolved, true);
  assert.equal(incident.updates.length, 2);
});

test('hash lines without a space or timestamp stay ordinary text', () => {
  const incident = parse(`${FRONT}${UPDATE}#1 priority\n#hashtag\n`);
  assert.deepEqual(incident.updates[0].paragraphs, ['Text.\n#1 priority\n#hashtag']);
});

test('a space free heading with an impossible date fails', () => {
  assertFails(`${FRONT}${UPDATE}\n##2026-13-01T10:40Z resolved\nDone.\n`, 'not a real date and time', { line: 10 });
});

test('XML illegal control characters are stripped from title and text', () => {
  const dirty = `---\ntitle: Del\fayed${ESC} API\nimpact: degraded\ncomponents: api\n---\n\n## 2026-12-01T09:12Z investigating\nTe\fx${ESC}t.\n`;
  const incident = parse(dirty);
  assert.equal(incident.title, 'Delayed API');
  assert.deepEqual(incident.updates[0].paragraphs, ['Text.']);
});

test('rejects no updates, empty updates and duplicate timestamps', () => {
  assertFails(FRONT, 'no updates');
  assertFails(`${FRONT}\n\n`, 'no updates');
  assertFails(`${FRONT}\n## 2026-12-01T09:12Z investigating\n\n   \n`, 'update has no text', { line: 7 });
  assertFails(
    `${FRONT}\n## 2026-12-01T09:12Z investigating\nA.\n\n## 2026-12-01T09:12Z identified\nB.\n`,
    'duplicate update timestamp',
    { line: 10 },
  );
  assertFails(
    `${FRONT}\n## 2026-12-01T09:12Z investigating\nA.\n\n## 2026-12-01 09:12:00Z identified\nB.\n`,
    'duplicate update timestamp',
  );
});

async function withTempDir(run) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'incidents-'));
  try {
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('loadIncidents returns incidents sorted by start descending and ignores dotfiles', () =>
  withTempDir(async (dir) => {
    await writeFile(path.join(dir, '2026-11-01-older.md'), `${FRONT}\n## 2026-11-01T09:00Z resolved\nOld.\n`);
    await writeFile(path.join(dir, '2026-12-01-newer.md'), CANONICAL);
    await writeFile(path.join(dir, '.gitkeep'), '');
    await mkdir(path.join(dir, '.hidden'));

    const incidents = await loadIncidents(dir, options);
    assert.deepEqual(
      incidents.map((incident) => incident.id),
      ['2026-12-01-newer', '2026-11-01-older'],
    );
  }));

async function rejectedFileNames(dir) {
  try {
    await loadIncidents(dir, options);
  } catch (error) {
    assert.ok(error instanceof IncidentsError);
    return error.errors;
  }
  return assert.fail('expected loadIncidents to reject');
}

for (const name of ['2026-12-10-api-down', '2026-12-10-api-down.MD', '2026-12-10-api-down.markdown', 'notes.txt', 'README']) {
  test(`loadIncidents rejects the file ${name} with a bad file name error`, () =>
    withTempDir(async (dir) => {
      await writeFile(path.join(dir, name), CANONICAL);
      const errors = await rejectedFileNames(dir);
      assert.deepEqual(errors.map((error) => error.fileName), [name]);
      assert.ok(errors[0].reason.includes(BAD_FILE_NAME));
    }));
}

test('loadIncidents rejects a sub directory', () =>
  withTempDir(async (dir) => {
    await mkdir(path.join(dir, 'sub'));
    await writeFile(path.join(dir, 'sub', '2026-01-01-deep.md'), CANONICAL);
    const errors = await rejectedFileNames(dir);
    assert.deepEqual(errors.map((error) => error.fileName), ['sub']);
    assert.ok(errors[0].reason.includes(NESTED_DIRECTORY));
  }));

test('loadIncidents aggregates bad names, directories and parse errors in one error', () =>
  withTempDir(async (dir) => {
    await writeFile(path.join(dir, '2026-12-01-good.md'), CANONICAL);
    await writeFile(path.join(dir, 'x.MD'), CANONICAL);
    await writeFile(path.join(dir, '2026-12-02-bad.md'), 'no front matter');
    await mkdir(path.join(dir, 'sub'));
    const errors = await rejectedFileNames(dir);
    assert.deepEqual(errors.map((error) => error.fileName), ['2026-12-02-bad.md', 'sub', 'x.MD']);
  }));

test('loadIncidents returns an empty list for a missing directory', () =>
  withTempDir(async (dir) => {
    assert.deepEqual(await loadIncidents(path.join(dir, 'missing'), options), []);
  }));

test('loadIncidents throws one IncidentsError listing every bad file', () =>
  withTempDir(async (dir) => {
    await writeFile(path.join(dir, '2026-12-01-good.md'), CANONICAL);
    await writeFile(path.join(dir, '2026-12-02-bad-one.md'), 'no front matter');
    await writeFile(path.join(dir, '2026-12-03-bad-two.md'), `${FRONT}\nstray\n${UPDATE}`);

    await assert.rejects(loadIncidents(dir, options), (error) => {
      assert.ok(error instanceof IncidentsError);
      assert.equal(error.errors.length, 2);
      assert.deepEqual(
        error.errors.map((item) => item.fileName),
        ['2026-12-02-bad-one.md', '2026-12-03-bad-two.md'],
      );
      assert.equal(error.message, error.errors.map((item) => item.message).join('\n'));
      assert.ok(error.message.includes('2026-12-02-bad-one.md'));
      assert.ok(error.message.includes('2026-12-03-bad-two.md'));
      return true;
    });
  }));

test('readIncidents returns valid incidents in order plus one error per bad entry', () =>
  withTempDir(async (dir) => {
    await writeFile(path.join(dir, '2026-11-01-older.md'), `${FRONT}\n## 2026-11-01T09:00Z resolved\nOld.\n`);
    await writeFile(path.join(dir, '2026-12-01-newer.md'), CANONICAL);
    await writeFile(path.join(dir, '2026-12-02-bad-one.md'), 'no front matter');
    await writeFile(path.join(dir, 'notes.txt'), CANONICAL);

    const { incidents, errors } = await readIncidents(dir, options);
    assert.deepEqual(
      incidents.map((incident) => incident.id),
      ['2026-12-01-newer', '2026-11-01-older'],
    );
    assert.deepEqual(errors.map((error) => error.fileName), ['2026-12-02-bad-one.md', 'notes.txt']);
    assert.ok(errors.every((error) => error instanceof IncidentError));
    assert.ok(errors[0].reason.includes('missing opening'));
    assert.ok(errors[1].reason.includes(BAD_FILE_NAME));

    await assert.rejects(loadIncidents(dir, options), (error) => {
      assert.ok(error instanceof IncidentsError);
      assert.deepEqual(error.errors.map((item) => item.fileName), ['2026-12-02-bad-one.md', 'notes.txt']);
      return true;
    });
  }));

test('readIncidents returns empty arrays for a missing directory', () =>
  withTempDir(async (dir) => {
    assert.deepEqual(await readIncidents(path.join(dir, 'missing'), options), { incidents: [], errors: [] });
  }));

const UNREADABLE_REASON = 'is not a readable file';
const SYMLINK_SKIP_REASON = 'symlink creation is not permitted on this platform';

for (const [label, makeTarget] of [
  ['a directory', async (dir) => {
    const target = path.join(dir, 'target-dir');
    await mkdir(target);
    return target;
  }],
  ['a missing target', async (dir) => path.join(dir, 'missing-target')],
]) {
  test(`an incident named symlink pointing to ${label} is one IncidentError and does not stop the rest`, (t) =>
    withTempDir(async (dir) => {
      const link = '2026-12-05-linked.md';
      await writeFile(path.join(dir, '2026-12-01-newer.md'), CANONICAL);
      try {
        await symlink(await makeTarget(dir), path.join(dir, link));
      } catch {
        t.skip(SYMLINK_SKIP_REASON);
        return;
      }
      const { incidents, errors } = await readIncidents(dir, options);
      assert.deepEqual(incidents.map((incident) => incident.id), ['2026-12-01-newer']);
      const linkErrors = errors.filter((error) => error.fileName === link);
      assert.equal(linkErrors.length, 1);
      assert.ok(linkErrors[0] instanceof IncidentError);
      assert.equal(linkErrors[0].reason, UNREADABLE_REASON);
      await assert.rejects(loadIncidents(dir, options), IncidentsError);
    }));
}

const EXAMPLE_DIR = 'examples';
const EXAMPLE_FILE = '2026-01-15-example-incident.md';
const EXAMPLE_UPDATE_COUNT = 4;

test('the documented example incident parses as a resolved incident with the real component ids', async () => {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const text = await readFile(path.join(root, EXAMPLE_DIR, EXAMPLE_FILE), 'utf8');
  const incident = parseIncident(text, EXAMPLE_FILE, options);
  assert.equal(incident.resolved, true);
  assert.equal(incident.state, INCIDENT_STATE.RESOLVED);
  assert.equal(incident.updates.length, EXAMPLE_UPDATE_COUNT);
});

test('the real incidents directory loads with the real component ids', async () => {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', DEFAULT_INCIDENTS_DIR);
  assert.ok(Array.isArray(await loadIncidents(dir, options)));
});
