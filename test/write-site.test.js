import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { writeSite } from '../src/write-site.js';

async function withTemp(callback) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'otp-status-write-'));
  try {
    await callback(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('writeSite replaces the directory and creates sub directories', async () => {
  await withTemp(async (root) => {
    const out = path.join(root, 'dist');
    await mkdir(out);
    await writeFile(path.join(out, 'stale.txt'), 'old');
    await writeSite(out, new Map([['a/b.txt', 'content']]));
    assert.equal(await readFile(path.join(out, 'a/b.txt'), 'utf8'), 'content');
    await assert.rejects(readFile(path.join(out, 'stale.txt')));
  });
});

test('writeSite refuses absolute and parent paths without touching the directory', async () => {
  await withTemp(async (root) => {
    const out = path.join(root, 'dist');
    await mkdir(out);
    await writeFile(path.join(out, 'keep.txt'), 'kept');
    for (const bad of [path.join(root, 'abs.txt'), '../escape.txt', 'a/../../escape.txt']) {
      await assert.rejects(writeSite(out, new Map([[bad, 'x']])));
    }
    assert.equal(await readFile(path.join(out, 'keep.txt'), 'utf8'), 'kept');
  });
});

test('writeSite refuses to remove the working directory', async () => {
  await assert.rejects(writeSite('.', new Map()));
});
