export const STATUS = Object.freeze({
  OPERATIONAL: 'operational',
  DEGRADED: 'degraded',
  PARTIAL_OUTAGE: 'partial_outage',
  MAJOR_OUTAGE: 'major_outage',
  MAINTENANCE: 'maintenance',
  UNKNOWN: 'unknown',
});

export const STATUS_SEVERITY = Object.freeze([
  STATUS.UNKNOWN,
  STATUS.OPERATIONAL,
  STATUS.MAINTENANCE,
  STATUS.DEGRADED,
  STATUS.PARTIAL_OUTAGE,
  STATUS.MAJOR_OUTAGE,
]);

export const STATUS_LABEL = Object.freeze({
  [STATUS.OPERATIONAL]: 'Operational',
  [STATUS.DEGRADED]: 'Degraded Performance',
  [STATUS.PARTIAL_OUTAGE]: 'Partial Outage',
  [STATUS.MAJOR_OUTAGE]: 'Major Outage',
  [STATUS.MAINTENANCE]: 'Under Maintenance',
  [STATUS.UNKNOWN]: 'No Data',
});

export const OVERALL_DESCRIPTION = Object.freeze({
  [STATUS.OPERATIONAL]: 'All Systems Operational',
  [STATUS.DEGRADED]: 'Degraded Performance',
  [STATUS.PARTIAL_OUTAGE]: 'Partial System Outage',
  [STATUS.MAJOR_OUTAGE]: 'Major System Outage',
  [STATUS.MAINTENANCE]: 'Maintenance in Progress',
  [STATUS.UNKNOWN]: 'Status Unknown',
});

export const IMPACT = Object.freeze({
  DEGRADED: STATUS.DEGRADED,
  PARTIAL_OUTAGE: STATUS.PARTIAL_OUTAGE,
  MAJOR_OUTAGE: STATUS.MAJOR_OUTAGE,
  MAINTENANCE: STATUS.MAINTENANCE,
});

export const INCIDENT_STATE = Object.freeze({
  INVESTIGATING: 'investigating',
  IDENTIFIED: 'identified',
  MONITORING: 'monitoring',
  RESOLVED: 'resolved',
});

export const PROBE_ERROR = Object.freeze({
  TIMEOUT: 'timeout',
  HTTP_STATUS: 'http_status',
  INVALID_BODY: 'invalid_body',
  NETWORK: 'network',
});

export const COMPONENT_KIND = Object.freeze({
  API_HEALTH: 'api_health',
  HTTP_OK: 'http_ok',
  MANUAL: 'manual',
});

export const HEALTH_STATUS = Object.freeze({
  OK: 'ok',
  DEGRADED: 'degraded',
});

export const DEPENDENCY_STATE = Object.freeze({
  UP: 'up',
  DOWN: 'down',
});

export const PROBE = Object.freeze({
  TIMEOUT_MS: 10000,
  MAX_ATTEMPTS: 3,
  RETRY_DELAY_MS: 5000,
  USER_AGENT: 'otp-status-probe',
  HEALTHY_HTTP_STATUS: 200,
});

export const PROBE_RESULT_SCHEMA_VERSION = 1;

export const DEFAULT_PROBE_OUTPUT_PATH = '.work/probe.json';

export const ABORT_ERROR_NAMES = Object.freeze(['TimeoutError', 'AbortError']);

export const HISTORY_SCHEMA_VERSION = 1;

export const HISTORY_RETENTION_DAYS = 90;

export const UPTIME_UP_STATUSES = Object.freeze([STATUS.OPERATIONAL, STATUS.DEGRADED]);

export const UPTIME_DOWN_STATUSES = Object.freeze([STATUS.PARTIAL_OUTAGE, STATUS.MAJOR_OUTAGE]);

export const UPTIME_DECIMALS = 2;

export const UPTIME_PERCENT_SCALE = 100;

export const UPTIME_PERCENT_SUFFIX = '%';

export const UPTIME_NO_DATA_LABEL = 'No data';

export const UPTIME_FLOOR_EPSILON = 1e-6;

export const MS_PER_DAY = 86400000;

export const INCIDENT_FILE_EXTENSION = '.md';

export const FRONT_MATTER_DELIMITER = '---';

export const FRONT_MATTER_KEY = Object.freeze({
  TITLE: 'title',
  IMPACT: 'impact',
  COMPONENTS: 'components',
});

export const FS_NOT_FOUND_CODE = 'ENOENT';

export const FS_IS_DIRECTORY_CODE = 'EISDIR';

export const PAST_INCIDENT_DAYS = 14;

export const STALE_AFTER_MINUTES = 20;

export const FEED_MAX_ENTRIES = 20;

export const STATUS_JSON_SCHEMA_VERSION = 1;

export const INCIDENT_STATE_LABEL = Object.freeze({
  [INCIDENT_STATE.INVESTIGATING]: 'Investigating',
  [INCIDENT_STATE.IDENTIFIED]: 'Identified',
  [INCIDENT_STATE.MONITORING]: 'Monitoring',
  [INCIDENT_STATE.RESOLVED]: 'Resolved',
});

export const OUTPUT_FILE = Object.freeze({
  INDEX: 'index.html',
  STATUS_JSON: 'status.json',
  FEED_ATOM: 'feed.atom',
  FEED_RSS: 'feed.rss',
  INCIDENTS_DIR: 'incidents',
  FAVICON_SVG: 'favicon.svg',
  FAVICON_ICO: 'favicon.ico',
});

export const INCIDENT_PAGE_EXTENSION = '.html';

export const DEFAULT_HISTORY_PATH = '.work/history.json';

export const DEFAULT_OUT_DIR = 'dist';

export const DEFAULT_INCIDENTS_DIR = 'incidents';

export const DEFAULT_STATIC_DIR = 'static';

export const WORKFLOW_COMMAND_PREFIX = '::error';

export const INVALID_INCIDENT_TITLE = 'Invalid incident file';

export const GITHUB_ACTIONS_ENV = 'GITHUB_ACTIONS';

export const GITHUB_ACTIONS_TRUE = 'true';

export const MS_PER_MINUTE = 60000;

export const BAR_NARROW_DAYS = 30;

export const BAR_NARROW_MAX_WIDTH_PX = 640;

export const ARIA_MAX_LISTED_DAYS = 10;

export const FEED_EMPTY_UPDATED = '1970-01-01T00:00:00.000Z';

// Characters that are illegal in XML 1.0 and make feed readers reject the whole document.
export const XML_ILLEGAL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u{FFFE}\u{FFFF}]/gu;

export const DOTFILE_PREFIX = '.';

export const ISO_DAY_LENGTH = 10;

export const UPTIME_FULL_RATIO = 1;

export const UPTIME_ZERO_RATIO = 0;

export const COMPONENT_LIST_OPEN = '[';

export const COMPONENT_LIST_CLOSE = ']';

export const LINK_URL_SCHEME = 'https://';

export const LINK_URL_PATTERN_SOURCE = 'https:\\/\\/[A-Za-z0-9\\-._~:/?#[\\]@!$&()*+,;=%]+';

export const LINK_URL_PATTERN_FLAGS = 'g';

export const LINK_LEFT_BLOCKER = /[A-Za-z0-9]/;

export const LINK_RIGHT_WHITESPACE = /[ \t\n\v\f\r]/;

export const LINK_RIGHT_TERMINATORS = '"\'<>`';

export const LINK_TRAILING_PUNCTUATION = '.,;:!?';

export const LINK_HOST_END = /[/?#]/;

export const LINK_REL = 'noopener noreferrer nofollow';

export const HEADING_LEVEL = Object.freeze({
  OPEN_INCIDENT: 3,
  PAST_INCIDENT: 4,
});
