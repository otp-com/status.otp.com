import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { COMPONENTS } from '../config/components.js';
import { listedComponents } from '../src/components.js';
import {
  DEFAULT_INCIDENTS_DIR,
  GITHUB_ACTIONS_ENV,
  GITHUB_ACTIONS_TRUE,
  INCIDENT_PAGE_EXTENSION,
  OUTPUT_FILE,
  PROBE_RESULT_SCHEMA_VERSION,
  STATUS,
} from '../src/constants.js';
import { STATIC_DIR } from '../src/static-files.js';

const run = promisify(execFile);
const BUILD_SCRIPT = path.resolve('scripts/build.js');
const CHECK_SCRIPT = path.resolve('scripts/check-incidents.js');
const NOW = '2026-12-10T10:30:00.000Z';
const GOOD_FILE = '2026-12-01-good-incident.md';
const BAD_FILE = '2026-12-02-bad-incident.md';
const GOOD_TITLE = 'Sentinel good incident title';
const BAD_TITLE = 'Sentinel bad incident title';
const BAD_REASON = 'unknown impact';
const HOSTILE_NAME = 'x\n::stop-commands::t';
const ANY_LINE_BREAK = /\r?\n|\r/;
const ENV_KEYS_TO_DROP = [GITHUB_ACTIONS_ENV];

const GOOD_TEXT = `---
title: ${GOOD_TITLE}
impact: degraded
components: api
---

## 2026-12-01T09:12Z resolved
Fine.
`;

const BAD_TEXT = `---
title: ${BAD_TITLE}
impact: sideways
components: api
---

## 2026-12-02T09:12Z resolved
Broken.
`;

async function withRoot(body) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'otp-status-cli-'));
  try {
    await body(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function setup(root, files) {
  const incidents = path.join(root, DEFAULT_INCIDENTS_DIR);
  await mkdir(incidents);
  for (const [name, text] of Object.entries(files)) await writeFile(path.join(incidents, name), text);
  const probe = path.join(root, 'probe.json');
  const components = Object.fromEntries(COMPONENTS.map((component) => [component.id, { status: STATUS.OPERATIONAL }]));
  await writeFile(probe, JSON.stringify({ schemaVersion: PROBE_RESULT_SCHEMA_VERSION, checkedAt: NOW, components }));
  return { incidents, probe, history: path.join(root, 'history.json'), out: path.join(root, 'dist') };
}

async function exec(script, args, env = {}) {
  const base = { ...process.env };
  for (const key of ENV_KEYS_TO_DROP) delete base[key];
  try {
    const { stdout, stderr } = await run(process.execPath, [script, ...args], { env: { ...base, ...env } });
    return { code: 0, stdout, stderr };
  } catch (error) {
    return { code: error.code, stdout: error.stdout, stderr: error.stderr };
  }
}

function buildArgs(paths) {
  return ['--probe', paths.probe, '--history', paths.history, '--incidents', paths.incidents, '--out', paths.out, '--now', NOW];
}

async function exists(file) {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}

test('build leaves a malformed incident out, publishes the rest and records history', () =>
  withRoot(async (root) => {
    const paths = await setup(root, { [GOOD_FILE]: GOOD_TEXT, [BAD_FILE]: BAD_TEXT });
    const result = await exec(BUILD_SCRIPT, buildArgs(paths));

    assert.equal(result.code, 0, result.stderr);
    assert.ok(result.stderr.includes(`incident file skipped: ${BAD_FILE}: `), result.stderr);
    assert.ok(result.stderr.includes(BAD_REASON), result.stderr);
    assert.ok(result.stdout.includes('skipped incident files: 1'), result.stdout);

    const index = await readFile(path.join(paths.out, OUTPUT_FILE.INDEX), 'utf8');
    assert.ok(index.includes(GOOD_TITLE));
    assert.ok(!index.includes(BAD_TITLE));
    for (const name of [OUTPUT_FILE.FAVICON_ICO, OUTPUT_FILE.FAVICON_SVG]) {
      assert.ok(await exists(path.join(paths.out, name)), name);
    }
    const ico = await readFile(path.join(paths.out, OUTPUT_FILE.FAVICON_ICO));
    assert.ok(ico.equals(await readFile(path.join(STATIC_DIR, OUTPUT_FILE.FAVICON_ICO))));
    const pageDir = path.join(paths.out, OUTPUT_FILE.INCIDENTS_DIR);
    assert.ok(await exists(path.join(pageDir, GOOD_FILE.replace('.md', INCIDENT_PAGE_EXTENSION))));
    assert.ok(!(await exists(path.join(pageDir, BAD_FILE.replace('.md', INCIDENT_PAGE_EXTENSION)))));

    const history = JSON.parse(await readFile(paths.history, 'utf8'));
    const [counts] = Object.values(history.days);
    assert.deepEqual(Object.keys(counts), listedComponents(COMPONENTS).map((component) => component.id));
    for (const component of listedComponents(COMPONENTS)) {
      const total = Object.values(counts[component.id]).reduce((sum, count) => sum + count, 0);
      assert.equal(total, 1, component.id);
    }
  }));

test('build never lets a file name with a line break forge a workflow command', (t) =>
  withRoot(async (root) => {
    const paths = await setup(root, { [GOOD_FILE]: GOOD_TEXT });
    try {
      await writeFile(path.join(paths.incidents, HOSTILE_NAME), GOOD_TEXT);
    } catch {
      t.skip('the platform refuses file names with a line break');
      return;
    }
    const result = await exec(BUILD_SCRIPT, buildArgs(paths));
    assert.equal(result.code, 0, result.stderr);
    assert.ok(result.stderr.includes('incident file skipped: '), result.stderr);
    for (const output of [result.stdout, result.stderr]) {
      for (const line of output.split(ANY_LINE_BREAK)) {
        assert.ok(!line.trimStart().startsWith('::'), line);
      }
    }
  }));

test('build with only valid incidents prints no skipped line', () =>
  withRoot(async (root) => {
    const paths = await setup(root, { [GOOD_FILE]: GOOD_TEXT });
    const result = await exec(BUILD_SCRIPT, buildArgs(paths));
    assert.equal(result.code, 0, result.stderr);
    assert.equal(result.stderr, '');
    assert.ok(!result.stdout.includes('skipped incident files'));
  }));

test('build still fails on a corrupted history and leaves the file untouched', () =>
  withRoot(async (root) => {
    const paths = await setup(root, { [GOOD_FILE]: GOOD_TEXT, [BAD_FILE]: BAD_TEXT });
    const corrupted = '{ not json';
    await writeFile(paths.history, corrupted);
    const result = await exec(BUILD_SCRIPT, buildArgs(paths));

    assert.equal(result.code, 1);
    assert.ok(result.stderr.includes('build failed: '), result.stderr);
    assert.equal(await readFile(paths.history, 'utf8'), corrupted);
  }));

test('check reports ok for valid incident files', () =>
  withRoot(async (root) => {
    const paths = await setup(root, { [GOOD_FILE]: GOOD_TEXT });
    const result = await exec(CHECK_SCRIPT, ['--incidents', paths.incidents]);
    assert.equal(result.code, 0, result.stderr);
    assert.equal(result.stdout.trim(), 'incident files ok: 1');
  }));

test('check fails with a plain line outside GitHub Actions', () =>
  withRoot(async (root) => {
    const paths = await setup(root, { [GOOD_FILE]: GOOD_TEXT, [BAD_FILE]: BAD_TEXT });
    const result = await exec(CHECK_SCRIPT, ['--incidents', paths.incidents]);
    assert.equal(result.code, 1);
    assert.ok(result.stdout.startsWith(`${BAD_FILE}: `), result.stdout);
    assert.ok(!result.stdout.includes('::error'));
    assert.ok(result.stderr.includes('invalid incident files: 1'), result.stderr);
  }));

test('check prints workflow annotations when GITHUB_ACTIONS is true', () =>
  withRoot(async (root) => {
    const paths = await setup(root, { [GOOD_FILE]: GOOD_TEXT, [BAD_FILE]: BAD_TEXT });
    const result = await exec(CHECK_SCRIPT, ['--incidents', paths.incidents], { [GITHUB_ACTIONS_ENV]: GITHUB_ACTIONS_TRUE });
    assert.equal(result.code, 1);
    assert.ok(
      result.stdout.startsWith(`::error file=${DEFAULT_INCIDENTS_DIR}/${BAD_FILE},title=Invalid incident file::`),
      result.stdout,
    );
    assert.ok(result.stderr.includes('invalid incident files: 1'), result.stderr);
  }));
