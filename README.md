# OTP.com Status

The status page for OTP.com: https://status.otp.com

A GitHub Actions workflow checks the API, the panel and the website, records the result and publishes the page with GitHub Pages. An external scheduler starts it every 5 minutes. A commit under `incidents/` on `main` also triggers a run.

## Reporting an incident

1. On `main`, create `incidents/YYYY-MM-DD-short-slug.md` (lowercase letters, digits and hyphens). The GitHub web UI is fine.
2. Paste the template below and edit it.
3. Commit. The page updates within a few minutes.

```
---
title: Elevated API error rates
impact: degraded
components: api
---

## 2026-12-01T09:12Z investigating
We are investigating elevated error rates on the API.

## 2026-12-01T10:40Z resolved
Error rates are back to normal.
```

- `impact`: `degraded`, `partial_outage`, `major_outage` or `maintenance`.
- `components`: one or more of `api`, `panel`, `website`, `sms`, `whatsapp`, `telegram`, `email`, separated by commas. The four channels are not shown in the component list; they exist so an incident can name them.
- Each update starts with `## <time> <state>`. The time is UTC and ends with `Z`. The state is `investigating`, `identified`, `monitoring` or `resolved`.
- To post an update, add a new section. To close the incident, add a section with the state `resolved`.
- Update text is plain text. Blank lines separate paragraphs. A full https URL in the text becomes a link.
- Everything under `incidents/` is published. A complete sample that is not published: `examples/2026-01-15-example-incident.md`.
- A mistake in a file does not stop the page: the broken file is left out, everything else is published, and the run ends as failed. The Actions tab shows the file name and the reason. Until the file is fixed, that incident is missing from the page.

## How it runs

- Trigger: an external scheduler calls the workflow every 5 minutes through the GitHub API. If the calls stop, the page shows a notice when its data is older than 20 minutes.
- Probe targets come from three repository secrets: `PROBE_API_HEALTH_URL`, `PROBE_PANEL_URL`, `PROBE_SITE_URL`. Their values never appear in the repository, the logs or the page.
- History: 90 days of daily check counts in `history.json` on the `data` branch. That branch holds a single commit that every run rewrites. Do not edit or protect it.
- For machines: `status.json`, `feed.atom` and `feed.rss` next to the page.
- Favicon: `favicon.ico` and `favicon.svg` live in `static/` and are copied to the site root as is.
- The scheduler uses a fine grained GitHub token limited to this repository with the permission "Actions: Read and write" (read only is not enough to start a run). If the page goes stale, check the scheduler and that token first.

## Local

Node 26, no dependencies.

```
npm test
npm run build:fixture
```

The second command renders `dist/` from sample data with no network. Open `dist/index.html` in a browser.
