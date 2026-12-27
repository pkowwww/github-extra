(() => {
  const CACHE_PREFIX = 'gh-extra:v1:';
  const COLLAPSE_KEY = 'gh-extra:collapsed';
  const SETTINGS_KEY = 'settings';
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

  function normalizeSettings(raw?: Partial<Settings> | null): Settings {
    return {
      clone: raw?.clone !== false,
      archive: raw?.archive !== false,
      raw: raw?.raw !== false,
      slug: raw?.slug !== false,
      stats: raw?.stats !== false
    };
  }

  async function loadSettings(): Promise<Settings> {
    const api = (globalThis as any).browser ?? (globalThis as any).chrome;
    const storage = api?.storage?.local;
    if (!storage) return { ...DEFAULT_SETTINGS };
    try {
      const res = await storage.get(SETTINGS_KEY);
      return normalizeSettings(res?.[SETTINGS_KEY]);
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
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

  function buildPanel(owner: string, repo: string, parts: string[], settings: Settings) {
    const host = document.createElement('div');
    host.id = 'gh-extra-host';
    host.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483647;';

    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      :host { all: initial; }
      * { box-sizing: border-box; }
      .panel {
        display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:6px 10px;
        max-width:calc(100vw - 32px);background:#111;border:1px solid #3a3a3a;
        color:#c4c4c4;font:12px monospace;
      }
      .buttons { display:flex;flex-wrap:wrap;gap:8px;align-items:center; }
      .meta { color:#c4c4c4; }
      button.copy, .btn-icon {
        background:#181818;border:1px solid #3a3a3a;color:#f2f2f2;
        font:inherit;cursor:pointer;
      }
      .collapsed {
        display:flex;align-items:center;gap:8px;padding:6px 10px;
        background:#111;border:1px solid #3a3a3a;color:#c4c4c4;
        font:12px monospace;cursor:pointer;
      }
      .hidden { display:none !important; }
    `;
    shadow.append(style);

    const panel = el('div', 'panel');
    const meta = el('div', 'meta', 'loading…');
    const buttons = el('div', 'buttons');

    const collapseBtn = el('button', 'btn-icon', '—');
    collapseBtn.type = 'button';
    collapseBtn.title = 'Collapse';
    collapseBtn.onclick = () => toggleCollapsed(true);

    const groupNodes: Record<SettingsGroup, HTMLElement[]> = {
      clone: [],
      archive: [],
      raw: [],
      slug: []
    };

    const pill = el('button', 'collapsed hidden');
    pill.type = 'button';
    pill.title = 'Expand GitHub Extra';
    pill.append(el('span', null, 'GH+ ' + owner + '/' + repo));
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
        b.textContent = ok ? 'copied' : 'error';
        setTimeout(() => { b.textContent = label; }, 900);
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
        b.textContent = 'opened';
        setTimeout(() => { b.textContent = label; }, 900);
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
    addOpenBtn('dl', zipUrl, 'Download archive of current branch', 'archive');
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
    panel.append(buttons, meta, collapseBtn);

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

    const settings = await loadSettings();
    if (token !== renderToken) return;

    const { owner, repo, parts } = info;
    const ui = buildPanel(owner, repo, parts, settings);
    const branch = getCurrentBranch(parts);
    ui.setMeta('branch ' + branch);
    document.body.append(ui.host);

    try {
      const { data, rateLimited } = await fetchRepoData(owner, repo);
      if (token !== renderToken) return;

      if (!data) {
        ui.setMeta(rateLimited ? 'API rate limit exceeded' : 'branch ' + branch);
        return;
      }

      ui.setDefaultBranch(data.default_branch || '');

      const bits: string[] = [];
      if (typeof data.size === 'number') bits.push((data.size / 1024).toFixed(1) + ' MiB');
      if (data.default_branch) bits.push('branch ' + data.default_branch);
      if (data.language) bits.push(data.language);
      if (data.license && data.license.spdx_id && data.license.spdx_id !== 'NOASSERTION') bits.push(data.license.spdx_id);
      if (data.created_at) bits.push('created ' + data.created_at.slice(0, 10));
      if (typeof data.stargazers_count === 'number') bits.push('★ ' + data.stargazers_count);
      if (data.archived) bits.push('ARCHIVED');

      ui.setMeta(bits.join(' · '));
    } catch {
      if (token === renderToken) ui.setMeta('branch ' + branch);
    }
  }

  document.addEventListener('turbo:load', render);
  document.addEventListener('turbo:render', render);
  window.addEventListener('popstate', render);
  const extensionApi = (globalThis as any).browser ?? (globalThis as any).chrome;
  extensionApi?.storage?.onChanged?.addListener((changes: Record<string, any>, area: string) => {
    if (area === 'local' && changes[SETTINGS_KEY]) render();
  });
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
      loadSettings,
      normalizeSettings,
      CACHE_PREFIX,
      COLLAPSE_KEY,
      SETTINGS_KEY,
      CACHE_TTL,
      SKIP
    };
  }
})();
