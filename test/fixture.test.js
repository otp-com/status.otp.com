import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { readTree } from '../fixtures/read-tree.js';
import { OUTPUT_FILE } from '../src/constants.js';
import { STATIC_DIR } from '../src/static-files.js';

const run = promisify(execFile);
const FIXTURE_SCRIPT = path.resolve('scripts/fixture.js');
const FIXED_NOW = '2026-12-10T10:30:00.000Z';
const FIXTURE_INCIDENT_COUNT = 4;

async function runFixture(dir) {
  await run(process.execPath, [FIXTURE_SCRIPT, '--out', dir, '--now', FIXED_NOW]);
  return readTree(dir);
}

test('fixture pipeline writes the full site and is deterministic for a fixed now', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'otp-status-fixture-'));
  try {
    const first = await runFixture(path.join(root, 'a'));
    const second = await runFixture(path.join(root, 'b'));

    for (const name of [OUTPUT_FILE.INDEX, OUTPUT_FILE.STATUS_JSON, OUTPUT_FILE.FEED_ATOM, OUTPUT_FILE.FEED_RSS]) {
      assert.ok(first.has(name), name);
    }
    const pages = [...first.keys()].filter((name) => name.startsWith(`${OUTPUT_FILE.INCIDENTS_DIR}/`));
    assert.equal(pages.length, FIXTURE_INCIDENT_COUNT);

    for (const name of [OUTPUT_FILE.FAVICON_ICO, OUTPUT_FILE.FAVICON_SVG]) assert.ok(first.has(name), name);
    const written = await readFile(path.join(root, 'a', OUTPUT_FILE.FAVICON_ICO));
    assert.ok(written.equals(await readFile(path.join(STATIC_DIR, OUTPUT_FILE.FAVICON_ICO))));

    assert.deepEqual([...second.keys()].sort(), [...first.keys()].sort());
    for (const [name, content] of first) assert.equal(second.get(name), content, name);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
