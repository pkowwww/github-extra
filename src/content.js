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

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function isDarkTheme() {
    const mode = document.documentElement.getAttribute('data-color-mode');
    if (mode === 'dark') return true;
    if (mode === 'light') return false;
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }

  function getRepoFromUrl(pathname = location.pathname) {
    const parts = pathname.split('/').filter(Boolean);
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

    const panel = el('div', 'panel');
    const head = el('div', 'head');

    const title = el('div', 'title');
    title.append(el('span', 'dot'), el('span', null, 'GH+'), el('span', 'repo', owner + '/' + repo));

    const collapseBtn = el('button', 'btn-icon', '—');
    collapseBtn.title = 'Свернуть';
    collapseBtn.onclick = () => toggleCollapsed(true);

    head.append(title, collapseBtn);

    const meta = el('div', 'meta', 'загрузка…');

    const buttons = el('div', 'buttons');

    const pill = el('button', 'collapsed hidden');
    pill.title = 'Развернуть GitHub Extra';
    pill.append(el('span', 'dot'), el('span', null, 'GH+ ' + owner + '/' + repo));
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
      const b = el('button', 'copy', label);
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

    function addOpenBtn(label, getUrl, tooltip) {
      const b = el('button', 'copy', label);
      b.title = tooltip || (typeof getUrl === 'function' ? getUrl() : getUrl);
      b.onclick = () => {
        const url = typeof getUrl === 'function' ? getUrl() : getUrl;
        window.open(url, '_blank', 'noopener');
        b.textContent = '✓';
        b.classList.add('ok');
        setTimeout(() => { b.textContent = label; b.classList.remove('ok'); }, 900);
      };
      buttons.append(b);
      return b;
    }

    const zipUrl = () => {
      const br = currentBranch || defaultBranch || 'main';
      return 'https://github.com/' + owner + '/' + repo + '/archive/refs/heads/' + br + '.zip';
    };

    addCopyBtn('ssh', 'git clone git@github.com:' + owner + '/' + repo + '.git');
    addCopyBtn('https', 'git clone https://github.com/' + owner + '/' + repo + '.git');
    addCopyBtn('shallow', 'git clone --depth 1 https://github.com/' + owner + '/' + repo + '.git');
    addCopyBtn('gh', 'gh repo clone ' + owner + '/' + repo);
    const zipBtn = addCopyBtn('zip', zipUrl);
    addOpenBtn('dl', zipUrl, 'Скачать архив текущей ветки');
    if (parts[2] === 'blob' && parts.length >= 5) {
      addCopyBtn('raw', 'https://raw.githubusercontent.com/' + owner + '/' + repo + '/' + parts[3] + '/' + parts.slice(4).join('/'));
    }
    addCopyBtn('slug', owner + '/' + repo);

    panel.append(head, meta, buttons);

    return {
      host,
      setMeta: (text) => { meta.textContent = text; },
      setDefaultBranch: (br) => {
        if (br) {
          defaultBranch = br;
          zipBtn.title = zipUrl();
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
      if (data.language) bits.push(data.language);
      if (data.license && data.license.spdx_id && data.license.spdx_id !== 'NOASSERTION') bits.push(data.license.spdx_id);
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
