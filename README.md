# GitHub Extra

[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Firefox](https://img.shields.io/badge/firefox-128%2B-orange)](#install)
[![Manifest V3](https://img.shields.io/badge/manifest-V3-blue)](src/manifest.json)

Lightweight Firefox MV3 extension that adds a compact floating panel on every GitHub repository page — quick clone commands, archive links and repo stats in one click. TypeScript source compiled to vanilla JS, zero runtime dependencies.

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

One line under the buttons shows size (MiB), default branch, primary language, license (SPDX id), creation date, ★ stars and an `ARCHIVED` flag. Data comes from a single unauthenticated request to `api.github.com` and is cached in `localStorage` for **30 minutes**, so the 60 req/h rate limit is rarely hit. When the limit is exhausted or the request fails, expired cached stats are shown instead.

### Extension menu

Click the extension icon in the toolbar to toggle clone commands, archive buttons, `raw`, `slug` and the stats line. Settings are stored in `browser.storage.local` and apply to open GitHub tabs immediately.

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
npm ci                         # install dev dependencies (TypeScript, Vitest)
./scripts/build.sh             # normal build → dist/github-extra.zip
./scripts/build.sh debug       # debug build → dist/github-extra-debug.zip (<version>-debug)
./scripts/make_icons.sh        # regenerate src/icons/*.png (48/96/128 px)
```

Requirements:

- Node.js + npm — TypeScript compiler and tests (dev only, nothing ships)
- `zip` or `7z` — for packaging

## Tests

```bash
npm ci
npm test        # vitest: repo parsing, theme, cache, API, settings, panel rendering, manifest, build output
```

CI (`.github/workflows/ci.yml`) runs `npm test` and the build check on every push to `main` and on every pull request, and uploads the built zip as an artifact.

## Releases

Releases are fully automated by `.github/workflows/release.yml`. On every push to `main` the workflow runs tests and builds two variants:

- **Debug** — `github-extra-debug.zip` for self-hosting/testing; its manifest version is `<version>-debug` (e.g. `1.2.3-debug`). It is published first as a GitHub pre-release tagged `v<version>-debug`.
- **Release** — `github-extra.zip` with the normal numeric version (e.g. `1.2.3`) for uploading to AMO. It is published as a GitHub release tagged `v<version>` with `github-extra-<version>.zip` attached.

AMO accepts only numeric version strings, so the `-debug` variant is not meant for AMO upload. If the release for the current version already exists, the run exits early — nothing is re-published. CI also builds and uploads both zips as workflow artifacts.

The version lives in `src/manifest.json` (mirrored in `package.json`) and the tag is taken from it. To cut a new release, run the workflow manually from the **Actions** tab (*Release → Run workflow*) and pick a bump type:

- `patch` → 1.2.1 — bug fixes
- `minor` → 1.3.0 — new features
- `major` → 2.0.0 — breaking changes

Under the hood this runs `bash scripts/bump_version.sh <type>`, which bumps the version in `manifest.json` and `package.json` in sync and commits the change; the release with the new tag is published right after.

## Firefox Add-ons (AMO) readiness

The codebase is kept compliant with the [AMO Add-on Policies](https://extensionworkshop.com/documentation/publish/add-on-policies/) so the listing passes automated and manual review without friction:

- **No remote code.** Everything (panel logic, styles, icons) ships inside the package; TypeScript is compiled ahead of time to readable JS, with no `eval`, no remote `<script>`, no minification or obfuscation.
- **Minimal permissions.** Only `storage` (for the toolbar settings) and a content script on `github.com/*`. No `host_permissions` at all: the single stats request goes to `api.github.com`, which is CORS-open, so the content script does not need elevated access.
- **Data collection disclosure.** The manifest declares `data_collection_permissions: { required: ["none"] }` (mandatory for new AMO submissions since November 2025). Settings, cache and UI state stay local.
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
- Toolbar settings live in the extension's local storage (`browser.storage.local`). Cache and the collapsed/expanded state live in the page's `localStorage` under the `gh-extra:` prefix.

## Project structure

```text
.
├── .github/
│   └── workflows/
│       ├── ci.yml       # tests + build on every push/PR (Node 24)
│       └── release.yml  # tests + build + GitHub release on push to main
├── src/
│   ├── manifest.json    # MV3 manifest · Firefox ≥ 128 · content script on github.com/*
│   ├── content.ts       # panel, clipboard, cache, API, settings sync
│   ├── popup.html       # toolbar settings menu
│   ├── popup.ts         # toolbar settings logic
│   └── icons/           # icon-48/96/128.png, generated by make_icons.sh
├── scripts/
│   ├── build.sh         # compiles TS and packs dist/github-extra.zip
│   ├── make_icons.sh    # regenerates the icons without external tools
│   └── bump_version.sh  # bumps the version in manifest.json + package.json
├── tests/               # vitest suite: content logic, manifest, build output
├── tsconfig.json
├── vitest.config.ts
├── package.json
└── dist/                # build output (gitignored)
```

## License

[MIT](LICENSE) © 2026 pkowwww
