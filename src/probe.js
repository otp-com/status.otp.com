import { ABORT_ERROR_NAMES, COMPONENT_KIND, PROBE, PROBE_ERROR } from './constants.js';
import { parseHealth } from './health.js';
import { MissingEnvError, ProbeError } from './probe-error.js';

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Only the error name is read: fetch errors embed the probed URL in message and cause.
function classifyTransportError(error) {
  if (error instanceof ProbeError) return error;
  const kind = ABORT_ERROR_NAMES.includes(error?.name) ? PROBE_ERROR.TIMEOUT : PROBE_ERROR.NETWORK;
  return new ProbeError(kind);
}

async function discardBody(response) {
  try {
    await response.body?.cancel();
  } catch {
    // The body is irrelevant here and its errors may carry the URL.
  }
}

export async function probeOnce(component, url, { fetchImpl = fetch, timeoutMs = PROBE.TIMEOUT_MS } = {}) {
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { 'user-agent': PROBE.USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw classifyTransportError(error);
  }

  if (response.status !== PROBE.HEALTHY_HTTP_STATUS) {
    await discardBody(response);
    throw new ProbeError(PROBE_ERROR.HTTP_STATUS);
  }

  if (component.kind !== COMPONENT_KIND.API_HEALTH) {
    await discardBody(response);
    return {};
  }

  let text;
  try {
    text = await response.text();
  } catch (error) {
    throw classifyTransportError(error);
  }

  try {
    return { health: parseHealth(JSON.parse(text)) };
  } catch {
    throw new ProbeError(PROBE_ERROR.INVALID_BODY);
  }
}

export async function probeWithRetry(
  component,
  url,
  {
    fetchImpl,
    sleep = defaultSleep,
    maxAttempts = PROBE.MAX_ATTEMPTS,
    retryDelayMs = PROBE.RETRY_DELAY_MS,
    timeoutMs,
  } = {},
) {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const result = await probeOnce(component, url, { fetchImpl, timeoutMs });
      return { ok: true, attempts: attempt, ...result };
    } catch (error) {
      lastError = error instanceof ProbeError ? error.kind : PROBE_ERROR.NETWORK;
    }
    if (attempt < maxAttempts) await sleep(retryDelayMs);
  }
  return { ok: false, attempts: maxAttempts, error: lastError };
}

export function requireProbeUrls(components, env) {
  const urls = new Map();
  const missing = [];
  for (const component of components) {
    if (!component.env) continue;
    const value = env[component.env];
    if (typeof value !== 'string' || value.trim() === '') {
      missing.push(component.env);
    } else {
      urls.set(component.id, value);
    }
  }
  if (missing.length > 0) throw new MissingEnvError(missing);
  return urls;
}

export async function probeAll(components, env, { fetchImpl, sleep, log = console.error, ...options } = {}) {
  const urls = requireProbeUrls(components, env);
  const probed = components.filter((component) => urls.has(component.id));
  const results = await Promise.all(
    probed.map((component) =>
      probeWithRetry(component, urls.get(component.id), { fetchImpl, sleep, ...options }),
    ),
  );

  const byId = {};
  probed.forEach((component, index) => {
    const result = results[index];
    byId[component.id] = result;
    if (!result.ok) {
      log(`probe failed: component=${component.id} error=${result.error} attempts=${result.attempts}`);
    }
  });
  return byId;
}
