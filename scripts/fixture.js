import { parseArgs } from 'node:util';
import { buildFixtureSite } from '../fixtures/index.js';
import { DEFAULT_OUT_DIR } from '../src/constants.js';
import { mergeStaticFiles, readStaticFiles } from '../src/static-files.js';
import { summarize } from '../src/summary.js';
import { writeSite } from '../src/write-site.js';

async function main() {
  const { values } = parseArgs({
    options: {
      out: { type: 'string', default: DEFAULT_OUT_DIR },
      now: { type: 'string' },
    },
  });
  const now = values.now === undefined ? new Date() : new Date(values.now);
  if (Number.isNaN(now.getTime())) throw new Error('--now is not a valid ISO date');

  const result = buildFixtureSite(now);
  const files = mergeStaticFiles(result.files, await readStaticFiles());
  await writeSite(values.out, files);
  for (const line of summarize(result.statusDocument, files.size)) console.log(line);
}

try {
  await main();
} catch (error) {
  console.error(`fixture build failed: ${error.message}`);
  process.exitCode = 1;
}
