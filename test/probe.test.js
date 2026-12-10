import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMPONENTS } from '../config/components.js';
import { COMPONENT_KIND, PROBE, PROBE_ERROR } from '../src/constants.js';
import { MissingEnvError } from '../src/probe-error.js';
import { probeAll, probeOnce, probeWithRetry, requireProbeUrls } from '../src/probe.js';

const SENTINEL_HOST = 'sentinel-api.invalid';
const SENTINEL_URL = `https://${SENTINEL_HOST}/health-path-secret`;

const apiComponent = COMPONENTS.find((c) => c.kind === COMPONENT_KIND.API_HEALTH);
const httpComponent = COMPONENTS.find((c) => c.kind === COMPONENT_KIND.HTTP_OK);
const probedComponents = COMPONENTS.filter((c) => c.env);

const HEALTHY_BODY = '{"status":"ok","redis":"up","db":"up","maintenance":{"panel":false,"api":false,"jobs":false}}';
const HTTP_ERROR_STATUS = 500;

function envFor(components) {
  const env = {};
  for (const component of components) {
    if (component.env) env[component.env] = `https://sentinel-${component.id}.invalid/${component.id}-path-secret`;
  }
  return env;
}

function recordingSleep() {
  const calls = [];
  const sleep = async (ms) => {
    calls.push(ms);
  };
  return { sleep, calls };
}

function namedError(name) {
  const error = new Error(`aborted ${SENTINEL_URL}`);
  error.name = name;
  return error;
}

function failingFetch(counter, error) {
  return async () => {
    counter.count += 1;
    throw error;
  };
}

test('success on first attempt makes one call and zero sleeps', async () => {
  const counter = { count: 0 };
  const fetchImpl = async () => {
    counter.count += 1;
    return new Response(HEALTHY_BODY, { status: PROBE.HEALTHY_HTTP_STATUS });
  };
  const { sleep, calls } = recordingSleep();
  const result = await probeWithRetry(apiComponent, SENTINEL_URL, { fetchImpl, sleep });
  assert.equal(result.ok, true);
  assert.equal(result.attempts, 1);
  assert.ok(result.health);
  assert.equal(counter.count, 1);
  assert.deepEqual(calls, []);
});

test('two failures then success returns ok with attempts 3 and two sleeps', async () => {
  let count = 0;
  const fetchImpl = async () => {
    count += 1;
    if (count < PROBE.MAX_ATTEMPTS) throw new TypeError('fetch failed');
    return new Response(HEALTHY_BODY, { status: PROBE.HEALTHY_HTTP_STATUS });
  };
  const { sleep, calls } = recordingSleep();
  const result = await probeWithRetry(apiComponent, SENTINEL_URL, { fetchImpl, sleep });
  assert.equal(result.ok, true);
  assert.equal(result.attempts, PROBE.MAX_ATTEMPTS);
  assert.deepEqual(calls, [PROBE.RETRY_DELAY_MS, PROBE.RETRY_DELAY_MS]);
});

test('three failures return ok false with the last error kind and no sleep after the last attempt', async () => {
  const errors = [new TypeError('fetch failed'), namedError('TimeoutError'), new TypeError('fetch failed')];
  const lastKinds = [PROBE_ERROR.NETWORK, PROBE_ERROR.TIMEOUT, PROBE_ERROR.NETWORK];
  let count = 0;
  const fetchImpl = async () => {
    throw errors[count++];
  };
  const { sleep, calls } = recordingSleep();
  const result = await probeWithRetry(apiComponent, SENTINEL_URL, { fetchImpl, sleep });
  assert.deepEqual(result, { ok: false, attempts: PROBE.MAX_ATTEMPTS, error: lastKinds[PROBE.MAX_ATTEMPTS - 1] });
  assert.equal(calls.length, PROBE.MAX_ATTEMPTS - 1);
});

test('the last attempt decides the error kind', async () => {
  const sequence = [new TypeError('fetch failed'), new TypeError('fetch failed'), namedError('TimeoutError')];
  let count = 0;
  const fetchImpl = async () => {
    throw sequence[count++];
  };
  const result = await probeWithRetry(apiComponent, SENTINEL_URL, { fetchImpl, sleep: recordingSleep().sleep });
  assert.equal(result.error, PROBE_ERROR.TIMEOUT);
});

test('TimeoutError and AbortError classify as timeout', async () => {
  for (const name of ['TimeoutError', 'AbortError']) {
    const counter = { count: 0 };
    await assert.rejects(
      probeOnce(apiComponent, SENTINEL_URL, { fetchImpl: failingFetch(counter, namedError(name)) }),
      (error) => error.kind === PROBE_ERROR.TIMEOUT,
    );
  }
});

test('other fetch errors classify as network', async () => {
  const counter = { count: 0 };
  const error = new TypeError(`fetch failed: ${SENTINEL_URL}`);
  await assert.rejects(
    probeOnce(apiComponent, SENTINEL_URL, { fetchImpl: failingFetch(counter, error) }),
    (thrown) => thrown.kind === PROBE_ERROR.NETWORK,
  );
});

test('a thrown ProbeError never carries a cause or the URL', async () => {
  const counter = { count: 0 };
  const error = new TypeError(`fetch failed: ${SENTINEL_URL}`);
  error.cause = new Error(SENTINEL_HOST);
  await assert.rejects(
    probeOnce(apiComponent, SENTINEL_URL, { fetchImpl: failingFetch(counter, error) }),
    (thrown) => {
      assert.equal(thrown.cause, undefined);
      assert.ok(!thrown.message.includes(SENTINEL_HOST));
      assert.ok(!String(thrown.stack).includes(SENTINEL_HOST));
      return true;
    },
  );
});

test('non 200 status classifies as http_status', async () => {
  const fetchImpl = async () => new Response('', { status: HTTP_ERROR_STATUS });
  await assert.rejects(
    probeOnce(apiComponent, SENTINEL_URL, { fetchImpl }),
    (error) => error.kind === PROBE_ERROR.HTTP_STATUS,
  );
});

test('200 with non JSON text is invalid_body for an api health component', async () => {
  const fetchImpl = async () => new Response('<html>nope</html>', { status: PROBE.HEALTHY_HTTP_STATUS });
  await assert.rejects(
    probeOnce(apiComponent, SENTINEL_URL, { fetchImpl }),
    (error) => error.kind === PROBE_ERROR.INVALID_BODY,
  );
});

test('200 with JSON violating the contract is invalid_body', async () => {
  const fetchImpl = async () => new Response('{"status":"ok"}', { status: PROBE.HEALTHY_HTTP_STATUS });
  await assert.rejects(
    probeOnce(apiComponent, SENTINEL_URL, { fetchImpl }),
    (error) => error.kind === PROBE_ERROR.INVALID_BODY,
  );
});

test('an http_ok component is healthy on 200 regardless of body', async () => {
  const fetchImpl = async () => new Response('anything at all', { status: PROBE.HEALTHY_HTTP_STATUS });
  const result = await probeOnce(httpComponent, SENTINEL_URL, { fetchImpl });
  assert.deepEqual(result, {});
});

test('a body read failure classifies without leaking the error', async () => {
  const fetchImpl = async () => ({
    status: PROBE.HEALTHY_HTTP_STATUS,
    text: async () => {
      throw namedError('TimeoutError');
    },
  });
  await assert.rejects(
    probeOnce(apiComponent, SENTINEL_URL, { fetchImpl }),
    (error) => error.kind === PROBE_ERROR.TIMEOUT && error.cause === undefined,
  );
});

test('the request carries the user-agent header and an abort signal', async () => {
  let captured;
  const fetchImpl = async (url, init) => {
    captured = { url, init };
    return new Response(HEALTHY_BODY, { status: PROBE.HEALTHY_HTTP_STATUS });
  };
  await probeOnce(apiComponent, SENTINEL_URL, { fetchImpl });
  assert.equal(captured.url, SENTINEL_URL);
  assert.equal(captured.init.headers['user-agent'], PROBE.USER_AGENT);
  assert.ok(captured.init.signal instanceof AbortSignal);
});

test('probeAll starts every probe before any resolves', async () => {
  let started = 0;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const fetchImpl = async () => {
    started += 1;
    await gate;
    return new Response(HEALTHY_BODY, { status: PROBE.HEALTHY_HTTP_STATUS });
  };
  const pending = probeAll(COMPONENTS, envFor(COMPONENTS), { fetchImpl, sleep: recordingSleep().sleep, log() {} });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(started, probedComponents.length);
  release();
  const results = await pending;
  assert.deepEqual(Object.keys(results).sort(), probedComponents.map((c) => c.id).sort());
});

test('probeAll logs component and error kind but never a URL or hostname', async () => {
  const env = envFor(COMPONENTS);
  const fetchImpl = async () => {
    throw new TypeError(`fetch failed: ${Object.values(env).join(' ')}`);
  };
  const lines = [];
  const results = await probeAll(COMPONENTS, env, {
    fetchImpl,
    sleep: recordingSleep().sleep,
    log: (line) => lines.push(line),
  });
  assert.equal(lines.length, probedComponents.length);
  for (const component of probedComponents) {
    const expected = `probe failed: component=${component.id} error=${PROBE_ERROR.NETWORK} attempts=${PROBE.MAX_ATTEMPTS}`;
    assert.ok(lines.includes(expected));
    assert.equal(results[component.id].ok, false);
  }
  const output = lines.join('\n') + JSON.stringify(results);
  assert.ok(!output.includes('.invalid'));
  assert.ok(!output.includes('sentinel'));
});

test('requireProbeUrls names every missing variable and no values', () => {
  const env = { [probedComponents[0].env]: SENTINEL_URL };
  assert.throws(
    () => requireProbeUrls(COMPONENTS, env),
    (error) => {
      assert.ok(error instanceof MissingEnvError);
      for (const component of probedComponents.slice(1)) assert.ok(error.message.includes(component.env));
      assert.ok(!error.message.includes(SENTINEL_HOST));
      return true;
    },
  );
});

test('empty and whitespace values count as missing', () => {
  const env = envFor(COMPONENTS);
  env[probedComponents[0].env] = '';
  env[probedComponents[1].env] = '   ';
  assert.throws(
    () => requireProbeUrls(COMPONENTS, env),
    (error) => error.message.includes(probedComponents[0].env) && error.message.includes(probedComponents[1].env),
  );
});

test('requireProbeUrls maps component ids to urls', () => {
  const env = envFor(COMPONENTS);
  const urls = requireProbeUrls(COMPONENTS, env);
  assert.equal(urls.size, probedComponents.length);
  assert.equal(urls.get(probedComponents[0].id), env[probedComponents[0].env]);
});

test('no fetch call is made when a variable is missing', async () => {
  const counter = { count: 0 };
  const env = envFor(COMPONENTS);
  delete env[probedComponents[0].env];
  await assert.rejects(
    probeAll(COMPONENTS, env, { fetchImpl: failingFetch(counter, new Error('x')), sleep: recordingSleep().sleep }),
    MissingEnvError,
  );
  assert.equal(counter.count, 0);
});
