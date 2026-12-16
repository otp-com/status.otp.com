import { createHash } from 'node:crypto';
import { OUTPUT_FILE } from '../constants.js';
import { CLIENT_SCRIPT, GENERATED_ATTRIBUTE, LOCAL_TIME_ATTRIBUTE } from './client-script.js';
import { escapeHtml } from './escape.js';
import { formatUtc } from './format.js';
import { STYLES } from './styles.js';
import { TEXT } from './text.js';

const HASH_ALGORITHM = 'sha256';

function cspHash(content) {
  return `'${HASH_ALGORITHM}-${createHash(HASH_ALGORITHM).update(content).digest('base64')}'`;
}

function contentSecurityPolicy() {
  return [
    "default-src 'none'",
    `style-src ${cspHash(STYLES)}`,
    `script-src ${cspHash(CLIENT_SCRIPT)}`,
    "img-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}

export function renderTime(date, { local = true } = {}) {
  const attribute = local ? ` ${LOCAL_TIME_ATTRIBUTE}` : '';
  return `<time datetime="${date.toISOString()}"${attribute}>${escapeHtml(formatUtc(date))}</time>`;
}

export function renderPage({ site, title, description, canonicalUrl, root, body, now }) {
  const rootHref = (file) => escapeHtml(`${root}${file}`);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${escapeHtml(contentSecurityPolicy())}">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${escapeHtml(canonicalUrl)}">
<link rel="icon" href="${rootHref(OUTPUT_FILE.FAVICON_ICO)}" sizes="32x32">
<link rel="icon" type="image/svg+xml" href="${rootHref(OUTPUT_FILE.FAVICON_SVG)}">
<link rel="alternate" type="application/atom+xml" title="${escapeHtml(`${site.name} ${TEXT.FEED_SUFFIX}`)}" href="${rootHref(OUTPUT_FILE.FEED_ATOM)}">
<link rel="alternate" type="application/rss+xml" title="${escapeHtml(`${site.name} ${TEXT.FEED_SUFFIX}`)}" href="${rootHref(OUTPUT_FILE.FEED_RSS)}">
<style>${STYLES}</style>
</head>
<body>
<div class="wrap">
<header class="site-header">
<h1 class="wordmark"><a href="${escapeHtml(`${root}${OUTPUT_FILE.INDEX}`)}">${escapeHtml(site.heading)}</a></h1>
</header>
<div class="stale" role="status" hidden ${GENERATED_ATTRIBUTE}="${now.toISOString()}">${escapeHtml(TEXT.STALE_BANNER)}</div>
<main>
${body}
</main>
</div>
<script>${CLIENT_SCRIPT}</script>
</body>
</html>
`;
}
