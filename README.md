# OTP status page

Static public status page for the OTP platform (SMS, WhatsApp, Email, Telegram), published to GitHub Pages at https://status.otp.com. There are no npm dependencies, only Node built ins.

A scheduled run (every 5 minutes, and on every push to `main`) does this: probe the system, update the rolling history, parse the incident files, render `dist/`, deploy it.

## One time setup

1. Repository settings, Pages: set the source to "GitHub Actions".
2. Pages settings: enter the custom domain `status.otp.com`. There is no CNAME file in the repo because it is ignored with Actions publishing.
3. Settings, Environments: the `github-pages` environment must allow deployments from `main`.
4. Add the three secrets listed below (Settings, Secrets and variables, Actions).

## Required secrets

| Secret | Used for | Healthy when |
| --- | --- | --- |
| `PROBE_API_HEALTH_URL` | API health endpoint | HTTP 200 with a JSON body following the contract below |
| `PROBE_PANEL_URL` | Panel | GET returns 200 |
| `PROBE_SITE_URL` | Website | GET returns 200 |

Secrecy rule: this repository and its Actions logs are public. The values never appear in the repo, logs, error messages or generated files. A failed probe logs only the component id and an error class (`timeout`, `http_status`, `invalid_body`, `network`). A missing variable fails the run and names the variable.

Only the Probe step receives the secrets.

## Components and statuses

Components are defined in `config/components.js`. Adding a manual component is a change to that file only. A probed component also needs its secret created and passed in the `env` of the Probe step in `.github/workflows/status.yml`, otherwise the run fails naming the missing variable.

The shipped components are `api`, `panel` and `website`, all probed. Manual components (no probe, operational unless an open incident names them) are supported and can be added in `config/components.js`.

There are six statuses: `operational`, `maintenance`, `degraded`, `partial_outage`, `major_outage` (in increasing severity) and `unknown` (no data). The shown status of a component is the worst of its probe result and the impact of any unresolved incident naming it.

### API health contract

The endpoint answers HTTP 200 with JSON:

```json
{ "status": "ok", "redis": "up", "db": "up", "maintenance": { "panel": false, "api": false, "jobs": false } }
```

`status` is `ok` or `degraded`, `redis` and `db` are `up` or `down`. Mapping:

- `maintenance.api` true puts the API in maintenance, `maintenance.panel` true puts the panel in maintenance. Maintenance wins over other probe signals.
- `redis` or `db` down is a major outage.
- `status: degraded` with both up is degraded.
- Non 200, timeout or an unparseable body after retries is a major outage.
- Unknown fields are ignored, including non boolean values inside `maintenance`.

### Probing

10 second timeout, up to 3 attempts 5 seconds apart. A component is down only if every attempt fails. Components are probed in parallel. The User-Agent is `otp-status-probe`, worth allowing in a WAF.

## Opening and resolving an incident

From the GitHub web UI during an outage:

1. Go to the repository, Add file, Create new file.
2. Name it `incidents/YYYY-MM-DD-short-slug.md` (lowercase letters, digits and hyphens, extension exactly `.md`). The name becomes the incident URL. Every file directly in `incidents/` must have a valid name.
3. Paste the template:

   ```
   ---
   title: Elevated API error rates
   impact: degraded
   components: api
   ---

   ## 2026-12-01T09:12Z investigating
   We are investigating elevated API error rates.

   ## 2026-12-01T10:40Z resolved
   Error rates are back to normal.
   ```

4. Commit to `main`. The push triggers a run.

`examples/2026-01-15-example-incident.md` is a complete sample (four updates, one with two paragraphs). It is not published. Every file under `incidents/` is published: on the index page, on its own page and in both feeds.

To post an update, edit the file and add a new `## <timestamp> <state>` section. To resolve, add a section with state `resolved`. The incident state is the state of its latest update.

Rules:

- `impact` is one of `degraded`, `partial_outage`, `major_outage`, `maintenance`.
- States are `investigating`, `identified`, `monitoring`, `resolved`.
- `components` are ids from `config/components.js`.
- Timestamps are ISO 8601 UTC and must end with `Z` (seconds optional).
- Update text is plain text, shown as written. Blank lines separate paragraphs. No Markdown is rendered.

Tolerated: key and value case, `[a, b]` or a dashed list for components, updates in any order, CRLF line endings.

Fails the build (the error names the file and the reason, and the previously deployed page stays up):

- a bad file name, for any file in `incidents/` (only dotfiles such as `.gitkeep` are ignored; sub directories are rejected)
- unknown or missing front matter keys
- an unknown component, impact or state
- a timestamp without `Z` or an impossible date
- any line that looks like an update heading and is not a valid one: one to six `#` (optionally indented) followed by a space or directly by a timestamp such as `##2026-12-01T10:40Z resolved`; lines like `#1 priority` stay ordinary text
- text before the first update
- an update without text
- two updates with the same timestamp
- no updates

Pull requests run the tests.

## Local use

Requires the Node version in `.node-version`. There are no dependencies to install.

```sh
npm test
npm run build:fixture
```

`build:fixture` renders `dist/` from sample data with no network and no secrets. Open `dist/index.html` in a browser. It accepts `--out <dir>` and `--now <ISO time>`; with npm, pass them after `--`:

```sh
npm run build:fixture -- --out /tmp/preview --now 2026-12-10T10:00:00Z
```

## Outputs

- `index.html`: works with JavaScript disabled. The small inline script only shows a stale data notice after 20 minutes and localizes times.
- `incidents/<id>.html`: one page per incident.
- `status.json`: machine readable status.
- `feed.atom` and `feed.rss`: incident feeds.

`status.json` example (fields may be added without changing `schemaVersion`):

```json
{
  "schemaVersion": 1,
  "generatedAt": "2026-12-10T10:02:11.000Z",
  "checkedAt": "2026-12-10T10:02:05.000Z",
  "overall": { "status": "operational", "description": "All Systems Operational" },
  "components": [{ "id": "api", "name": "API", "status": "operational" }],
  "openIncidents": []
}
```

### Monitoring this page from a cron job

The file is static, so it always answers HTTP 200. Check `overall.status` in the body, and treat the data as stale when `generatedAt` is older than about 20 minutes.

```sh
curl -fsS https://status.otp.com/status.json | jq -r '.overall.status'
```

### Feeds

One entry per incident containing all its updates, for the 20 most recently updated incidents. Feeds carry hand written incidents only: an outage seen only by the probes shows in `status.json` and on the page, not in the feeds.

## Data branch

The history is `history.json` on the orphan branch `data`, which always holds exactly one commit. Each run rewrites that commit and force pushes it.

- A missing branch means first run: history starts empty.
- A failure to read the branch, or a `history.json` that does not parse, fails the run instead of overwriting the history.
- The file holds, per UTC day and per component, check counts by status, pruned to 90 days, with a schema version.
- Uptime is computed from check counts because the schedule is irregular. Up is operational plus degraded, down is partial_outage plus major_outage, and maintenance checks are excluded.

Do not protect the `data` branch and do not commit to it by hand. To reset the history, delete the branch.

## Known limits

- GitHub schedules are best effort and runs can be delayed or skipped, which is why the page shows a stale notice.
- GitHub disables scheduled workflows in public repositories after 60 days without repository activity. It is not confirmed that the workflow's own pushes to the data branch count, so if that happens, re-enable the workflow in the Actions tab.
- Probes come from a single vantage point (GitHub hosted runners), so a block or rate limit there looks like an outage.
