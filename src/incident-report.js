import { DEFAULT_INCIDENTS_DIR, INVALID_INCIDENT_TITLE, WORKFLOW_COMMAND_PREFIX } from './constants.js';

const PERCENT = '%';
const PERCENT_ESCAPE = '%25';
// C0 controls, DEL, NEL, LINE SEPARATOR and PARAGRAPH SEPARATOR: anything a log consumer may treat as a line break or control.
const LINE_UNSAFE_CHARACTERS = /[\u0000-\u001F\u007F\u0085\u{2028}\u{2029}]/gu;
const BYTE_ESCAPE_LIMIT = 0x7f;
const BYTE_ESCAPE_PREFIX = '%';
const BYTE_ESCAPE_DIGITS = 2;
const UNICODE_ESCAPE_PREFIX = '%u';
const UNICODE_ESCAPE_DIGITS = 4;
const HEX_RADIX = 16;
const PROPERTY_ESCAPES = Object.freeze([
  [':', '%3A'],
  [',', '%2C'],
]);

function hex(codePoint, digits) {
  return codePoint.toString(HEX_RADIX).toUpperCase().padStart(digits, '0');
}

// Runners split output on CR and LF and read lines starting with "::" as workflow commands, so no raw control character may reach a log.
export function toLogLine(text) {
  return text.replaceAll(PERCENT, PERCENT_ESCAPE).replace(LINE_UNSAFE_CHARACTERS, (character) => {
    const codePoint = character.codePointAt(0);
    return codePoint <= BYTE_ESCAPE_LIMIT
      ? `${BYTE_ESCAPE_PREFIX}${hex(codePoint, BYTE_ESCAPE_DIGITS)}`
      : `${UNICODE_ESCAPE_PREFIX}${hex(codePoint, UNICODE_ESCAPE_DIGITS)}`;
  });
}

function escapeProperty(value) {
  return PROPERTY_ESCAPES.reduce(
    (text, [character, replacement]) => text.replaceAll(character, replacement),
    toLogLine(value),
  );
}

export function formatIncidentErrors(errors, { annotations }) {
  return errors.map((error) => {
    if (!annotations) return toLogLine(`${error.fileName}: ${error.reason}`);
    const file = escapeProperty(`${DEFAULT_INCIDENTS_DIR}/${error.fileName}`);
    const title = escapeProperty(INVALID_INCIDENT_TITLE);
    return `${WORKFLOW_COMMAND_PREFIX} file=${file},title=${title}::${toLogLine(error.reason)}`;
  });
}
