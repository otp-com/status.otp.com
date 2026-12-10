import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const PATH_SEPARATORS = /[\\/]/;
const PARENT_SEGMENT = '..';

function assertSafeRelativePath(relativePath) {
  if (path.isAbsolute(relativePath) || relativePath.split(PATH_SEPARATORS).includes(PARENT_SEGMENT)) {
    throw new Error(`refusing to write outside the output directory: ${relativePath}`);
  }
}

// Removing the working directory or one of its parents would wipe the project.
function assertDisposable(outDir) {
  const target = path.resolve(outDir);
  const relative = path.relative(target, process.cwd());
  if (relative === '' || !relative.startsWith(PARENT_SEGMENT)) {
    throw new Error(`refusing to remove ${outDir}: it contains the working directory`);
  }
}

export async function writeSite(outDir, files) {
  for (const relativePath of files.keys()) assertSafeRelativePath(relativePath);
  assertDisposable(outDir);

  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  for (const [relativePath, content] of files) {
    const target = path.join(outDir, relativePath);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
  }
}
