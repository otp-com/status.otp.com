import { BAR_NARROW_DAYS, BAR_NARROW_MAX_WIDTH_PX, STATUS } from '../constants.js';

const LIGHT = Object.freeze({
  [STATUS.OPERATIONAL]: ['#1a7f37', '#ffffff'],
  [STATUS.DEGRADED]: ['#f2c744', '#1f2328'],
  [STATUS.PARTIAL_OUTAGE]: ['#f0883e', '#1f2328'],
  [STATUS.MAJOR_OUTAGE]: ['#cf222e', '#ffffff'],
  [STATUS.MAINTENANCE]: ['#0969da', '#ffffff'],
  [STATUS.UNKNOWN]: ['#57606a', '#ffffff'],
});

const DARK_ON = '#0d1117';
const DARK = Object.freeze({
  [STATUS.OPERATIONAL]: ['#3fb950', DARK_ON],
  [STATUS.DEGRADED]: ['#d4a72c', DARK_ON],
  [STATUS.PARTIAL_OUTAGE]: ['#f0883e', DARK_ON],
  [STATUS.MAJOR_OUTAGE]: ['#ff7b72', DARK_ON],
  [STATUS.MAINTENANCE]: ['#58a6ff', DARK_ON],
  [STATUS.UNKNOWN]: ['#8b949e', DARK_ON],
});

// Status day cells must reach 3:1 against the page surface (WCAG 1.4.11), so they do not reuse the banner colors; the quiet no data cell is exempt.
const CELL_LIGHT = Object.freeze({
  [STATUS.OPERATIONAL]: '#1a7f37',
  [STATUS.DEGRADED]: '#9a6700',
  [STATUS.PARTIAL_OUTAGE]: '#bc4c00',
  [STATUS.MAJOR_OUTAGE]: '#cf222e',
  [STATUS.MAINTENANCE]: '#0969da',
  [STATUS.UNKNOWN]: '#d8dee4',
});

const CELL_DARK = Object.freeze({
  [STATUS.OPERATIONAL]: '#3fb950',
  [STATUS.DEGRADED]: '#d4a72c',
  [STATUS.PARTIAL_OUTAGE]: '#f0883e',
  [STATUS.MAJOR_OUTAGE]: '#ff7b72',
  [STATUS.MAINTENANCE]: '#58a6ff',
  [STATUS.UNKNOWN]: '#21262d',
});

export const PALETTE = Object.freeze({ LIGHT, DARK, CELL_LIGHT, CELL_DARK });

function statusVariables(palette, cells) {
  return Object.entries(palette)
    .map(([status, [background, text]]) => `--c-${status}:${background};--on-${status}:${text};--cell-${status}:${cells[status]};`)
    .join('');
}

function cellClasses() {
  return Object.values(STATUS)
    .map((status) => `.cell.s-${status}{background:var(--cell-${status})}`)
    .join('\n');
}

function statusClasses() {
  return Object.values(STATUS)
    .map((status) => `.s-${status}{--st:var(--c-${status});--on:var(--on-${status})}`)
    .join('\n');
}

export const STYLES = `:root{color-scheme:light dark;--bg:#ffffff;--fg:#1f2328;--muted:#59636e;--border:#d1d9e0;--card:#f6f8fa;--link:#0969da;${statusVariables(LIGHT, CELL_LIGHT)}}
@media (prefers-color-scheme:dark){:root{--bg:#0d1117;--fg:#e6edf3;--muted:#9198a1;--border:#30363d;--card:#151b23;--link:#4493f8;${statusVariables(DARK, CELL_DARK)}}}
${statusClasses()}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;overflow-wrap:anywhere}
a{color:var(--link)}
a:focus-visible{outline:3px solid var(--link);outline-offset:2px;border-radius:2px}
.vh{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.wrap{max-width:850px;margin:0 auto;padding:0 16px 32px}
.site-header{padding:24px 0 16px}
.wordmark{margin:0;font-size:1.5rem;font-weight:700}
.wordmark a{color:inherit;text-decoration:none}
.stale{margin:0 0 16px;padding:12px 16px;border-radius:6px;border:2px solid var(--c-degraded);background:var(--card)}
.stale[hidden]{display:none}
.banner{display:flex;align-items:center;gap:12px;margin:0 0 24px;padding:16px 20px;border-radius:6px;background:var(--st);color:var(--on);font-size:1.25rem;font-weight:600}
.banner p{margin:0}
.banner .icon{background:var(--on);color:var(--st);flex:none}
.icon{width:1.5em;height:1.5em;padding:.25em;border-radius:50%;background:var(--st);color:var(--on);fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none;vertical-align:middle}
h2{margin:32px 0 12px;font-size:1.25rem}
h3{margin:20px 0 8px;font-size:1rem;border-bottom:1px solid var(--border);padding-bottom:4px}
.list{list-style:none;margin:0;padding:0;border:1px solid var(--border);border-radius:6px}
.list>li{padding:14px 16px;border-top:1px solid var(--border)}
.list>li:first-child{border-top:0}
.row-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;font-weight:600}
.state{display:inline-flex;align-items:center;gap:8px;font-weight:400}
.bar{display:flex;gap:2px;height:32px;margin:10px 0 6px}
.cell{flex:1 1 0;min-width:0;border-radius:2px}
${cellClasses()}
.caps{display:flex;justify-content:space-between;gap:8px;color:var(--muted);font-size:.875rem}
.cap-narrow{display:none}
.legend{list-style:none;display:flex;flex-wrap:wrap;gap:8px 20px;margin:12px 0 0;padding:0;color:var(--muted);font-size:.875rem}
.legend li{display:inline-flex;align-items:center;gap:6px}
.card{margin:12px 0;padding:20px;border:1px solid var(--border);border-left:6px solid var(--st);border-radius:6px;background:var(--card)}
.card :is(h2,h3,h4){margin:0 0 8px;border:0;padding:0;font-size:1.1rem}
.pill{display:inline-block;padding:0 8px;border-radius:999px;background:var(--st);color:var(--on);font-size:.8125rem;font-weight:600}
.meta{margin:8px 0 0;color:var(--muted);font-size:.875rem}
.update{margin:20px 0 0}
.update+.update{padding-top:20px;border-top:1px solid var(--border)}
.update p{margin:8px 0 0;line-height:1.6;white-space:pre-line}
.update .when{margin:0;color:var(--muted);font-size:.875rem}
.update .when strong{color:var(--fg);font-weight:600}
.update .when+p{margin-top:4px}
.update a{text-decoration:underline;text-underline-offset:2px;overflow-wrap:anywhere}
.muted{color:var(--muted)}
.site-footer{margin-top:40px;padding-top:16px;border-top:1px solid var(--border);color:var(--muted);font-size:.875rem}
.site-footer p{margin:4px 0}
.site-footer nav{display:flex;flex-wrap:wrap;gap:4px 16px;margin-top:8px}
@media (max-width:${BAR_NARROW_MAX_WIDTH_PX}px){.cell:nth-last-child(n+${BAR_NARROW_DAYS + 1}){display:none}.cap-wide{display:none}.cap-narrow{display:inline}.banner{font-size:1.1rem}}
`;
