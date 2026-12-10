import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  COMPONENT_LIST_CLOSE,
  COMPONENT_LIST_OPEN,
  DOTFILE_PREFIX,
  FRONT_MATTER_DELIMITER,
  FRONT_MATTER_KEY,
  FS_IS_DIRECTORY_CODE,
  FS_NOT_FOUND_CODE,
  IMPACT,
  INCIDENT_FILE_EXTENSION,
  INCIDENT_STATE,
  XML_ILLEGAL_CHARACTERS,
} from './constants.js';

const FILE_NAME_PATTERN = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;
const BAD_FILE_NAME_REASON = 'file name must look like YYYY-MM-DD-short-slug with lowercase letters, digits and hyphens';
const NESTED_DIRECTORY_REASON = 'incident files must sit directly in the incidents directory';
const UNREADABLE_FILE_REASON = 'is not a readable file';
const UNREADABLE_FILE_CODES = Object.freeze([FS_IS_DIRECTORY_CODE, FS_NOT_FOUND_CODE]);
const LINE_BREAK = /\r?\n/;
const BOM_CODE_POINT = 0xfeff;
const BOM_LENGTH = 1;
const ZONE_MARKER_LENGTH = 1;
const PAD_DIGIT = '0';
const MONTH_OFFSET = 1;
// A heading candidate is hashes followed by whitespace or by the start of a timestamp (four digits and a hyphen).
const HEADING_PATTERN = /^\s*#{1,6}(?:\s|\d{4}-)/;
const HEADING_PARTS = /^\s*#{1,6}\s*(.*)$/;
const TIMESTAMP_PATTERN = /^(\d{4})-(\d{2})-(\d{2})[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(.*)$/;
const AFTER_TIMESTAMP_PATTERN = /^(?:\s*[-|:]\s*|\s+)(.+)$/;
const LIST_ITEM_PATTERN = /^\s*-\s+(.*)$/;
const KEY_VALUE_PATTERN = /^([^:]+):(.*)$/;
const QUOTED_PATTERN = /^(["'])(.*)\1$/;
const SEPARATOR_RUN = /[\s-]+/g;
const MS_DIGITS = 3;
const REQUIRED_KEYS = Object.values(FRONT_MATTER_KEY);
const IMPACT_VALUES = Object.values(IMPACT);
const STATE_VALUES = Object.values(INCIDENT_STATE);

export class IncidentError extends Error {
  constructor(fileName, reason) {
    super(`${fileName}: ${reason}`);
    this.name = 'IncidentError';
    this.fileName = fileName;
    this.reason = reason;
  }
}

export class IncidentsError extends Error {
  constructor(errors) {
    super(errors.map((error) => error.message).join('\n'));
    this.name = 'IncidentsError';
    this.errors = errors;
  }
}

function unquote(value) {
  const match = QUOTED_PATTERN.exec(value);
  return match ? match[2] : value;
}

function parseComponentList(value) {
  const bracketed = value.startsWith(COMPONENT_LIST_OPEN) && value.endsWith(COMPONENT_LIST_CLOSE);
  const inner = bracketed ? value.slice(COMPONENT_LIST_OPEN.length, -COMPONENT_LIST_CLOSE.length) : value;
  return inner
    .split(',')
    .map((item) => unquote(item.trim()).trim().toLowerCase())
    .filter((item) => item !== '');
}

function parseTimestamp(parts) {
  const [, year, month, day, hour, minute, second = PAD_DIGIT, fraction = '', rest] = parts;
  const millis = fraction.padEnd(MS_DIGITS, PAD_DIGIT).slice(0, MS_DIGITS);
  const numbers = [year, month, day, hour, minute, second].map(Number);
  const date = new Date(Date.UTC(numbers[0], numbers[1] - MONTH_OFFSET, ...numbers.slice(2), Number(millis)));
  const valid =
    date.getUTCFullYear() === numbers[0] &&
    date.getUTCMonth() === numbers[1] - MONTH_OFFSET &&
    date.getUTCDate() === numbers[2] &&
    date.getUTCHours() === numbers[3] &&
    date.getUTCMinutes() === numbers[4] &&
    date.getUTCSeconds() === numbers[5];
  return { date: valid ? date : null, rest };
}

function parseHeading(line, lineNumber, fail) {
  const text = HEADING_PARTS.exec(line)[1].trim();
  const parts = TIMESTAMP_PATTERN.exec(text);
  if (!parts) {
    fail(`line ${lineNumber}: update heading has an invalid timestamp, expected YYYY-MM-DDTHH:MM:SSZ`);
  }
  const { date, rest } = parseTimestamp(parts);
  if (!date) fail(`line ${lineNumber}: update heading timestamp is not a real date and time`);
  if (!/^[Zz]/.test(rest)) fail(`line ${lineNumber}: update heading timestamp must end with Z (UTC)`);
  const afterZone = AFTER_TIMESTAMP_PATTERN.exec(rest.slice(ZONE_MARKER_LENGTH));
  if (!afterZone) fail(`line ${lineNumber}: update heading needs a state after the timestamp`);
  const state = afterZone[1].trim().toLowerCase();
  if (!STATE_VALUES.includes(state)) {
    fail(`line ${lineNumber}: unknown update state, allowed states: ${STATE_VALUES.join(', ')}`);
  }
  return { at: date.toISOString(), state };
}

function parseFrontMatter(lines, fail) {
  let index = 0;
  while (index < lines.length && lines[index].trim() === '') index += 1;
  if (index >= lines.length || lines[index].trim() !== FRONT_MATTER_DELIMITER) {
    fail(`line ${Math.min(index + 1, lines.length)}: missing opening ${FRONT_MATTER_DELIMITER} of the front matter`);
  }
  index += 1;

  const fields = {};
  const listItems = [];
  let listOpen = false;
  let closed = false;
  for (; index < lines.length; index += 1) {
    const line = lines[index];
    const lineNumber = index + 1;
    if (line.trim() === FRONT_MATTER_DELIMITER) {
      closed = true;
      index += 1;
      break;
    }
    if (line.trim() === '') continue;

    const item = LIST_ITEM_PATTERN.exec(line);
    if (item && listOpen) {
      listItems.push(unquote(item[1].trim()).trim().toLowerCase());
      continue;
    }
    const pair = KEY_VALUE_PATTERN.exec(line);
    if (!pair) fail(`line ${lineNumber}: front matter line is not "key: value"`);
    const key = pair[1].trim().toLowerCase();
    if (!REQUIRED_KEYS.includes(key)) {
      fail(`line ${lineNumber}: unknown key "${key}", allowed keys: ${REQUIRED_KEYS.join(', ')}`);
    }
    if (key in fields) fail(`line ${lineNumber}: duplicate key "${key}"`);
    const value = pair[2].trim();
    fields[key] = value;
    listOpen = key === FRONT_MATTER_KEY.COMPONENTS && value === '';
  }
  if (!closed) fail(`missing closing ${FRONT_MATTER_DELIMITER} of the front matter`);
  return { fields, listItems, bodyStart: index };
}

function validateFields({ fields, listItems }, componentIds, fail) {
  for (const key of REQUIRED_KEYS) {
    if (!(key in fields)) fail(`missing required key "${key}"`);
  }
  const title = unquote(fields[FRONT_MATTER_KEY.TITLE]).trim();
  if (title === '') fail('title is empty');

  const impact = unquote(fields[FRONT_MATTER_KEY.IMPACT]).trim().toLowerCase().replace(SEPARATOR_RUN, '_');
  if (!IMPACT_VALUES.includes(impact)) {
    fail(`unknown impact, allowed values: ${IMPACT_VALUES.join(', ')}`);
  }

  const rawComponents = fields[FRONT_MATTER_KEY.COMPONENTS];
  const listed = rawComponents === '' ? listItems : parseComponentList(rawComponents);
  const components = [...new Set(listed)];
  if (components.length === 0) fail('components list is empty');
  for (const id of components) {
    if (!componentIds.includes(id)) {
      fail(`unknown component "${id}", known components: ${componentIds.join(', ')}`);
    }
  }
  return { title, impact, components };
}

function toParagraphs(lines) {
  const paragraphs = [];
  let current = [];
  for (const line of lines) {
    if (line.trim() === '') {
      if (current.length > 0) paragraphs.push(current.join('\n'));
      current = [];
    } else {
      current.push(line.trimEnd());
    }
  }
  if (current.length > 0) paragraphs.push(current.join('\n'));
  return paragraphs;
}

function parseUpdates(lines, bodyStart, fail) {
  const updates = [];
  const seen = new Set();
  let current = null;
  const finish = () => {
    if (!current) return;
    current.paragraphs = toParagraphs(current.lines);
    if (current.paragraphs.length === 0) fail(`line ${current.lineNumber}: update has no text`);
    updates.push({ at: current.at, state: current.state, paragraphs: current.paragraphs });
  };

  for (let index = bodyStart; index < lines.length; index += 1) {
    const line = lines[index];
    const lineNumber = index + 1;
    if (HEADING_PATTERN.test(line)) {
      finish();
      const { at, state } = parseHeading(line, lineNumber, fail);
      if (seen.has(at)) fail(`line ${lineNumber}: duplicate update timestamp`);
      seen.add(at);
      current = { at, state, lineNumber, lines: [] };
    } else if (current) {
      current.lines.push(line);
    } else if (line.trim() !== '') {
      fail(`line ${lineNumber}: unexpected text before the first update heading`);
    }
  }
  finish();
  if (updates.length === 0) fail('no updates found');
  return updates.sort((a, b) => (a.at < b.at ? -1 : 1));
}

export function parseIncident(text, fileName, { componentIds }) {
  const fail = (reason) => {
    throw new IncidentError(fileName, reason);
  };
  if (!FILE_NAME_PATTERN.test(fileName)) {
    fail(BAD_FILE_NAME_REASON);
  }
  const id = fileName.slice(0, -INCIDENT_FILE_EXTENSION.length);
  const withoutBom = text.codePointAt(0) === BOM_CODE_POINT ? text.slice(BOM_LENGTH) : text;
  const lines = withoutBom.replace(XML_ILLEGAL_CHARACTERS, '').split(LINE_BREAK);

  const frontMatter = parseFrontMatter(lines, fail);
  const { title, impact, components } = validateFields(frontMatter, componentIds, fail);
  const updates = parseUpdates(lines, frontMatter.bodyStart, fail);

  const latest = updates[updates.length - 1];
  const resolved = latest.state === INCIDENT_STATE.RESOLVED;
  return {
    id,
    title,
    impact,
    components,
    state: latest.state,
    resolved,
    startedAt: updates[0].at,
    updatedAt: latest.at,
    resolvedAt: resolved ? latest.at : null,
    updates,
  };
}

export async function readIncidents(dir, { componentIds }) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code === FS_NOT_FOUND_CODE) return { incidents: [], errors: [] };
    throw error;
  }

  const checked = entries
    .filter((entry) => !entry.name.startsWith(DOTFILE_PREFIX))
    .sort((a, b) => (a.name < b.name ? -1 : 1));

  const incidents = [];
  const errors = [];
  for (const entry of checked) {
    const { name } = entry;
    if (entry.isDirectory()) {
      errors.push(new IncidentError(name, NESTED_DIRECTORY_REASON));
      continue;
    }
    if (!FILE_NAME_PATTERN.test(name)) {
      errors.push(new IncidentError(name, BAD_FILE_NAME_REASON));
      continue;
    }
    let text;
    try {
      text = await readFile(path.join(dir, name), 'utf8');
    } catch (error) {
      if (!UNREADABLE_FILE_CODES.includes(error.code)) throw error;
      errors.push(new IncidentError(name, UNREADABLE_FILE_REASON));
      continue;
    }
    try {
      incidents.push(parseIncident(text, name, { componentIds }));
    } catch (error) {
      if (!(error instanceof IncidentError)) throw error;
      errors.push(error);
    }
  }

  incidents.sort((a, b) => {
    if (a.startedAt !== b.startedAt) return a.startedAt < b.startedAt ? 1 : -1;
    return a.id < b.id ? 1 : -1;
  });
  return { incidents, errors };
}

export async function loadIncidents(dir, options) {
  const { incidents, errors } = await readIncidents(dir, options);
  if (errors.length > 0) throw new IncidentsError(errors);
  return incidents;
}
