import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMPONENTS } from '../config/components.js';
import { SITE } from '../config/site.js';
import { fixtureProbeDocument } from '../fixtures/probe.js';
import { makeIncident } from '../fixtures/incidents.js';
import { IMPACT, INCIDENT_STATE, OUTPUT_FILE } from '../src/constants.js';
import { buildSite } from '../src/build.js';
import { emptyHistory } from '../src/history.js';
import { escapeHtml, escapeXml } from '../src/render/escape.js';
import { incidentPagePath } from '../src/render/incident-parts.js';

const NOW = new Date('2026-12-10T10:30:00.000Z');
const NONCHARACTER_FFFE = 0xfffe;
const NONCHARACTER_FFFF = 0xffff;
const HOSTILE = '<script>alert(1)</script>';
const ESCAPED = '&lt;script&gt;alert(1)&lt;/script&gt;';
const DOUBLE_ESCAPED = '&amp;lt;script&amp;gt;alert(1)&amp;lt;/script&amp;gt;';
const TITLE = `${HOSTILE} & "quoted" 'single'`;
const MARKDOWN = '**bold** and [link](page) and `code`';
const componentIds = COMPONENTS.map((component) => component.id);

function hostileSite() {
  const incident = makeIncident(
    {
      slug: 'hostile',
      title: TITLE,
      impact: IMPACT.DEGRADED,
      components: ['api'],
      updates: [
        {
          at: new Date('2026-12-10T10:00:00.000Z'),
          state: INCIDENT_STATE.INVESTIGATING,
          paragraphs: [`First ${HOSTILE} & "q" ${MARKDOWN}`, 'Second paragraph\nwith a line break'],
        },
      ],
    },
    componentIds,
  );
  const result = buildSite({
    components: COMPONENTS,
    site: SITE,
    probeDocument: fixtureProbeDocument(NOW, COMPONENTS),
    history: emptyHistory(),
    incidents: [incident],
    now: NOW,
  });
  return { incident, files: result.files };
}

test('escapeHtml escapes all five characters', () => {
  assert.equal(escapeHtml(`& < > " '`), '&amp; &lt; &gt; &quot; &#39;');
});

test('escapeHtml escapes already escaped input again', () => {
  assert.equal(escapeHtml('&lt;b&gt;'), '&amp;lt;b&amp;gt;');
});

test('escapeXml strips XML illegal control characters and keeps tab and newline', () => {
  const noncharacters = String.fromCharCode(NONCHARACTER_FFFE, NONCHARACTER_FFFF);
  assert.equal(escapeXml(`a\fb\x1bc\0d${noncharacters}e\tf\ng`), 'abcde\tf\ng');
  assert.equal(escapeXml('<\f>'), '&lt;&gt;');
});

test('hostile text never appears raw in any generated file', () => {
  const { incident, files } = hostileSite();
  const page = files.get(incidentPagePath(incident.id));
  for (const name of [OUTPUT_FILE.INDEX, incidentPagePath(incident.id), OUTPUT_FILE.FEED_ATOM, OUTPUT_FILE.FEED_RSS]) {
    assert.ok(!files.get(name).includes(HOSTILE), name);
  }
  assert.ok(files.get(OUTPUT_FILE.INDEX).includes(ESCAPED));
  assert.ok(page.includes(ESCAPED));
  for (const name of [OUTPUT_FILE.FEED_ATOM, OUTPUT_FILE.FEED_RSS]) {
    assert.ok(files.get(name).includes(ESCAPED), `${name} title`);
    assert.ok(files.get(name).includes(DOUBLE_ESCAPED), `${name} content`);
  }
});

test('markdown stays literal and paragraphs become separate elements', () => {
  const { incident, files } = hostileSite();
  const page = files.get(incidentPagePath(incident.id));
  assert.ok(page.includes('**bold** and [link](page) and `code`'));
  assert.ok(!page.includes('<strong>bold'));
  assert.match(page, /<p>First [^]*?<\/p>\n<p>Second paragraph\nwith a line break<\/p>/);
});

test('status.json round trips the title exactly', () => {
  const { files } = hostileSite();
  const document = JSON.parse(files.get(OUTPUT_FILE.STATUS_JSON));
  assert.equal(document.openIncidents[0].title, TITLE);
});
