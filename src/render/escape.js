import {
  LINK_HOST_END,
  LINK_LEFT_BLOCKER,
  LINK_REL,
  LINK_RIGHT_TERMINATORS,
  LINK_RIGHT_WHITESPACE,
  LINK_TRAILING_PUNCTUATION,
  LINK_URL_PATTERN_FLAGS,
  LINK_URL_PATTERN_SOURCE,
  LINK_URL_SCHEME,
  XML_ILLEGAL_CHARACTERS,
} from '../constants.js';

const ENTITIES = Object.freeze({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
});

const ESCAPABLE = /[&<>"']/g;
const HTTPS_PROTOCOL = 'https:';
const HOST_DOT = '.';
const HOST_USERINFO = '@';
const OPEN_PAREN = '(';
const CLOSE_PAREN = ')';

export function escapeHtml(value) {
  return String(value).replace(ESCAPABLE, (character) => ENTITIES[character]);
}

export function escapeXml(value) {
  return escapeHtml(String(value).replace(XML_ILLEGAL_CHARACTERS, ''));
}

function trimTrailing(candidate) {
  let opens = 0;
  let closes = 0;
  for (const character of candidate) {
    if (character === OPEN_PAREN) opens += 1;
    else if (character === CLOSE_PAREN) closes += 1;
  }
  let end = candidate.length;
  while (end > 0) {
    const last = candidate[end - 1];
    if (LINK_TRAILING_PUNCTUATION.includes(last)) {
      end -= 1;
    } else if (last === CLOSE_PAREN && closes > opens) {
      closes -= 1;
      end -= 1;
    } else {
      break;
    }
  }
  return candidate.slice(0, end);
}

function hasLinkBoundaries(source, start, end) {
  if (start > 0 && LINK_LEFT_BLOCKER.test(source[start - 1])) return false;
  if (end >= source.length) return true;
  const next = source[end];
  return LINK_RIGHT_WHITESPACE.test(next) || LINK_RIGHT_TERMINATORS.includes(next);
}

function isLinkable(url) {
  const rest = url.slice(LINK_URL_SCHEME.length);
  const host = rest.split(LINK_HOST_END)[0];
  if (!host.includes(HOST_DOT) || host.includes(HOST_USERINFO)) return false;
  try {
    return new URL(url).protocol === HTTPS_PROTOCOL;
  } catch {
    return false;
  }
}

export function renderInlineText(text) {
  const source = String(text);
  let output = '';
  let cursor = 0;
  const matcher = new RegExp(LINK_URL_PATTERN_SOURCE, LINK_URL_PATTERN_FLAGS);
  for (const match of source.matchAll(matcher)) {
    if (!hasLinkBoundaries(source, match.index, match.index + match[0].length)) continue;
    const url = trimTrailing(match[0]);
    if (!isLinkable(url)) continue;
    const escapedUrl = escapeHtml(url);
    output += escapeHtml(source.slice(cursor, match.index));
    output += `<a href="${escapedUrl}" rel="${LINK_REL}">${escapedUrl}</a>`;
    cursor = match.index + url.length;
  }
  return output + escapeHtml(source.slice(cursor));
}
