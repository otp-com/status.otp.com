import { FEED_EMPTY_UPDATED, FEED_MAX_ENTRIES, INCIDENT_STATE_LABEL, OUTPUT_FILE } from '../constants.js';
import { escapeHtml, escapeXml, renderInlineText } from './escape.js';
import { formatUtc } from './format.js';
import { incidentPagePath } from './incident-parts.js';
import { TEXT } from './text.js';

const XML_DECLARATION = '<?xml version="1.0" encoding="utf-8"?>';
const ATOM_NAMESPACE = 'http://www.w3.org/2005/Atom';
const RSS_VERSION = '2.0';

function newestFirst(incidents) {
  return [...incidents]
    .sort((a, b) => {
      if (a.updatedAt !== b.updatedAt) return a.updatedAt < b.updatedAt ? 1 : -1;
      return a.id < b.id ? 1 : -1;
    })
    .slice(0, FEED_MAX_ENTRIES);
}

function feedTimestamp(entries) {
  return entries.length === 0 ? new Date(FEED_EMPTY_UPDATED) : new Date(entries[0].updatedAt);
}

function contentHtml(incident) {
  return [...incident.updates]
    .reverse()
    .map((update) => {
      const heading = `<p><strong>${escapeHtml(INCIDENT_STATE_LABEL[update.state])}</strong> ${escapeHtml(formatUtc(new Date(update.at)))}</p>`;
      const paragraphs = update.paragraphs
        .map((paragraph) => `<p>${renderInlineText(paragraph).replaceAll('\n', '<br>')}</p>`)
        .join('');
      return `${heading}${paragraphs}`;
    })
    .join('');
}

function incidentUrl(site, incident) {
  return `${site.url}/${incidentPagePath(incident.id)}`;
}

export function renderAtom({ site, incidents }) {
  const entries = newestFirst(incidents);
  const feedUrl = `${site.url}/${OUTPUT_FILE.FEED_ATOM}`;
  const body = entries
    .map((incident) => {
      const url = escapeXml(incidentUrl(site, incident));
      return `<entry>
<id>${url}</id>
<title>${escapeXml(incident.title)}</title>
<link href="${url}"/>
<published>${incident.startedAt}</published>
<updated>${incident.updatedAt}</updated>
<content type="html">${escapeXml(contentHtml(incident))}</content>
</entry>`;
    })
    .join('\n');
  return `${XML_DECLARATION}
<feed xmlns="${ATOM_NAMESPACE}">
<id>${escapeXml(`${site.url}/`)}</id>
<title>${escapeXml(`${site.name} ${TEXT.FEED_SUFFIX}`)}</title>
<updated>${feedTimestamp(entries).toISOString()}</updated>
<link rel="self" href="${escapeXml(feedUrl)}"/>
<link rel="alternate" href="${escapeXml(`${site.url}/`)}"/>
<author><name>${escapeXml(site.name)}</name></author>
${body}
</feed>
`;
}

export function renderRss({ site, incidents }) {
  const entries = newestFirst(incidents);
  const lastBuildDate =
    entries.length === 0 ? '' : `<lastBuildDate>${feedTimestamp(entries).toUTCString()}</lastBuildDate>\n`;
  const feedUrl = `${site.url}/${OUTPUT_FILE.FEED_RSS}`;
  const items = entries
    .map((incident) => {
      const url = escapeXml(incidentUrl(site, incident));
      return `<item>
<title>${escapeXml(incident.title)}</title>
<link>${url}</link>
<guid isPermaLink="true">${url}</guid>
<pubDate>${new Date(incident.updatedAt).toUTCString()}</pubDate>
<description>${escapeXml(contentHtml(incident))}</description>
</item>`;
    })
    .join('\n');
  return `${XML_DECLARATION}
<rss version="${RSS_VERSION}" xmlns:atom="${ATOM_NAMESPACE}">
<channel>
<title>${escapeXml(`${site.name} ${TEXT.FEED_SUFFIX}`)}</title>
<link>${escapeXml(`${site.url}/`)}</link>
<description>${escapeXml(`${site.name} ${TEXT.FEED_SUFFIX}`)}</description>
${lastBuildDate}<atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml"/>
${items}
</channel>
</rss>
`;
}
