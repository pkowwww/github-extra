# GitHub Extra

[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Firefox](https://img.shields.io/badge/firefox-128%2B-orange)](#install)
[![Manifest V3](https://img.shields.io/badge/manifest-V3-blue)](src/manifest.json)
[![Vibe coded](https://img.shields.io/badge/vibe-coded-8A2BE2)](https://github.com/danielrosehill/Is-Vibe-Coded)

Lightweight Firefox MV3 extension that adds a compact floating panel on every GitHub repository page — quick clone commands, archive links and repo stats in one click. Vanilla JS, one content script, zero dependencies, no build toolchain required.

## Features

### Copy buttons

Click a button and the command is copied to the clipboard (shown in the tooltip before copying):

| Button | What it does |
| --- | --- |
| `ssh` | Copies `git clone git@github.com:owner/repo.git` |
| `https` | Copies `git clone https://github.com/owner/repo.git` |
| `shallow` | Copies `git clone --depth 1 https://github.com/owner/repo.git` |
| `gh` | Copies `gh repo clone owner/repo` |
| `zip` | Copies the archive URL of the branch you are currently viewing |
| `dl` | Opens the current-branch archive in a new tab (direct download) |
| `raw` | Copies `https://raw.githubusercontent.com/owner/repo/<ref>/<path>` for the open file — shown on file (blob) pages only |
| `slug` | Copies `owner/repo` |

### Repo stats

One line under the buttons shows size (MiB), default branch, primary language, license (SPDX id), creation date, ★ stars and an `ARCHIVED` flag. Data comes from a single unauthenticated request to `api.github.com` and is cached in `localStorage` for **30 minutes**, so the 60 req/h rate limit is rarely hit. When the limit is exhausted the panel just falls back to showing the current branch.

### Panel UI

- Collapsible — folds into a small `GH+ owner/repo` pill, state is remembered
- Follows GitHub's dark/light theme automatically
- All styles are isolated in a **Shadow DOM**: nothing leaks in or out, and GitHub CSS can't break the panel
- Follows SPA navigation (`turbo:load` / `turbo:render` / `popstate`) without reloads
- Runs only on repository pages: settings, marketplace, explore, notifications, etc. are skipped

## Install

The extension is not published on addons.mozilla.org yet, so install it temporarily from source:

1. Download `github-extra.zip` from the [latest release](../../releases/latest) — or build it yourself, see [Build](#build).
2. Open `about:debugging#/runtime/this-firefox` in Firefox.
3. Click **Load Temporary Add-on…** and pick the downloaded zip.

Temporary add-ons are removed when Firefox restarts. For permanent use, sign the extension through the [AMO developer hub](https://addons.mozilla.org/developers/) or run it with `web-ext run`.

## Build

```bash
./scripts/build.sh             # → dist/github-extra.zip (manifest.json at archive root)
python3 scripts/make_icons.py  # regenerate src/icons/*.png (48/96/128 px)
```

Requirements:

- `zip` or `7z` — for packaging
- `python3` — only needed to regenerate the icons (stdlib only, no pip packages)

## Tests

```bash
npm install
npm test        # vitest: repo parsing, theme, cache, API, panel rendering, manifest, build output
```

CI (`.github/workflows/ci.yml`) runs `npm test` and the build check on every push to `main` and on every pull request, and uploads the built zip as an artifact.

## Releases

Releases are fully automated by `.github/workflows/release.yml`. On every push to `main` the workflow runs tests, builds the zip and publishes a GitHub release tagged `v<version>` with two archives attached (`github-extra.zip` and `github-extra-<version>.zip`). If the release for the current version already exists, the run exits early — nothing is re-published.

The version lives in `src/manifest.json` (mirrored in `package.json`) and the tag is taken from it. To cut a new release, run the workflow manually from the **Actions** tab (*Release → Run workflow*) and pick a bump type:

- `patch` → 1.2.1 — bug fixes
- `minor` → 1.3.0 — new features
- `major` → 2.0.0 — breaking changes

Under the hood this runs `python3 scripts/bump_version.py <type>`, which bumps the version in `manifest.json` and `package.json` in sync and commits the change; the release with the new tag is published right after.

## Firefox Add-ons (AMO) readiness

The codebase is kept compliant with the [AMO Add-on Policies](https://extensionworkshop.com/documentation/publish/add-on-policies/) so the listing passes automated and manual review without friction:

- **No remote code.** Everything (panel logic, styles, icons) ships inside the package; there is no `eval`, no remote `<script>`, no minification or obfuscation.
- **Minimal permissions.** No `host_permissions` at all: the single stats request goes to `api.github.com`, which is CORS-open, so the content script does not need elevated access. The only thing requested is a content script on `github.com/*`.
- **Data collection disclosure.** The manifest declares `data_collection_permissions: { required: ["none"] }` (mandatory for new AMO submissions since November 2025). Cache and UI state live only in the user's own `localStorage`.
- **No HTML injection.** All panel markup is built with DOM APIs (`createElement` / `textContent`), no `innerHTML` anywhere.
- **Reviewability.** Human-readable source, no build transforms — the zip is the source code.

Pre-submit gate:

```bash
npx web-ext lint --source-dir src
```

To publish: build the zip, upload it at [addons.mozilla.org/developers](https://addons.mozilla.org/developers/), fill in the listing (summary, screenshots, category) — the MIT license is already declared in the repository and manifest metadata.

## How it works and privacy

- The only network request is `GET https://api.github.com/repos/<owner>/<repo>` — unauthenticated, at most one per repo per 30 minutes (cache).
- No accounts, no analytics, no telemetry, no remote code.
- Cache and the collapsed/expanded state live entirely in the page's `localStorage` under the `gh-extra:` prefix.

## Project structure

```text
.
├── .github/
│   └── workflows/
│       ├── ci.yml       # tests + build on every push/PR (Node 24)
│       └── release.yml  # tests + build + GitHub release on push to main
├── src/
│   ├── manifest.json    # MV3 manifest · Firefox ≥ 128 · content script on github.com/*
│   ├── content.js       # the whole extension: panel, clipboard, cache, API
│   └── icons/           # icon-48/96/128.png, generated by make_icons.py
├── scripts/
│   ├── build.sh         # packs src/ into dist/github-extra.zip
│   ├── make_icons.py    # draws the icons without any image libraries
│   └── bump_version.py  # bumps the version in manifest.json + package.json
├── tests/               # vitest suite: content logic, manifest, build output
├── vitest.config.js
├── package.json
└── dist/                # build output (gitignored)
```

## License

[MIT](LICENSE) © 2026 pkowwww
