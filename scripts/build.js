import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { COMPONENTS } from '../config/components.js';
import { SITE } from '../config/site.js';
import {
  DEFAULT_HISTORY_PATH,
  DEFAULT_INCIDENTS_DIR,
  DEFAULT_OUT_DIR,
  DEFAULT_PROBE_OUTPUT_PATH,
  FS_NOT_FOUND_CODE,
} from '../src/constants.js';
import { buildSite } from '../src/build.js';
import { emptyHistory, parseHistory } from '../src/history.js';
import { toLogLine } from '../src/incident-report.js';
import { readIncidents } from '../src/incidents.js';
import { parseProbeDocument } from '../src/probe-document.js';
import { mergeStaticFiles, readStaticFiles } from '../src/static-files.js';
import { summarize } from '../src/summary.js';
import { writeSite } from '../src/write-site.js';

const JSON_INDENT = 2;

async function readIfExists(path) {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (error.code === FS_NOT_FOUND_CODE) return null;
    throw error;
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      probe: { type: 'string', default: DEFAULT_PROBE_OUTPUT_PATH },
      history: { type: 'string', default: DEFAULT_HISTORY_PATH },
      incidents: { type: 'string', default: DEFAULT_INCIDENTS_DIR },
      out: { type: 'string', default: DEFAULT_OUT_DIR },
      now: { type: 'string' },
    },
  });
  const now = values.now === undefined ? new Date() : new Date(values.now);
  if (Number.isNaN(now.getTime())) throw new Error('--now is not a valid ISO date');

  const probeText = await readIfExists(values.probe);
  if (probeText === null) throw new Error(`probe file not found: ${values.probe}`);
  const probeDocument = parseProbeDocument(probeText);

  const { incidents, errors: incidentErrors } = await readIncidents(values.incidents, {
    componentIds: COMPONENTS.map((component) => component.id),
  });
  for (const error of incidentErrors) {
    console.error(toLogLine(`incident file skipped: ${error.fileName}: ${error.reason}`));
  }

  const historyText = await readIfExists(values.history);
  const history = historyText === null ? emptyHistory() : parseHistory(historyText);

  const result = buildSite({ components: COMPONENTS, site: SITE, probeDocument, history, incidents, now });
  const files = mergeStaticFiles(result.files, await readStaticFiles());
  await writeSite(values.out, files);

  await mkdir(dirname(values.history), { recursive: true });
  await writeFile(values.history, `${JSON.stringify(result.history, null, JSON_INDENT)}\n`);

  for (const line of summarize(result.statusDocument, files.size)) console.log(line);
  if (incidentErrors.length > 0) console.log(`skipped incident files: ${incidentErrors.length}`);
}

try {
  await main();
} catch (error) {
  console.error(toLogLine(`build failed: ${error.message}`));
  process.exitCode = 1;
}
