import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const POSIX_SEPARATOR = '/';
const TEXT_DECODER = new TextDecoder('utf-8', { fatal: true });
const BINARY_ENCODING = 'latin1';

// Binary files (the ico) are not valid UTF-8; latin1 keeps them as a lossless string so equality still means byte equality.
function decode(buffer) {
  try {
    return TEXT_DECODER.decode(buffer);
  } catch {
    return buffer.toString(BINARY_ENCODING);
  }
}

export async function readTree(dir) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  const files = new Map();
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const absolute = path.join(entry.parentPath, entry.name);
    const relative = path.relative(dir, absolute).split(path.sep).join(POSIX_SEPARATOR);
    files.set(relative, decode(await readFile(absolute)));
  }
  return files;
}
