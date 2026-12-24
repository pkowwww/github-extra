# GitHub Extra

Lightweight Firefox MV3 extension that adds a compact floating panel on GitHub repository pages with quick clone commands, archive links, and repo stats.

## Features

- One-click copy: SSH/HTTPS clone, shallow clone, `gh repo clone`, branch `.zip` URL, `owner/repo` slug
- Repo size, default branch, creation date, stars, archived status via GitHub API
- 30-minute localStorage cache for unauthenticated API limit
- Collapsible panel with remembered state
- Auto dark/light theme matching
- Shadow DOM isolated styles

## Build

```bash
./scripts/build.sh

Output: dist/github-extra.zip with manifest.json at archive root.
Local test

    Open about:debugging#/runtime/this-firefox

    Click Load Temporary Add-on…

    Pick src/manifest.json

License

MIT
