import { XML_ILLEGAL_CHARACTERS } from '../constants.js';

const ENTITIES = Object.freeze({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
});

const ESCAPABLE = /[&<>"']/g;

export function escapeHtml(value) {
  return String(value).replace(ESCAPABLE, (character) => ENTITIES[character]);
}

export function escapeXml(value) {
  return escapeHtml(String(value).replace(XML_ILLEGAL_CHARACTERS, ''));
}
