import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMPONENTS } from '../config/components.js';
import { SITE } from '../config/site.js';
import { makeIncident } from '../fixtures/incidents.js';
import {
  FEED_EMPTY_UPDATED,
  FEED_MAX_ENTRIES,
  IMPACT,
  INCIDENT_STATE,
  MS_PER_DAY,
  OUTPUT_FILE,
  XML_ILLEGAL_CHARACTERS,
} from '../src/constants.js';
import { renderAtom, renderRss } from '../src/render/feeds.js';
import { incidentPagePath } from '../src/render/incident-parts.js';

const NOW = new Date('2026-12-10T10:30:00.000Z');
const LATER = new Date('2026-12-11T08:00:00.000Z');
const componentIds = COMPONENTS.map((component) => component.id);

function incident(index, { title = `Incident ${index}`, text = 'Plain text.' } = {}) {
  const start = new Date(NOW.getTime() - (index + 1) * MS_PER_DAY);
  return makeIncident(
    {
      slug: `inc-${index}`,
      title,
      impact: IMPACT.DEGRADED,
      components: ['api'],
      updates: [
        { at: start, state: INCIDENT_STATE.INVESTIGATING, paragraphs: [text] },
        { at: new Date(start.getTime() + 1000), state: INCIDENT_STATE.RESOLVED, paragraphs: ['Fixed.'] },
      ],
    },
    componentIds,
  );
}

const atom = (incidents) => renderAtom({ site: SITE, incidents });
const rss = (incidents) => renderRss({ site: SITE, incidents });
const ESC = '\x1b';
const count = (text, needle) => text.split(needle).length - 1;

test('atom feed has declaration, root, feed level links and one entry per incident', () => {
  const incidents = [incident(0), incident(1), incident(2)];
  const feed = atom(incidents);
  assert.ok(feed.startsWith('<?xml version="1.0" encoding="utf-8"?>'));
  assert.ok(feed.includes('<feed xmlns="http://www.w3.org/2005/Atom">'));
  assert.ok(feed.includes(`<id>${SITE.url}/</id>`));
  assert.ok(feed.includes(`<link rel="self" href="${SITE.url}/${OUTPUT_FILE.FEED_ATOM}"/>`));
  assert.ok(feed.includes(`<link rel="alternate" href="${SITE.url}/"/>`));
  assert.ok(feed.includes(`<author><name>${SITE.name}</name></author>`));
  assert.equal(count(feed, '<entry>'), incidents.length);
  assert.ok(feed.includes(`<id>${SITE.url}/${incidentPagePath(incidents[0].id)}</id>`));
  assert.ok(feed.trimEnd().endsWith('</feed>'));
});

test('rss feed has declaration, channel metadata and one item per incident', () => {
  const incidents = [incident(0), incident(1)];
  const feed = rss(incidents);
  assert.ok(feed.startsWith('<?xml version="1.0" encoding="utf-8"?>'));
  assert.ok(feed.includes('<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">'));
  assert.ok(feed.includes(`<atom:link href="${SITE.url}/${OUTPUT_FILE.FEED_RSS}" rel="self"`));
  assert.equal(count(feed, '<item>'), incidents.length);
  assert.match(feed, /<guid isPermaLink="true">[^<]+<\/guid>/);
  assert.ok(feed.includes(`<lastBuildDate>${new Date(incidents[0].updatedAt).toUTCString()}</lastBuildDate>`));
});

test('entries are ordered by updatedAt, newest first', () => {
  const incidents = [incident(3), incident(0), incident(2), incident(1)];
  for (const feed of [atom(incidents), rss(incidents)]) {
    const positions = [0, 1, 2, 3].map((index) => feed.indexOf(`Incident ${index}<`));
    assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
    assert.ok(positions.every((position) => position > 0));
  }
});

test('feeds are capped at FEED_MAX_ENTRIES and drop the oldest', () => {
  const incidents = Array.from({ length: FEED_MAX_ENTRIES + 5 }, (_, index) => incident(index));
  const atomFeed = atom(incidents);
  const rssFeed = rss(incidents);
  assert.equal(count(atomFeed, '<entry>'), FEED_MAX_ENTRIES);
  assert.equal(count(rssFeed, '<item>'), FEED_MAX_ENTRIES);
  assert.ok(!atomFeed.includes(`Incident ${FEED_MAX_ENTRIES + 4}<`));
});

test('titles are XML escaped and content is escaped twice', () => {
  const hostile = incident(0, { title: 'A & B <x> "q"', text: '<b>bold</b>' });
  for (const feed of [atom([hostile]), rss([hostile])]) {
    assert.ok(feed.includes('<title>A &amp; B &lt;x&gt; &quot;q&quot;</title>'));
    assert.ok(feed.includes('&amp;lt;b&amp;gt;bold&amp;lt;/b&amp;gt;'));
    assert.ok(!feed.includes('<b>'));
  }
});

test('content lists every update newest first', () => {
  const feed = atom([incident(0)]);
  assert.ok(feed.indexOf('Resolved') < feed.indexOf('Investigating'));
});

test('feeds are byte identical across builds while incidents are unchanged', () => {
  const incidents = [incident(0), incident(1)];
  assert.equal(atom(incidents), atom([...incidents]));
  assert.equal(rss(incidents), rss([...incidents]));
});

test('feeds without incidents are valid and byte stable', () => {
  const atomFeed = atom([]);
  const rssFeed = rss([]);
  assert.equal(count(atomFeed, '<entry>'), 0);
  assert.equal(count(rssFeed, '<item>'), 0);
  assert.ok(atomFeed.includes(`<updated>${FEED_EMPTY_UPDATED}</updated>`));
  assert.ok(!rssFeed.includes('lastBuildDate'));
  assert.ok(atomFeed.trimEnd().endsWith('</feed>'));
  assert.ok(rssFeed.trimEnd().endsWith('</rss>'));
  assert.ok(atomFeed.startsWith('<?xml'));
  assert.ok(rssFeed.includes('</channel>'));
  assert.equal(renderAtom({ site: SITE, incidents: [], now: NOW }), renderAtom({ site: SITE, incidents: [], now: LATER }));
  assert.equal(renderRss({ site: SITE, incidents: [], now: NOW }), renderRss({ site: SITE, incidents: [], now: LATER }));
});

test('feeds contain no XML illegal control characters', () => {
  const dirty = incident(0, { title: `Title\f${ESC}x`, text: `Body\f${ESC}y` });
  for (const feed of [atom([dirty]), rss([dirty])]) {
    assert.equal(feed.replace(XML_ILLEGAL_CHARACTERS, ''), feed);
    assert.ok(feed.includes('Titlex'));
    assert.ok(feed.includes('Bodyy'));
  }
});
