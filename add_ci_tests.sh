#!/usr/bin/env bash
set -euo pipefail

if ! command -v npm >/dev/null 2>&1; then
  echo "npm not found" >&2
  exit 1
fi

grep -qxF 'node_modules/' .gitignore 2>/dev/null || echo 'node_modules/' >> .gitignore
grep -qxF '.vitest/' .gitignore 2>/dev/null || echo '.vitest/' >> .gitignore

cat <<'EOF' > package.json
{
  "name": "github-extra",
  "version": "1.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest",
    "build": "bash scripts/build.sh",
    "ci": "npm test && npm run build"
  }
}
EOF

cat <<'EOF' > vitest.config.js
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'happy-dom',
    include: ['tests/**/*.test.js'],
    clearMocks: true,
    setupFiles: ['tests/setup.js']
  }
});
EOF

mkdir -p tests .github/workflows

cat <<'EOF' > tests/setup.js
import { vi } from 'vitest';

if (!window.matchMedia) {
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

if (!navigator.clipboard) {
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
    configurable: true,
  });
}
EOF

cat <<'EOF' > tests/manifest.test.js
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(root, 'src/manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

describe('manifest.json', () => {
  it('is MV3 and has required metadata', () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.name).toBe('GitHub Extra');
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.description).toBeTruthy();
  });

  it('declares gecko settings and no data collection', () => {
    const gecko = manifest.browser_specific_settings?.gecko;
    expect(gecko?.id).toBe('github-extra@pkowwww');
    expect(gecko?.strict_min_version).toBeTruthy();
    expect(gecko?.data_collection_permissions?.required).toEqual(['none']);
  });

  it('has content script for github.com', () => {
    expect(manifest.content_scripts?.[0]?.matches).toContain('https://github.com/*');
    expect(manifest.content_scripts?.[0]?.js).toContain('content.js');
  });

  it('declares icons and files exist as valid PNGs', () => {
    for (const [size, rel] of Object.entries(manifest.icons)) {
      const p = path.join(root, 'src', rel);
      expect(existsSync(p), `${p} should exist`).toBe(true);
      const buf = readFileSync(p);
      expect(buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
      expect(buf.readUInt32BE(16)).toBe(Number(size));
      expect(buf.readUInt32BE(20)).toBe(Number(size));
    }
  });

  it('only requests api.github.com host permission', () => {
    expect(manifest.host_permissions).toEqual(['https://api.github.com/*']);
  });
});
EOF

cat <<'EOF' > tests/content.test.js
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

let lib;

beforeAll(async () => {
  await import('../src/content.js');
  lib = globalThis.__githubExtra;
  expect(lib).toBeTruthy();
});

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
  document.head.innerHTML = '';
  document.documentElement.removeAttribute('data-color-mode');
  window.history.replaceState({}, '', '/');
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('repo parsing', () => {
  it('parses owner/repo paths', () => {
    expect(lib.getRepoFromUrl('/pkowwww/github-extra')).toMatchObject({
      owner: 'pkowwww',
      repo: 'github-extra'
    });
    expect(lib.getRepoFromUrl('/owner/repo.git')).toMatchObject({ owner: 'owner', repo: 'repo' });
    expect(lib.getRepoFromUrl('/owner/repo/')).toMatchObject({ owner: 'owner', repo: 'repo' });
  });

  it('skips non-repo/service paths and invalid paths', () => {
    expect(lib.getRepoFromUrl('/')).toBeNull();
    expect(lib.getRepoFromUrl('/owner')).toBeNull();
    expect(lib.getRepoFromUrl('/settings/profile')).toBeNull();
    expect(lib.getRepoFromUrl('/notifications')).toBeNull();
    expect(lib.getRepoFromUrl('/bad owner/repo')).toBeNull();
  });
});

describe('branch detection', () => {
  it('uses tree path when present', () => {
    expect(lib.getCurrentBranch(['owner', 'repo', 'tree', 'dev'])).toBe('dev');
  });

  it('falls back to meta default branch', () => {
    document.head.innerHTML = '<meta name="octolytics-dimension-repository_default_branch" content="trunk">';
    expect(lib.getCurrentBranch(['owner', 'repo'])).toBe('trunk');
  });
});

describe('theme', () => {
  it('respects data-color-mode', () => {
    document.documentElement.setAttribute('data-color-mode', 'dark');
    expect(lib.isDarkTheme()).toBe(true);
    document.documentElement.setAttribute('data-color-mode', 'light');
    expect(lib.isDarkTheme()).toBe(false);
  });

  it('falls back to matchMedia', () => {
    const original = window.matchMedia;
    window.matchMedia = vi.fn(() => ({ matches: true }));
    try {
      expect(lib.isDarkTheme()).toBe(true);
    } finally {
      window.matchMedia = original;
    }
  });
});

describe('cache', () => {
  it('writes and reads data', () => {
    lib.writeCache('owner/repo', { size: 1 });
    expect(lib.readCache('owner/repo')).toEqual({ size: 1 });
  });

  it('expires old entries', () => {
    localStorage.setItem(
      lib.CACHE_PREFIX + 'owner/repo',
      JSON.stringify({ ts: Date.now() - lib.CACHE_TTL - 1, data: { size: 2 } })
    );
    expect(lib.readCache('owner/repo')).toBeNull();
  });
});

describe('fetchRepoData', () => {
  it('fetches once and caches the result', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ size: 2048, default_branch: 'main', created_at: '2026-01-02T00:00:00Z', stargazers_count: 5 })
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = await lib.fetchRepoData('owner', 'repo');
    expect(first.data.size).toBe(2048);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const second = await lib.fetchRepoData('owner', 'repo');
    expect(second.fromCache).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('detects rate limit', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403 }));
    const res = await lib.fetchRepoData('owner', 'repo-rate');
    expect(res).toMatchObject({ data: null, rateLimited: true });
  });
});

describe('copyText', () => {
  it('uses clipboard API', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await expect(lib.copyText('git clone x')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('git clone x');
  });
});

describe('render', () => {
  it('renders panel and fills metadata from API', async () => {
    window.history.replaceState({}, '', '/pkowwww/github-extra');
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        size: 2048,
        default_branch: 'main',
        created_at: '2026-01-02T00:00:00Z',
        stargazers_count: 7,
        archived: false
      })
    });
    vi.stubGlobal('fetch', fetchMock);

    await lib.render();

    const host = document.getElementById('gh-extra-host');
    expect(host).toBeTruthy();
    const shadow = host.shadowRoot;
    expect(shadow).toBeTruthy();
    expect(shadow.textContent).toContain('pkowwww/github-extra');
    expect(shadow.textContent).toContain('2.0 MiB');
    expect(shadow.textContent).toContain('ветка main');
    expect(shadow.textContent).toContain('★ 7');

    const labels = [...shadow.querySelectorAll('button.copy')].map((b) => b.textContent);
    expect(labels).toEqual(expect.arrayContaining(['ssh', 'https', 'shallow', 'gh', 'zip', 'slug']));
  });
});
EOF

cat <<'EOF' > tests/build.test.js
import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function listZip(zipPath) {
  const out = execFileSync(
    'python3',
    ['-c', "import zipfile,sys; print('\\n'.join(zipfile.ZipFile(sys.argv[1]).namelist()))", zipPath],
    { encoding: 'utf8' }
  );
  return out.trim().split('\n').filter(Boolean);
}

describe('build', () => {
  it('produces dist/github-extra.zip with manifest.json at archive root', () => {
    execFileSync('bash', ['scripts/build.sh'], { cwd: root, stdio: 'pipe' });
    const zipPath = path.join(root, 'dist/github-extra.zip');
    expect(existsSync(zipPath)).toBe(true);
    expect(statSync(zipPath).size).toBeGreaterThan(1000);

    const names = listZip(zipPath);
    expect(names).toContain('manifest.json');
    expect(names).toContain('content.js');
    expect(names).toContain('icons/icon-128.png');
    expect(names).not.toContain('src/manifest.json');
    expect(names.some((n) => n.startsWith('icons/'))).toBe(true);
  });
});
EOF

cat <<'EOF' > .github/workflows/ci.yml
name: CI

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

permissions:
  contents: read

jobs:
  test-build:
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        node-version: [24.x]
    steps:
      - uses: actions/checkout@v4

      - name: Setup Node ${{ matrix.node-version }}
        uses: actions/setup-node@v4
        with:
          node-version: ${{ matrix.node-version }}
          check-latest: true
          cache: npm

      - name: Install dependencies
        run: npm ci

      - name: Run tests
        run: npm test

      - name: Build extension zip
        run: npm run build

      - name: Upload built zip
        uses: actions/upload-artifact@v4
        with:
          name: github-extra-zip
          path: dist/github-extra.zip
EOF

python3 - <<'PY'
import pathlib

p = pathlib.Path('src/content.js')
s = p.read_text()

s = s.replace(
    "    return window.matchMedia('(prefers-color-scheme: dark)').matches;",
    "    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);"
)

s = s.replace(
    "  function getRepoFromUrl() {\n    const parts = location.pathname.split('/').filter(Boolean);",
    "  function getRepoFromUrl(pathname = location.pathname) {\n    const parts = pathname.split('/').filter(Boolean);"
)

if '__githubExtra' not in s:
    marker = "  render();\n})();\n"
    replacement = """  render();

  if (typeof globalThis !== 'undefined') {
    globalThis.__githubExtra = {
      isDarkTheme,
      getRepoFromUrl,
      getDomDefaultBranch,
      getCurrentBranch,
      readCache,
      writeCache,
      fetchRepoData,
      copyText,
      render,
      CACHE_PREFIX,
      COLLAPSE_KEY,
      CACHE_TTL,
      SKIP
    };
  }
})();
"""
    if marker not in s:
        raise SystemExit('marker not found in content.js')
    s = s.replace(marker, replacement, 1)

p.write_text(s)
print('patched src/content.js')
PY

npm install --save-dev vitest happy-dom

npm test
npm run build

git add -A
if ! git diff --cached --quiet; then
  git commit -m "ci: add vitest tests, manifest/build checks and GitHub Actions workflow (Node 24)"
fi

if ! git remote get-url origin >/dev/null 2>&1; then
  git remote add origin "https://github.com/$(gh api user -q .login)/github-extra.git"
fi

git push -u origin main

echo "CI and tests added. Repo: https://github.com/$(gh api user -q .login)/github-extra"
