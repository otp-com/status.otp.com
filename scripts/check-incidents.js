import { parseArgs } from 'node:util';
import { COMPONENTS } from '../config/components.js';
import { DEFAULT_INCIDENTS_DIR, GITHUB_ACTIONS_ENV, GITHUB_ACTIONS_TRUE } from '../src/constants.js';
import { formatIncidentErrors } from '../src/incident-report.js';
import { readIncidents } from '../src/incidents.js';

async function main() {
  const { values } = parseArgs({
    options: { incidents: { type: 'string', default: DEFAULT_INCIDENTS_DIR } },
  });
  const { incidents, errors } = await readIncidents(values.incidents, {
    componentIds: COMPONENTS.map((component) => component.id),
  });
  if (errors.length === 0) {
    console.log(`incident files ok: ${incidents.length}`);
    return;
  }
  const annotations = process.env[GITHUB_ACTIONS_ENV] === GITHUB_ACTIONS_TRUE;
  for (const line of formatIncidentErrors(errors, { annotations })) console.log(line);
  console.error(`invalid incident files: ${errors.length}`);
  process.exitCode = 1;
}

try {
  await main();
} catch (error) {
  console.error(`incident check failed: ${error.message}`);
  process.exitCode = 1;
}
