(() => {
  const CACHE_PREFIX = 'gh-extra:v1:';
  const COLLAPSE_KEY = 'gh-extra:collapsed';
  const SETTINGS_KEY = 'gh-extra:settings';
  const CACHE_TTL = 30 * 60 * 1000;

  interface RepoInfo {
    owner: string;
    repo: string;
    parts: string[];
  }

  interface RepoData {
    size?: number;
    default_branch?: string;
    language?: string | null;
    license?: { spdx_id?: string | null } | null;
    created_at?: string;
    stargazers_count?: number;
    archived?: boolean;
  }

  interface FetchResult {
    data: RepoData | null;
    fromCache?: boolean;
    stale?: boolean;
    rateLimited?: boolean;
  }

  type SettingsGroup = 'clone' | 'archive' | 'raw' | 'slug';

  interface Settings {
    clone: boolean;
    archive: boolean;
    raw: boolean;
    slug: boolean;
    stats: boolean;
  }

  const DEFAULT_SETTINGS: Settings = {
    clone: true,
    archive: true,
    raw: true,
    slug: true,
    stats: true
  };

  const SKIP = new Set([
    'settings', 'notifications', 'marketplace', 'explore', 'orgs',
    'sponsors', 'apps', 'features', 'pulls', 'issues', 'codespaces',
    'search', 'new', 'topics', 'collections', 'trending', 'events',
    'login', 'signup', 'account', 'billing', 'copilot', 'enterprise',
    'team', 'dashboard', 'stars', 'watching', 'about', 'pricing',
    'contact', 'security', 'customer-stories', 'readme'
  ]);

  let renderToken = 0;

  function el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className?: string | null,
    text?: string
  ): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function isDarkTheme(): boolean {
    const mode = document.documentElement.getAttribute('data-color-mode');
    if (mode === 'dark') return true;
    if (mode === 'light') return false;
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }

  function getRepoFromUrl(pathname = location.pathname): RepoInfo | null {
    const parts = pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    const [owner, repo] = parts;
    if (SKIP.has(owner.toLowerCase())) return null;
    if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) return null;
    return { owner, repo: repo.replace(/\.git$/, ''), parts };
  }

  function getDomDefaultBranch(): string {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="octolytics-dimension-repository_default_branch"]');
    if (meta && meta.content) return meta.content;
    const refBtn = document.querySelector<HTMLElement>('.ref-selector-button-text, [data-hotkey="w"] span');
    if (refBtn && refBtn.textContent && refBtn.textContent.trim()) return refBtn.textContent.trim();
    return 'main';
  }

  function getCurrentBranch(parts: string[]): string {
    if ((parts[2] === 'tree' || parts[2] === 'blob') && parts[3]) return decodeURIComponent(parts[3]);
    return getDomDefaultBranch();
  }

  function readSettings(): Settings {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw) as Partial<Settings>;
      return {
        clone: parsed.clone !== false,
        archive: parsed.archive !== false,
        raw: parsed.raw !== false,
        slug: parsed.slug !== false,
        stats: parsed.stats !== false
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function writeSettings(settings: Settings): void {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {}
  }

  function readCache(key: string, allowStale = false): RepoData | null {
    try {
      const raw = localStorage.getItem(CACHE_PREFIX + key);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { ts?: number; data?: RepoData };
      if (typeof parsed.ts !== 'number' || !parsed.data) return null;
      if (!allowStale && Date.now() - parsed.ts > CACHE_TTL) return null;
      return parsed.data;
    } catch {
      return null;
    }
  }

  function writeCache(key: string, data: RepoData): void {
    try {
      localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ ts: Date.now(), data }));
    } catch {}
  }

  async function fetchRepoData(owner: string, repo: string): Promise<FetchResult> {
    const key = owner + '/' + repo;
    const cached = readCache(key);
    if (cached) return { data: cached, fromCache: true };
    const stale = readCache(key, true);

    try {
      const res = await fetch('https://api.github.com/repos/' + key, {
        headers: { Accept: 'application/vnd.github+json' }
      });
      if (!res.ok) {
        if (stale) return { data: stale, fromCache: true, stale: true };
        if (res.status === 403 || res.status === 429) return { data: null, rateLimited: true };
        return { data: null };
      }
      const data = (await res.json()) as RepoData;
      writeCache(key, data);
      return { data, fromCache: false };
    } catch (err) {
      if (stale) return { data: stale, fromCache: true, stale: true };
      throw err;
    }
  }

  async function copyText(text: string): Promise<boolean> {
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

  function buildPanel(owner: string, repo: string, parts: string[]) {
    const host = document.createElement('div');
    host.id = 'gh-extra-host';
    host.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483647;';

    const shadow = host.attachShadow({ mode: 'open' });
    const dark = isDarkTheme();
    const settings = readSettings();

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
      .title { display:flex;align-items:center;gap:6px;font-weight:600;min-width:0; }
      .dot { width:8px;height:8px;border-radius:50%;background:var(--accent);display:inline-block;flex:0 0 auto; }
      .repo { color:var(--muted);font-weight:400;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:170px; }
      .head-actions { display:flex;gap:4px;align-items:center;flex:0 0 auto; }
      .btn-icon {
        background:var(--bg2);border:1px solid var(--border);color:var(--text);
        border-radius:5px;cursor:pointer;padding:2px 6px;font:inherit;line-height:1;
      }
      .btn-icon:hover { border-color:var(--accent); }
      .settings { display:flex;flex-direction:column;gap:4px;padding-top:6px;border-top:1px solid var(--border); }
      .setting { display:flex;align-items:center;gap:6px;cursor:pointer;color:var(--text); }
      .setting input { accent-color:var(--accent);margin:0; }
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

    const actions = el('div', 'head-actions');
    const collapseBtn = el('button', 'btn-icon', '—');
    collapseBtn.type = 'button';
    collapseBtn.title = 'Свернуть';
    collapseBtn.onclick = () => toggleCollapsed(true);

    const settingsBtn = el('button', 'btn-icon', '⚙');
    settingsBtn.type = 'button';
    settingsBtn.title = 'Настройки';
    settingsBtn.setAttribute('aria-expanded', 'false');

    actions.append(settingsBtn, collapseBtn);
    head.append(title, actions);

    const settingsBox = el('div', 'settings hidden');
    const meta = el('div', 'meta', 'загрузка…');
    const buttons = el('div', 'buttons');

    const groupNodes: Record<SettingsGroup, HTMLElement[]> = {
      clone: [],
      archive: [],
      raw: [],
      slug: []
    };

    settingsBtn.onclick = () => {
      const open = !settingsBox.classList.toggle('hidden');
      settingsBtn.setAttribute('aria-expanded', String(open));
    };

    const optionDefs: Array<[keyof Settings, string]> = [
      ['clone', 'Клонирование'],
      ['archive', 'Архив'],
      ['raw', 'raw (файлы)'],
      ['slug', 'slug'],
      ['stats', 'Статистика']
    ];
    for (const [key, labelText] of optionDefs) {
      const label = el('label', 'setting');
      const input = el('input');
      input.type = 'checkbox';
      input.checked = settings[key];
      input.onchange = () => {
        settings[key] = input.checked;
        writeSettings(settings);
        applySettings();
      };
      label.append(input, el('span', null, labelText));
      settingsBox.append(label);
    }

    const pill = el('button', 'collapsed hidden');
    pill.type = 'button';
    pill.title = 'Развернуть GitHub Extra';
    pill.append(el('span', 'dot'), el('span', null, 'GH+ ' + owner + '/' + repo));
    pill.onclick = () => toggleCollapsed(false);

    function toggleCollapsed(state: boolean) {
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

    function addCopyBtn(label: string, getValue: string | (() => string), group: SettingsGroup) {
      const b = el('button', 'copy', label);
      b.type = 'button';
      b.title = typeof getValue === 'function' ? getValue() : getValue;
      b.onclick = async () => {
        const val = typeof getValue === 'function' ? getValue() : getValue;
        const ok = await copyText(val);
        b.textContent = ok ? '✓' : 'ошибка';
        b.classList.toggle('ok', ok);
        setTimeout(() => { b.textContent = label; b.classList.remove('ok'); }, 900);
      };
      buttons.append(b);
      groupNodes[group].push(b);
      return b;
    }

    function addOpenBtn(
      label: string,
      getUrl: string | (() => string),
      tooltip: string,
      group: SettingsGroup
    ) {
      const b = el('button', 'copy', label);
      b.type = 'button';
      b.title = tooltip || (typeof getUrl === 'function' ? getUrl() : getUrl);
      b.onclick = () => {
        const url = typeof getUrl === 'function' ? getUrl() : getUrl;
        window.open(url, '_blank', 'noopener');
        b.textContent = '✓';
        b.classList.add('ok');
        setTimeout(() => { b.textContent = label; b.classList.remove('ok'); }, 900);
      };
      buttons.append(b);
      groupNodes[group].push(b);
      return b;
    }

    const zipUrl = () => {
      const br = currentBranch || defaultBranch || 'main';
      return 'https://github.com/' + owner + '/' + repo + '/archive/refs/heads/' + br + '.zip';
    };

    addCopyBtn('ssh', 'git clone git@github.com:' + owner + '/' + repo + '.git', 'clone');
    addCopyBtn('https', 'git clone https://github.com/' + owner + '/' + repo + '.git', 'clone');
    addCopyBtn('shallow', 'git clone --depth 1 https://github.com/' + owner + '/' + repo + '.git', 'clone');
    addCopyBtn('gh', 'gh repo clone ' + owner + '/' + repo, 'clone');
    const zipBtn = addCopyBtn('zip', zipUrl, 'archive');
    addOpenBtn('dl', zipUrl, 'Скачать архив текущей ветки', 'archive');
    if (parts[2] === 'blob' && parts.length >= 5) {
      addCopyBtn('raw', 'https://raw.githubusercontent.com/' + owner + '/' + repo + '/' + parts[3] + '/' + parts.slice(4).join('/'), 'raw');
    }
    addCopyBtn('slug', owner + '/' + repo, 'slug');

    function applySettings() {
      for (const group of Object.keys(groupNodes) as SettingsGroup[]) {
        const visible = settings[group];
        for (const node of groupNodes[group]) node.classList.toggle('hidden', !visible);
      }
      meta.classList.toggle('hidden', !settings.stats);
      const anyVisible = (Object.keys(groupNodes) as SettingsGroup[])
        .some((group) => settings[group] && groupNodes[group].length > 0);
      buttons.classList.toggle('hidden', !anyVisible);
    }

    applySettings();
    panel.append(head, settingsBox, meta, buttons);

    return {
      host,
      setMeta: (text: string) => { meta.textContent = text; },
      setDefaultBranch: (br: string) => {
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

      ui.setDefaultBranch(data.default_branch || '');

      const bits: string[] = [];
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
    (globalThis as any).__githubExtra = {
      isDarkTheme,
      getRepoFromUrl,
      getDomDefaultBranch,
      getCurrentBranch,
      readCache,
      writeCache,
      fetchRepoData,
      copyText,
      render,
      readSettings,
      writeSettings,
      CACHE_PREFIX,
      COLLAPSE_KEY,
      SETTINGS_KEY,
      CACHE_TTL,
      SKIP
    };
  }
})();
