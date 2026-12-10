import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const POSIX_SEPARATOR = '/';

export async function readTree(dir) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  const files = new Map();
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const absolute = path.join(entry.parentPath, entry.name);
    const relative = path.relative(dir, absolute).split(path.sep).join(POSIX_SEPARATOR);
    files.set(relative, await readFile(absolute, 'utf8'));
  }
  return files;
}
