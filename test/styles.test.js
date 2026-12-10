import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STATUS } from '../src/constants.js';
import { STYLES } from '../src/render/styles.js';

const MIN_CELL_CONTRAST = 3;
const MIN_TEXT_CONTRAST = 4.5;
const LIGHT_BLOCK = /^:root\{([^}]*)\}/m;
const DARK_BLOCK = /@media \(prefers-color-scheme:dark\)\{:root\{([^}]*)\}\}/;
const HEX_CHANNELS = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;
const SRGB_LINEAR_THRESHOLD = 0.03928;
const SRGB_LINEAR_DIVISOR = 12.92;
const BYTE_MAX = 255;
const LUMINANCE_WEIGHTS = [0.2126, 0.7152, 0.0722];
const FLARE = 0.05;

function parseVariables(block) {
  return Object.fromEntries([...block.matchAll(/--([a-z_-]+):([^;]*);/g)].map(([, name, value]) => [name, value]));
}

function luminance(hex) {
  const channels = HEX_CHANNELS.exec(hex).slice(1).map((part) => parseInt(part, 16) / BYTE_MAX);
  const linear = channels.map((value) =>
    value <= SRGB_LINEAR_THRESHOLD ? value / SRGB_LINEAR_DIVISOR : ((value + 0.055) / 1.055) ** 2.4,
  );
  return linear.reduce((sum, value, index) => sum + value * LUMINANCE_WEIGHTS[index], 0);
}

function contrast(first, second) {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (lighter + FLARE) / (darker + FLARE);
}

// Each scheme is parsed from its own block with no merging, so a missing dark value cannot fall back to the light one.
const schemes = {
  light: parseVariables(LIGHT_BLOCK.exec(STYLES)[1]),
  dark: parseVariables(DARK_BLOCK.exec(STYLES)[1]),
};

const readVariables = [
  'bg',
  ...Object.values(STATUS).flatMap((status) => [`cell-${status}`, `c-${status}`, `on-${status}`]),
];

for (const [scheme, variables] of Object.entries(schemes)) {
  const statusCells = Object.values(STATUS).filter((status) => status !== STATUS.UNKNOWN);

  test(`${scheme}: every custom property the contrast tests read is a 6 digit hex color in its own block`, () => {
    for (const name of readVariables) {
      assert.ok(HEX_CHANNELS.test(variables[name] ?? ''), `${scheme} scheme: --${name} is missing or not a 6 digit hex color`);
    }
  });

  for (const status of statusCells) {
    test(`${scheme}: ${status} day cell reaches ${MIN_CELL_CONTRAST}:1 against the page`, () => {
      const ratio = contrast(variables[`cell-${status}`], variables.bg);
      assert.ok(ratio >= MIN_CELL_CONTRAST, `ratio ${ratio.toFixed(2)}`);
    });

    // The no data cell is exempt from the surface rule: it marks absent information and keeps a text alternative.
    test(`${scheme}: no data cell is ${MIN_CELL_CONTRAST}:1 apart from the ${status} day cell`, () => {
      const ratio = contrast(variables[`cell-${STATUS.UNKNOWN}`], variables[`cell-${status}`]);
      assert.ok(ratio >= MIN_CELL_CONTRAST, `ratio ${ratio.toFixed(2)}`);
    });
  }

  for (const status of Object.values(STATUS)) {
    test(`${scheme}: text on the ${status} background reaches ${MIN_TEXT_CONTRAST}:1`, () => {
      const ratio = contrast(variables[`on-${status}`], variables[`c-${status}`]);
      assert.ok(ratio >= MIN_TEXT_CONTRAST, `ratio ${ratio.toFixed(2)}`);
    });
  }
}
