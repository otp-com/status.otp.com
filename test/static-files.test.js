import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { OUTPUT_FILE } from '../src/constants.js';
import { mergeStaticFiles, readStaticFiles } from '../src/static-files.js';

const FAVICON_ICO_BYTES = 15086;
const SVG_PREFIX = '<svg';

test('readStaticFiles returns exactly the two favicon files for the repo static directory', async () => {
  const files = await readStaticFiles();
  assert.deepEqual([...files.keys()], [OUTPUT_FILE.FAVICON_ICO, OUTPUT_FILE.FAVICON_SVG]);
  const ico = files.get(OUTPUT_FILE.FAVICON_ICO);
  assert.ok(Buffer.isBuffer(ico));
  assert.equal(ico.length, FAVICON_ICO_BYTES);
  assert.ok(files.get(OUTPUT_FILE.FAVICON_SVG).toString('utf8').startsWith(SVG_PREFIX));
});

test('readStaticFiles sorts names and skips dotfiles', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'otp-status-static-'));
  try {
    for (const name of ['b.txt', 'a.txt', '.hidden']) await writeFile(path.join(dir, name), name);
    await mkdir(path.join(dir, 'sub'));
    await writeFile(path.join(dir, 'sub', 'c.txt'), 'c.txt');
    assert.deepEqual([...(await readStaticFiles(dir)).keys()], ['a.txt', 'b.txt']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('mergeStaticFiles adds files and throws on a name collision', () => {
  const generated = new Map([[OUTPUT_FILE.INDEX, 'html']]);
  const merged = mergeStaticFiles(generated, new Map([[OUTPUT_FILE.FAVICON_SVG, Buffer.from('x')]]));
  assert.deepEqual([...merged.keys()], [OUTPUT_FILE.INDEX, OUTPUT_FILE.FAVICON_SVG]);
  assert.equal(generated.size, 1);
  assert.throws(() => mergeStaticFiles(generated, new Map([[OUTPUT_FILE.INDEX, Buffer.from('x')]])), /collides/);
});
