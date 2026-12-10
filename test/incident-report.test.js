import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_INCIDENTS_DIR } from '../src/constants.js';
import { formatIncidentErrors, toLogLine } from '../src/incident-report.js';
import { IncidentError } from '../src/incidents.js';

const FILE = '2026-12-01-api-delay.md';
const HOSTILE_FILE = 'x\n::stop-commands::t';
const HOSTILE_REASON = 'bad\r\n::add-mask::s';
const ANY_LINE_BREAK = /\r?\n|\r/;
const LINE_SEPARATOR = String.fromCodePoint(0x2028);
const PARAGRAPH_SEPARATOR = String.fromCodePoint(0x2029);

test('toLogLine escapes LF, CR and CRLF', () => {
  assert.equal(toLogLine('a\nb'), 'a%0Ab');
  assert.equal(toLogLine('a\rb'), 'a%0Db');
  assert.equal(toLogLine('a\r\nb'), 'a%0D%0Ab');
});

test('toLogLine escapes a percent sign first so the output is unambiguous', () => {
  assert.equal(toLogLine('100%0A\n'), '100%250A%0A');
});

test('toLogLine escapes tab, NUL, ESC, DEL and the Unicode line separators', () => {
  assert.equal(toLogLine('a\tb'), 'a%09b');
  assert.equal(toLogLine('\u0000\u001b\u007f'), '%00%1B%7F');
  assert.equal(toLogLine('\u0085'), '%u0085');
  assert.equal(toLogLine(`a${LINE_SEPARATOR}b${PARAGRAPH_SEPARATOR}c`), 'a%u2028b%u2029c');
});

test('toLogLine leaves plain text unchanged', () => {
  const text = '2026-12-01-api-delay.md: title is empty (café)';
  assert.equal(toLogLine(text), text);
});

test('plain form never yields a line break or a line starting with a workflow command prefix', () => {
  const lines = formatIncidentErrors([new IncidentError(HOSTILE_FILE, HOSTILE_REASON)], { annotations: false });
  assert.equal(lines.length, 1);
  for (const line of lines) {
    assert.ok(!ANY_LINE_BREAK.test(line), line);
    assert.ok(!line.trimStart().startsWith('::'), line);
  }
});

test('annotation form yields exactly one line and it is the error command', () => {
  const lines = formatIncidentErrors([new IncidentError(HOSTILE_FILE, HOSTILE_REASON)], { annotations: true });
  assert.equal(lines.length, 1);
  assert.ok(!ANY_LINE_BREAK.test(lines[0]), lines[0]);
  assert.ok(lines[0].startsWith('::error '), lines[0]);
  assert.ok(lines[0].includes('x%0A%3A%3Astop-commands%3A%3At'), lines[0]);
});

test('annotation form escapes other control characters in file and message without double escaping', () => {
  const [line] = formatIncidentErrors([new IncidentError(`a\tb${LINE_SEPARATOR}.md`, 'r\u0085s%')], { annotations: true });
  assert.ok(line.includes('file=incidents/a%09b%u2028.md,'), line);
  assert.ok(line.endsWith('::r%u0085s%25'), line);
});

test('plain form is file name and reason', () => {
  const lines = formatIncidentErrors([new IncidentError(FILE, 'title is empty')], { annotations: false });
  assert.deepEqual(lines, [`${FILE}: title is empty`]);
});

test('annotation form is a workflow error command with file and title', () => {
  const lines = formatIncidentErrors([new IncidentError(FILE, 'title is empty')], { annotations: true });
  assert.deepEqual(lines, [`::error file=${DEFAULT_INCIDENTS_DIR}/${FILE},title=Invalid incident file::title is empty`]);
});

test('annotation form returns one line per error', () => {
  const errors = [new IncidentError('a.md', 'one'), new IncidentError('b.md', 'two')];
  assert.equal(formatIncidentErrors(errors, { annotations: true }).length, 2);
  assert.deepEqual(formatIncidentErrors([], { annotations: true }), []);
});

test('the message escapes percent, carriage return and line feed but keeps colons and commas', () => {
  const [line] = formatIncidentErrors([new IncidentError(FILE, '100% bad\r\nline: a, b')], { annotations: true });
  assert.ok(line.endsWith('::100%25 bad%0D%0Aline: a, b'), line);
});

test('the file property also escapes colons and commas', () => {
  const [line] = formatIncidentErrors([new IncidentError('a:b,c%d.md', 'reason')], { annotations: true });
  assert.ok(line.includes(`file=${DEFAULT_INCIDENTS_DIR}/a%3Ab%2Cc%25d.md,title=`), line);
});
