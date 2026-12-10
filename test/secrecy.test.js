import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { COMPONENTS } from '../config/components.js';
import { SITE } from '../config/site.js';
import { fixtureHistory } from '../fixtures/history.js';
import { fixtureIncidentFiles, parseIncidentFiles } from '../fixtures/incidents.js';
import { readTree } from '../fixtures/read-tree.js';
import { COMPONENT_KIND, OUTPUT_FILE, PROBE, PROBE_ERROR, STATUS } from '../src/constants.js';
import { buildSite } from '../src/build.js';
import { buildProbeDocument } from '../src/probe-document.js';
import { runProbeCli } from '../src/probe-cli.js';
import { probeAll } from '../src/probe.js';
import { writeSite } from '../src/write-site.js';

const NOW = new Date('2026-12-10T10:30:00.000Z');
const HTTP_ERROR_STATUS = 500;
const HEALTHY_BODY = '{"status":"ok","redis":"up","db":"up","maintenance":{"panel":false,"api":false,"jobs":false}}';
const FIXTURE_INCIDENT_COUNT = 4;
const EXIT_OK = 0;
const EXIT_FAILURE = 1;
const CLI_FAILURE_LINE = 'probe run failed: Error';
const CONSOLE_METHODS = ['log', 'error', 'warn', 'info'];
const STREAMS = ['stdout', 'stderr'];

const probed = COMPONENTS.filter((component) => component.env);
const apiComponent = COMPONENTS.find((component) => component.kind === COMPONENT_KIND.API_HEALTH);

const sentinels = new Map(
  probed.map((component) => {
    const host = `secret-host-${component.id}.invalid`;
    const pathPart = `secret-path-${component.id}/token-${component.id}`;
    const query = `apikey=secret-key-${component.id}`;
    return [component.env, { url: `https://${host}/${pathPart}?${query}`, host, pathPart, query }];
  }),
);
const env = Object.fromEntries([...sentinels].map(([name, sentinel]) => [name, sentinel.url]));
const forbidden = [...sentinels.values()].flatMap((sentinel) => [sentinel.url, sentinel.host, sentinel.pathPart, sentinel.query]);
const apiUrl = env[apiComponent.env];

function leaks(text) {
  return forbidden.filter((fragment) => text.includes(fragment));
}

function ok(body = '') {
  return new Response(body, { status: PROBE.HEALTHY_HTTP_STATUS });
}

// Records every write to the real streams and console, still forwarding it so the test runner keeps working.
async function captureOutput(run) {
  const captured = [];
  const originals = [];
  for (const stream of STREAMS) {
    const original = process[stream].write;
    originals.push(() => {
      process[stream].write = original;
    });
    process[stream].write = function write(chunk, ...rest) {
      captured.push(String(chunk));
      return original.call(this, chunk, ...rest);
    };
  }
  for (const method of CONSOLE_METHODS) {
    const original = console[method];
    originals.push(() => {
      console[method] = original;
    });
    console[method] = (...args) => {
      captured.push(args.map(String).join(' '));
      return original.apply(console, args);
    };
  }
  try {
    const value = await run();
    return { value, captured };
  } finally {
    for (const restore of originals) restore();
  }
}

function recordingFetch(impl) {
  const urls = [];
  const fetchImpl = async (url, init) => {
    urls.push(url);
    return impl(url, init);
  };
  return { fetchImpl, urls };
}

function throwingImpl(url) {
  const host = new URL(url).hostname;
  throw new TypeError(`fetch failed ${url}`, { cause: new Error(`connect ENOTFOUND ${host} ${url}`) });
}

const noSleep = async () => {};

const scenarios = {
  'healthy API and others up': {
    impl: async (url) => (url === apiUrl ? ok(HEALTHY_BODY) : ok()),
    expected: () => Object.fromEntries(probed.map((component) => [component.id, { status: STATUS.OPERATIONAL }])),
    failing: false,
  },
  'every request throws with the URL in message and cause': {
    impl: async (url) => throwingImpl(url),
    expected: () =>
      Object.fromEntries(probed.map((component) => [component.id, { status: STATUS.MAJOR_OUTAGE, error: PROBE_ERROR.NETWORK }])),
    failing: true,
  },
  'invalid API body echoing the URL and failing others': {
    impl: async (url) =>
      url === apiUrl ? ok(JSON.stringify({ echoed: url })) : new Response('', { status: HTTP_ERROR_STATUS }),
    expected: () =>
      Object.fromEntries(
        probed.map((component) => [
          component.id,
          {
            status: STATUS.MAJOR_OUTAGE,
            error: component.id === apiComponent.id ? PROBE_ERROR.INVALID_BODY : PROBE_ERROR.HTTP_STATUS,
          },
        ]),
      ),
    failing: true,
  },
};

for (const [name, scenario] of Object.entries(scenarios)) {
  test(`no probed URL leaks anywhere: ${name}`, async () => {
    const logs = [];
    const { fetchImpl, urls } = recordingFetch(scenario.impl);
    const root = await mkdtemp(path.join(os.tmpdir(), 'otp-status-secrecy-'));
    try {
      const { value, captured } = await captureOutput(async () => {
        const rawResults = await probeAll(COMPONENTS, env, {
          fetchImpl,
          sleep: noSleep,
          log: (line) => logs.push(String(line)),
        });
        const probeDocument = buildProbeDocument(COMPONENTS, rawResults, NOW);
        const result = buildSite({
          components: COMPONENTS,
          site: SITE,
          probeDocument,
          history: fixtureHistory(NOW, COMPONENTS),
          incidents: parseIncidentFiles(fixtureIncidentFiles(NOW), COMPONENTS.map((component) => component.id)),
          now: NOW,
        });
        const dist = path.join(root, 'dist');
        await writeSite(dist, result.files);
        return { probeDocument, result, tree: await readTree(dist) };
      });
      const { probeDocument, result, tree } = value;

      for (const [id, expected] of Object.entries(scenario.expected())) {
        assert.deepEqual(probeDocument.components[id], expected, id);
      }
      for (const component of probed) assert.ok(urls.includes(env[component.env]), `no fetch for ${component.id}`);
      if (scenario.failing) assert.ok(logs.length > 0, 'expected failure log lines');

      for (const expected of [OUTPUT_FILE.INDEX, OUTPUT_FILE.STATUS_JSON, OUTPUT_FILE.FEED_ATOM, OUTPUT_FILE.FEED_RSS]) {
        assert.ok(tree.has(expected), `missing ${expected}`);
      }
      const pages = [...tree.keys()].filter((file) => file.startsWith(`${OUTPUT_FILE.INCIDENTS_DIR}/`));
      assert.equal(pages.length, FIXTURE_INCIDENT_COUNT);

      for (const [file, content] of tree) assert.deepEqual(leaks(content), [], file);
      for (const line of logs) assert.deepEqual(leaks(line), [], 'log line');
      for (const chunk of captured) assert.deepEqual(leaks(chunk), [], 'captured process output');
      assert.deepEqual(leaks(JSON.stringify(probeDocument)), [], 'probe document');
      assert.deepEqual(leaks(JSON.stringify(result.history)), [], 'history');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
}

function cliRun({ environment = env, fetchImpl, writeDocument }) {
  const out = [];
  const err = [];
  let written = null;
  const run = () =>
    runProbeCli({
      env: environment,
      outputPath: path.join(os.tmpdir(), 'otp-status-secrecy-unused.json'),
      fetchImpl,
      sleep: noSleep,
      writeDocument:
        writeDocument ??
        (async (_outputPath, text) => {
          written = text;
        }),
      stdout: (line) => out.push(String(line)),
      stderr: (line) => err.push(String(line)),
      now: () => NOW,
    });
  return { run, out, err, written: () => written };
}

test('CLI: all fetches throwing URLs exits 0 and leaks nothing', async () => {
  const { fetchImpl } = recordingFetch(async (url) => throwingImpl(url));
  const cli = cliRun({ fetchImpl });
  const { value: code, captured } = await captureOutput(cli.run);

  assert.equal(code, EXIT_OK);
  assert.deepEqual(leaks(cli.written()), [], 'written document');
  const document = JSON.parse(cli.written());
  for (const component of probed) assert.equal(document.components[component.id].status, STATUS.MAJOR_OUTAGE);
  assert.ok(cli.err.length > 0);
  for (const line of [...cli.out, ...cli.err, ...captured]) assert.deepEqual(leaks(line), [], 'output line');
});

test('CLI: a failing document write prints only the error name and exits 1', async () => {
  const { fetchImpl } = recordingFetch(async (url) => (url === apiUrl ? ok(HEALTHY_BODY) : ok()));
  const cli = cliRun({
    fetchImpl,
    writeDocument: async () => {
      throw new Error(`EACCES: ${apiUrl}`);
    },
  });
  const { value: code, captured } = await captureOutput(cli.run);

  assert.equal(code, EXIT_FAILURE);
  assert.deepEqual([...cli.out, ...cli.err], [CLI_FAILURE_LINE]);
  for (const line of [...cli.out, ...cli.err, ...captured]) assert.deepEqual(leaks(line), [], 'output line');
});

test('CLI: a missing variable exits 1, names it, prints no values and makes no fetch', async () => {
  const [missingName] = sentinels.keys();
  const environment = { ...env };
  delete environment[missingName];
  const { fetchImpl, urls } = recordingFetch(async () => ok());
  const cli = cliRun({ environment, fetchImpl });
  const { value: code, captured } = await captureOutput(cli.run);

  assert.equal(code, EXIT_FAILURE);
  assert.equal(urls.length, 0);
  const output = [...cli.out, ...cli.err].join('\n');
  assert.ok(output.includes(missingName));
  for (const line of [...cli.out, ...cli.err, ...captured]) assert.deepEqual(leaks(line), [], 'output line');
  assert.equal(cli.written(), null);
});
