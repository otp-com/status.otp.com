import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMPONENTS } from '../config/components.js';
import { SITE } from '../config/site.js';
import { fixtureProbeDocument } from '../fixtures/probe.js';
import { makeIncident } from '../fixtures/incidents.js';
import { IMPACT, INCIDENT_STATE, OUTPUT_FILE } from '../src/constants.js';
import { buildSite } from '../src/build.js';
import { emptyHistory } from '../src/history.js';
import { escapeHtml, renderInlineText } from '../src/render/escape.js';
import { incidentPagePath } from '../src/render/incident-parts.js';

const NOW = new Date('2026-12-10T10:30:00.000Z');
const REL = 'noopener noreferrer nofollow';
const ANCHOR = /<a [^>]*>/g;
const SAFE_ANCHOR = /^<a href="[^"<>]*" rel="noopener noreferrer nofollow">$/;

function link(url, text = url) {
  return `<a href="${url}" rel="${REL}">${text}</a>`;
}

test('text without a URL is identical to escapeHtml', () => {
  const text = `Plain <b> & "text" 'here' with a.example and http://a.example\nnext line`;
  assert.equal(renderInlineText(text), escapeHtml(text));
});

test('a URL in the middle, two URLs, a URL at the start and at the end', () => {
  assert.equal(renderInlineText('See https://a.example/x now'), `See ${link('https://a.example/x')} now`);
  assert.equal(
    renderInlineText('https://a.example and https://b.example/y'),
    `${link('https://a.example')} and ${link('https://b.example/y')}`,
  );
  assert.equal(renderInlineText('https://a.example/start text'), `${link('https://a.example/start')} text`);
  assert.equal(renderInlineText('text https://a.example/end'), `text ${link('https://a.example/end')}`);
});

test('trailing punctuation stays outside the link', () => {
  assert.equal(renderInlineText('see https://a.example/x.'), `see ${link('https://a.example/x')}.`);
  assert.equal(renderInlineText('(see https://a.example/x)'), `(see ${link('https://a.example/x')})`);
  assert.equal(renderInlineText('https://a.example/x_(y)'), link('https://a.example/x_(y)'));
  assert.equal(renderInlineText('https://a.example/x?!,;:.'), `${link('https://a.example/x')}?!,;:.`);
});

test('ampersands and equals signs in the query are escaped in href and text', () => {
  assert.equal(
    renderInlineText('https://a.example/p?x=1&y=2'),
    link('https://a.example/p?x=1&amp;y=2'),
  );
});

test('inputs that are not valid https links stay plain escaped text', () => {
  for (const input of [
    'http://a.example',
    'javascript:alert(1)',
    'data:text/html,x',
    '//a.example',
    'a.example',
    'HTTPS://a.example',
    'https://',
    'https://localhost',
    'https://user@evil.example/',
    'https://trusted.example@evil.example/',
  ]) {
    assert.equal(renderInlineText(input), escapeHtml(input), input);
  }
});

test('injection attempts never yield raw markup or extra attributes', () => {
  const attempts = [
    'https://a.example/"onmouseover="alert(1)',
    'https://a.example/<script>alert(1)</script>',
    "https://a.example/'x",
    'https://a.example/x<b>bold</b>',
    'https://a.example/`x\\y',
  ];
  for (const input of attempts) {
    const output = renderInlineText(input);
    assert.ok(!/<(?!a |\/a>)/.test(output), `raw tag in ${output}`);
    for (const anchor of output.match(ANCHOR) ?? []) assert.match(anchor, SAFE_ANCHOR, output);
  }
  assert.equal(
    renderInlineText('https://a.example/"onmouseover="alert(1)'),
    `${link('https://a.example/')}&quot;onmouseover=&quot;alert(1)`,
  );
  assert.equal(
    renderInlineText('https://a.example/<script>alert(1)</script>'),
    `${link('https://a.example/')}&lt;script&gt;alert(1)&lt;/script&gt;`,
  );
  assert.equal(renderInlineText("https://a.example/'x"), `${link('https://a.example/')}&#39;x`);
  assert.equal(renderInlineText('https://a.example/x<b>'), `${link('https://a.example/x')}&lt;b&gt;`);
});

const MAX_LINEAR_MS = 1000;
const FLOOD_LENGTH = 200000;

for (const [name, filler] of [
  ['closing parentheses', ')'],
  ['sentence punctuation', '.'],
]) {
  test(`trimming ${name} is linear`, (t) => {
    const input = `https://a.example/${filler.repeat(FLOOD_LENGTH)}`;
    const started = performance.now();
    const output = renderInlineText(input);
    const elapsed = performance.now() - started;
    t.diagnostic(`${name}: ${elapsed.toFixed(1)} ms`);
    assert.ok(elapsed < MAX_LINEAR_MS, `${elapsed} ms`);
    assert.equal(output.split('<a ').length - 1, 1);
    assert.ok(output.startsWith(`<a href="https://a.example/" rel="${REL}">`));
  });
}

test('a match cut short by a non ASCII character is not linked', () => {
  for (const input of ['https://www.bücher.de/', 'https://a.exаmple', 'https://a.example/x\\y']) {
    assert.equal(renderInlineText(input), escapeHtml(input), input);
  }
});

test('a URL glued to a preceding letter or digit is not linked', () => {
  for (const input of ['xhttps://a.example', 'javascripthttps://a.example/', '9https://a.example']) {
    assert.equal(renderInlineText(input), escapeHtml(input), input);
  }
});

test('legitimate boundaries still link and keep the surroundings as escaped text', () => {
  assert.equal(renderInlineText('(https://a.example/x)'), `(${link('https://a.example/x')})`);
  assert.equal(renderInlineText(':https://a.example'), `:${link('https://a.example')}`);
  assert.equal(renderInlineText('see https://a.example/x.'), `see ${link('https://a.example/x')}.`);
  assert.equal(renderInlineText('"https://a.example/x"'), `&quot;${link('https://a.example/x')}&quot;`);
  assert.equal(renderInlineText('https://a.example/x\nnext'), `${link('https://a.example/x')}\nnext`);
  assert.equal(renderInlineText('https://a.example/x<b>'), `${link('https://a.example/x')}&lt;b&gt;`);
});

test('repeated calls on the same input give identical output', () => {
  const input = 'see https://a.example/x and https://b.example/y.';
  const first = renderInlineText(input);
  assert.equal(renderInlineText(input), first);
  assert.ok(first.includes('<a '));
});

test('a build links update text in pages and feeds without new attributes', () => {
  const url = 'https://status.provider.example/page?x=1&y=2';
  const incident = makeIncident(
    {
      slug: 'linked',
      title: 'Linked',
      impact: IMPACT.DEGRADED,
      components: ['api'],
      updates: [
        {
          at: new Date('2026-12-10T10:00:00.000Z'),
          state: INCIDENT_STATE.RESOLVED,
          paragraphs: [`Details: ${url}.`],
        },
      ],
    },
    COMPONENTS.map((component) => component.id),
  );
  const { files } = buildSite({
    components: COMPONENTS,
    site: SITE,
    probeDocument: fixtureProbeDocument(NOW, COMPONENTS),
    history: emptyHistory(),
    incidents: [incident],
    now: NOW,
  });
  const escapedUrl = 'https://status.provider.example/page?x=1&amp;y=2';
  const html = link(escapedUrl);
  for (const name of [OUTPUT_FILE.INDEX, incidentPagePath(incident.id)]) {
    const page = files.get(name);
    assert.equal(page.split(html).length - 1, 1, name);
    assert.ok(page.includes(`${html}.</p>`), name);
    const tags = page.replace(/<style>[^]*?<\/style>/, '').replace(/<script>[^]*?<\/script>/, '');
    assert.ok(!/<[^>]*\sstyle=/.test(tags), `${name} style attribute`);
    assert.ok(!/<[^>]*\son[a-z]+=/.test(tags), `${name} inline handler`);
    assert.equal(page.split('<script').length - 1, 1, `${name} script count`);
    const external = [...page.matchAll(/\shref="(https?:[^"]*)"/g)].map((match) => match[1]);
    assert.deepEqual(
      external.filter((value) => !value.startsWith(SITE.url)),
      [escapedUrl],
      name,
    );
  }
  const doubleEscaped = escapeHtml(escapedUrl);
  for (const name of [OUTPUT_FILE.FEED_ATOM, OUTPUT_FILE.FEED_RSS]) {
    const feed = files.get(name);
    assert.ok(feed.includes(`&lt;a href=&quot;${doubleEscaped}&quot; rel=&quot;${REL}&quot;&gt;`), name);
    assert.ok(!feed.includes('<a '), name);
  }
});
