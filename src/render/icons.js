import { STATUS } from '../constants.js';

const GLYPHS = Object.freeze({
  [STATUS.OPERATIONAL]: 'M3.5 8.5l3 3 6-6.5',
  [STATUS.DEGRADED]: 'M8 3.5v5.5M8 11.8v.7',
  [STATUS.PARTIAL_OUTAGE]: 'M8 2.8L13.8 13H2.2Z',
  [STATUS.MAJOR_OUTAGE]: 'M4 4l8 8M12 4l-8 8',
  [STATUS.MAINTENANCE]: 'M10.6 3.1a3 3 0 0 0-3.5 3.9L3.3 10.8a1.3 1.3 0 0 0 1.9 1.9L9 8.9a3 3 0 0 0 3.9-3.5L11.2 7 9.3 6.7 9 4.8z',
  [STATUS.UNKNOWN]: 'M6 6.2a2.1 2.1 0 1 1 3.2 1.8c-.8.5-1.2.9-1.2 1.8M8 12v.6',
});

export function renderIcon(status) {
  return `<svg class="icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="${GLYPHS[status]}"/></svg>`;
}
