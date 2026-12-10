import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { COMPONENTS } from '../config/components.js';
import { DEFAULT_PROBE_OUTPUT_PATH } from './constants.js';
import { buildProbeDocument } from './probe-document.js';
import { MissingEnvError } from './probe-error.js';
import { probeAll } from './probe.js';

const JSON_INDENT = 2;
const EXIT_OK = 0;
const EXIT_FAILURE = 1;

async function defaultWriteDocument(outputPath, text) {
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, text);
}

export async function runProbeCli({
  env,
  outputPath = DEFAULT_PROBE_OUTPUT_PATH,
  fetchImpl,
  sleep,
  writeDocument = defaultWriteDocument,
  stdout = console.log,
  stderr = console.error,
  now = () => new Date(),
}) {
  try {
    const rawResults = await probeAll(COMPONENTS, env, { fetchImpl, sleep, log: stderr });
    const document = buildProbeDocument(COMPONENTS, rawResults, now());
    await writeDocument(outputPath, `${JSON.stringify(document, null, JSON_INDENT)}\n`);
    for (const [id, entry] of Object.entries(document.components)) {
      stdout(`${id}: ${entry.status}`);
    }
    return EXIT_OK;
  } catch (error) {
    // Never print message, stack or the error object: they can embed probed URLs.
    stderr(error instanceof MissingEnvError ? error.message : `probe run failed: ${error?.name}`);
    return EXIT_FAILURE;
  }
}
