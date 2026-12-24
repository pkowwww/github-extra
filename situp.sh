#!/usr/bin/env bash
set -euo pipefail

if ! command -v gh >/dev/null 2>&1; then
  echo "❌ gh CLI не установлен"
  exit 1
fi

if ! gh auth status >/dev/null 2>&1; then
  echo "❌ Сначала выполни: gh auth login"
  exit 1
fi

GITHUB_USER="$(gh api user -q .login)"
REPO_NAME="github-extra"

rm -f manifest.json content.js github-extra.zip situp.sh.bak

mkdir -p src/icons scripts dist

cat <<'EOT' > .gitignore
*.zip
*.xpi
*.crx
.DS_Store
dist/
web-ext-artifacts/
__pycache__/
EOT

cat <<EOT > LICENSE
MIT License

Copyright (c) 2026 ${GITHUB_USER}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
EOT

cat <<'EOT' > src/manifest.json
{
  "manifest_version": 3,
  "name": "GitHub Extra",
  "version": "1.1.0",
  "description": "Quick clone commands, archive links and repository stats on GitHub.",
  "icons": {
    "48": "icons/icon-48.png",
    "96": "icons/icon-96.png",
    "128": "icons/icon-128.png"
  },
  "content_scripts": [
    {
      "matches": ["https://github.com/*"],
      "js": ["content.js"],
      "run_at": "document_idle"
    }
  ],
  "host_permissions": ["https://api.github.com/*"],
  "browser_specific_settings": {
    "gecko": {
      "id": "github-extra@pkowwww",
      "strict_min_version": "128.0",
      "data_collection_permissions": {
        "required": ["none"]
      }
    }
  }
}
EOT

cat <<'EOT' > src/content.js
(() => {
  const CACHE_PREFIX = 'gh-extra:v1:';
  const COLLAPSE_KEY = 'gh-extra:collapsed';
  const CACHE_TTL = 30 * 60 * 1000;

  const SKIP = new Set([
    'settings', 'notifications', 'marketplace', 'explore', 'orgs',
    'sponsors', 'apps', 'features', 'pulls', 'issues', 'codespaces',
    'search', 'new', 'topics', 'collections', 'trending', 'events',
    'login', 'signup', 'account', 'billing', 'copilot', 'enterprise',
    'team', 'dashboard', 'stars', 'watching', 'about', 'pricing',
    'contact', 'security', 'customer-stories', 'readme'
  ]);

  let renderToken = 0;

  function isDarkTheme() {
    const mode = document.documentElement.getAttribute('data-color-mode');
    if (mode === 'dark') return true;
    if (mode === 'light') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function getRepoFromUrl() {
    const parts = location.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    const [owner, repo] = parts;
    if (SKIP.has(owner.toLowerCase())) return null;
    if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) return null;
    return { owner, repo: repo.replace(/\.git$/, ''), parts };
  }

  function getDomDefaultBranch() {
    const meta = document.querySelector('meta[name="octolytics-dimension-repository_default_branch"]');
    if (meta && meta.content) return meta.content;
    const refBtn = document.querySelector('.ref-selector-button-text, [data-hotkey="w"] span');
    if (refBtn && refBtn.textContent && refBtn.textContent.trim()) return refBtn.textContent.trim();
    return 'main';
  }

  function getCurrentBranch(parts) {
    if (parts[2] === 'tree' && parts[3]) return decodeURIComponent(parts[3]);
    return getDomDefaultBranch();
  }

  function readCache(key) {
    try {
      const raw = localStorage.getItem(CACHE_PREFIX + key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (Date.now() - parsed.ts > CACHE_TTL) return null;
      return parsed.data;
    } catch {
      return null;
    }
  }

  function writeCache(key, data) {
    try {
      localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ ts: Date.now(), data }));
    } catch {}
  }

  async function fetchRepoData(owner, repo) {
    const key = owner + '/' + repo;
    const cached = readCache(key);
    if (cached) return { data: cached, fromCache: true };

    const res = await fetch('https://api.github.com/repos/' + key, {
      headers: { Accept: 'application/vnd.github+json' }
    });
    if (!res.ok) {
      if (res.status === 403 || res.status === 429) return { data: null, rateLimited: true };
      return { data: null };
    }
    const data = await res.json();
    writeCache(key, data);
    return { data, fromCache: false };
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.append(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch {
        return false;
      }
    }
  }

  function buildPanel(owner, repo, parts) {
    const host = document.createElement('div');
    host.id = 'gh-extra-host';
    host.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483647;';

    const shadow = host.attachShadow({ mode: 'open' });
    const dark = isDarkTheme();

    const vars = dark
      ? '--bg:#0d1117;--bg2:#161b22;--border:#30363d;--text:#e6edf3;--muted:#8b949e;--accent:#3fb950;--danger:#f85149;'
      : '--bg:#ffffff;--bg2:#f6f8fa;--border:#d0d7de;--text:#1f2328;--muted:#656d76;--accent:#1f883d;--danger:#cf222e;';

    const style = document.createElement('style');
    style.textContent = `
      :host { all: initial; }
      * { box-sizing: border-box; }
      ${vars}
      .panel {
        display:flex;flex-direction:column;gap:8px;min-width:220px;max-width:340px;
        padding:8px 10px;background:var(--bg);border:1px solid var(--border);
        border-radius:8px;color:var(--text);
        font:12px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
        box-shadow:0 8px 24px rgba(0,0,0,.25);
      }
      .head { display:flex;align-items:center;justify-content:space-between;gap:8px; }
      .title { display:flex;align-items:center;gap:6px;font-weight:600; }
      .dot { width:8px;height:8px;border-radius:50%;background:var(--accent);display:inline-block;flex:0 0 auto; }
      .repo { color:var(--muted);font-weight:400;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:190px; }
      .btn-icon {
        background:var(--bg2);border:1px solid var(--border);color:var(--text);
        border-radius:5px;cursor:pointer;padding:2px 6px;font:inherit;line-height:1;
      }
      .btn-icon:hover { border-color:var(--accent); }
      .meta { color:var(--muted);font-size:11px;display:flex;flex-wrap:wrap;gap:6px; }
      .buttons { display:flex;flex-wrap:wrap;gap:6px; }
      button.copy {
        background:var(--bg2);border:1px solid var(--border);color:var(--text);
        font:inherit;padding:3px 7px;border-radius:5px;cursor:pointer;
      }
      button.copy:hover, button.copy.ok { border-color:var(--accent);color:var(--accent); }
      .collapsed {
        display:flex;align-items:center;gap:6px;padding:5px 9px;
        background:var(--bg);border:1px solid var(--border);border-radius:999px;
        color:var(--text);font:12px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
        cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.25);
      }
      .collapsed:hover { border-color:var(--accent); }
      .hidden { display:none !important; }
    `;
    shadow.append(style);

    const panel = document.createElement('div');
    panel.className = 'panel';

    const head = document.createElement('div');
    head.className = 'head';

    const title = document.createElement('div');
    title.className = 'title';
    title.innerHTML = '<span class="dot"></span><span>GH+</span><span class="repo"></span>';
    title.querySelector('.repo').textContent = owner + '/' + repo;

    const collapseBtn = document.createElement('button');
    collapseBtn.className = 'btn-icon';
    collapseBtn.textContent = '—';
    collapseBtn.title = 'Свернуть';
    collapseBtn.onclick = () => toggleCollapsed(true);

    head.append(title, collapseBtn);

    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = 'загрузка…';

    const buttons = document.createElement('div');
    buttons.className = 'buttons';

    const pill = document.createElement('button');
    pill.className = 'collapsed hidden';
    pill.innerHTML = '<span class="dot"></span><span></span>';
    pill.querySelector('span:last-child').textContent = 'GH+ ' + owner + '/' + repo;
    pill.title = 'Развернуть GitHub Extra';
    pill.onclick = () => toggleCollapsed(false);

    function toggleCollapsed(state) {
      try { localStorage.setItem(COLLAPSE_KEY, state ? '1' : '0'); } catch {}
      pill.classList.toggle('hidden', !state);
      panel.classList.toggle('hidden', state);
    }

    let collapsedInitial = false;
    try { collapsedInitial = localStorage.getItem(COLLAPSE_KEY) === '1'; } catch {}
    shadow.append(panel, pill);
    if (collapsedInitial) toggleCollapsed(true);

    let defaultBranch = getDomDefaultBranch();
    const currentBranch = getCurrentBranch(parts);

    function addCopyBtn(label, getValue) {
      const b = document.createElement('button');
      b.className = 'copy';
      b.textContent = label;
      b.title = typeof getValue === 'function' ? getValue() : getValue;
      b.onclick = async () => {
        const val = typeof getValue === 'function' ? getValue() : getValue;
        const ok = await copyText(val);
        b.textContent = ok ? '✓' : 'ошибка';
        b.classList.toggle('ok', ok);
        setTimeout(() => { b.textContent = label; b.classList.remove('ok'); }, 900);
      };
      buttons.append(b);
      return b;
    }

    addCopyBtn('ssh', 'git clone git@github.com:' + owner + '/' + repo + '.git');
    addCopyBtn('https', 'git clone https://github.com/' + owner + '/' + repo + '.git');
    addCopyBtn('shallow', 'git clone --depth 1 https://github.com/' + owner + '/' + repo + '.git');
    addCopyBtn('gh', 'gh repo clone ' + owner + '/' + repo);
    const zipBtn = addCopyBtn('zip', () => {
      const br = currentBranch || defaultBranch || 'main';
      return 'https://github.com/' + owner + '/' + repo + '/archive/refs/heads/' + br + '.zip';
    });
    addCopyBtn('slug', owner + '/' + repo);

    panel.append(head, meta, buttons);

    return {
      host,
      setMeta: (text) => { meta.textContent = text; },
      setDefaultBranch: (br) => {
        if (br) {
          defaultBranch = br;
          zipBtn.title = 'https://github.com/' + owner + '/' + repo + '/archive/refs/heads/' + br + '.zip';
        }
      }
    };
  }

  async function render() {
    const token = ++renderToken;
    document.getElementById('gh-extra-host')?.remove();

    const info = getRepoFromUrl();
    if (!info) return;

    const { owner, repo, parts } = info;
    const ui = buildPanel(owner, repo, parts);
    const branch = getCurrentBranch(parts);
    ui.setMeta('ветка ' + branch);
    document.body.append(ui.host);

    try {
      const { data, rateLimited } = await fetchRepoData(owner, repo);
      if (token !== renderToken) return;

      if (!data) {
        ui.setMeta(rateLimited ? 'API лимит исчерпан' : 'ветка ' + branch);
        return;
      }

      ui.setDefaultBranch(data.default_branch);

      const bits = [];
      if (typeof data.size === 'number') bits.push((data.size / 1024).toFixed(1) + ' MiB');
      if (data.default_branch) bits.push('ветка ' + data.default_branch);
      if (data.created_at) bits.push('создан ' + data.created_at.slice(0, 10));
      if (typeof data.stargazers_count === 'number') bits.push('★ ' + data.stargazers_count);
      if (data.archived) bits.push('ARCHIVED');

      ui.setMeta(bits.join(' · '));
    } catch {
      if (token === renderToken) ui.setMeta('ветка ' + branch);
    }
  }

  document.addEventListener('turbo:load', render);
  document.addEventListener('turbo:render', render);
  window.addEventListener('popstate', render);
  render();
})();
EOT

cat <<'EOT' > scripts/make_icons.py
#!/usr/bin/env python3
import os, struct, zlib

def png_chunk(ctype, data):
    return struct.pack('>I', len(data)) + ctype + data + struct.pack('>I', zlib.crc32(ctype + data) & 0xffffffff)

def write_png(path, width, height, rgba):
    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        raw.extend(rgba[y * stride:(y + 1) * stride])
    ihdr = struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)
    png = b'\x89PNG\r\n\x1a\n' + png_chunk(b'IHDR', ihdr) + png_chunk(b'IDAT', zlib.compress(bytes(raw), 9)) + png_chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(png)

def draw_icon(size, out_path):
    ss = 4
    W = size * ss
    bg = (13, 17, 23, 255)
    border = (63, 185, 80, 255)
    glyph = (63, 185, 80, 255)

    def in_rounded_rect(x, y, margin, radius):
        x0, y0 = margin, margin
        x1, y1 = W - margin, W - margin
        if x < x0 or y < y0 or x >= x1 or y >= y1:
            return False
        cx = min(max(x, x0 + radius), x1 - radius)
        cy = min(max(y, y0 + radius), y1 - radius)
        return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2

    def dist_seg(px, py, ax, ay, bx, by):
        dx, dy = bx - ax, by - ay
        if dx == 0 and dy == 0:
            return ((px - ax) ** 2 + (py - ay) ** 2) ** 0.5
        t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)
        t = max(0.0, min(1.0, t))
        cx, cy = ax + t * dx, ay + t * dy
        return ((px - cx) ** 2 + (py - cy) ** 2) ** 0.5

    border_w = W * 0.045
    stroke_w = W * 0.055
    g1 = (W * 0.27, W * 0.28, W * 0.50, W * 0.50)
    g2 = (W * 0.50, W * 0.50, W * 0.27, W * 0.72)
    g3 = (W * 0.58, W * 0.72, W * 0.74, W * 0.72)

    big = bytearray(W * W * 4)
    margin = W * 0.02
    radius = W * 0.22

    for y in range(W):
        for x in range(W):
            px, py = x + 0.5, y + 0.5
            c = (0, 0, 0, 0)
            if in_rounded_rect(px, py, margin, radius):
                c = bg
                inner_m = margin + border_w
                if not in_rounded_rect(px, py, inner_m, max(1.0, radius - border_w)):
                    c = border
                d = min(
                    dist_seg(px, py, *g1),
                    dist_seg(px, py, *g2),
                    dist_seg(px, py, *g3),
                )
                if d <= stroke_w:
                    c = glyph
            idx = (y * W + x) * 4
            big[idx:idx + 4] = bytes(c)

    out = bytearray(size * size * 4)
    for y in range(size):
        for x in range(size):
            r = g = b = a = 0
            for dy in range(ss):
                for dx in range(ss):
                    i = ((y * ss + dy) * W + (x * ss + dx)) * 4
                    r += big[i]; g += big[i + 1]; b += big[i + 2]; a += big[i + 3]
            n = ss * ss
            oi = (y * size + x) * 4
            out[oi:oi + 4] = bytes((r // n, g // n, b // n, a // n))

    write_png(out_path, size, size, out)

if __name__ == '__main__':
    base = os.path.join(os.path.dirname(__file__), '..', 'src', 'icons')
    os.makedirs(base, exist_ok=True)
    for s in (48, 96, 128):
        draw_icon(s, os.path.join(base, f'icon-{s}.png'))
    print('Icons generated.')
EOT

cat <<'EOT' > scripts/build.sh
#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p dist
rm -f dist/github-extra.zip
if command -v zip >/dev/null 2>&1; then
  (cd src && zip -r -q ../dist/github-extra.zip . -x '*.DS_Store' '__MACOSX/*')
elif command -v 7z >/dev/null 2>&1; then
  (cd src && 7z a -tzip ../dist/github-extra.zip . >/dev/null)
else
  echo "Нужен zip или 7z" >&2
  exit 1
fi
echo "Собрано: dist/github-extra.zip ($(du -h dist/github-extra.zip | cut -f1))"
if command -v unzip >/dev/null 2>&1; then
  unzip -l dist/github-extra.zip
fi
EOT

cat <<'EOT' > README.md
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
EOT

chmod +x scripts/build.sh scripts/make_icons.py

python3 scripts/make_icons.py
./scripts/build.sh

if [ ! -d .git ]; then
git init
git branch -M main
fi

git add -A
if ! git diff --cached --quiet; then
git commit -m "feat: v1.1.0 expanded GitHub Extra (shadow DOM, caching, icons, build tooling)"
fi

if gh repo view "GITHUBUSER/GITHUBU​SER/{REPO_NAME}" >/dev/null 2>&1; then
if ! git remote get-url origin >/dev/null 2>&1; then
git remote add origin "https://github.com/${GITHUB_USER}/${REPO_NAME}.git"
fi
git push -u origin main
else
gh repo create "${REPO_NAME}"
--public
--source=.
--remote=origin
--push
--description "Lightweight GitHub repo helper: quick clone commands, archive links & stats (Firefox MV3)"
fi

gh repo edit "GITHUBUSER/GITHUBU​SER/{REPO_NAME}"
--add-topic firefox,firefox-extension,github,productivity,mv3,webextension 2>/dev/null || true

echo
echo "✅ Готово!"
echo "Repo: https://github.com/${GITHUB_USER}/${REPO_NAME}"
echo "Zip: $(pwd)/dist/github-extra.zip"
