import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

let lib: any;

beforeAll(async () => {
  await import('../src/content');
  lib = (globalThis as any).__githubExtra;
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

  it('uses blob path when present', () => {
    expect(lib.getCurrentBranch(['owner', 'repo', 'blob', 'dev', 'file.txt'])).toBe('dev');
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
    window.matchMedia = vi.fn(() => ({ matches: true })) as any;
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

  it('falls back to stale cache when rate limited', async () => {
    localStorage.setItem(
      lib.CACHE_PREFIX + 'owner/stale',
      JSON.stringify({ ts: Date.now() - lib.CACHE_TTL - 1, data: { size: 4 } })
    );
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 429 }));
    const res = await lib.fetchRepoData('owner', 'stale');
    expect(res).toMatchObject({ data: { size: 4 }, fromCache: true, stale: true });
  });
});

describe('settings', () => {
  it('uses defaults without extension storage', async () => {
    await expect(lib.loadSettings()).resolves.toEqual({ clone: true, archive: true, raw: true, slug: true, stats: true });
  });

  it('loads values from extension storage', async () => {
    const get = vi.fn().mockResolvedValue({ settings: { clone: false, stats: false } });
    vi.stubGlobal('browser', { storage: { local: { get } } });
    await expect(lib.loadSettings()).resolves.toEqual({ clone: false, archive: true, raw: true, slug: true, stats: false });
    expect(get).toHaveBeenCalledWith('settings');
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
    const shadow = host!.shadowRoot!;
    expect(shadow).toBeTruthy();
    expect(shadow.textContent).toContain('pkowwww/github-extra');
    expect(shadow.textContent).toContain('2.0 MiB');
    expect(shadow.textContent).toContain('branch main');
    expect(shadow.textContent).toContain('★ 7');

    const labels = [...shadow.querySelectorAll('button.copy')].map((b) => b.textContent);
    expect(labels).toEqual(expect.arrayContaining(['ssh', 'https', 'shallow', 'gh', 'zip', 'slug']));
  });

  it('applies saved settings to the panel', async () => {
    vi.stubGlobal('browser', {
      storage: {
        local: {
          get: vi.fn().mockResolvedValue({ settings: { clone: false, archive: true, raw: true, slug: false, stats: false } })
        }
      }
    });
    window.history.replaceState({}, '', '/pkowwww/github-extra');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ size: 2048, default_branch: 'main' })
    }));

    await lib.render();

    const shadow = document.getElementById('gh-extra-host')!.shadowRoot!;
    const visible = [...shadow.querySelectorAll('button.copy')]
      .filter((b) => !b.classList.contains('hidden'))
      .map((b) => b.textContent);
    expect(visible).toEqual(expect.arrayContaining(['zip', 'dl']));
    expect(visible).not.toContain('ssh');
    expect(visible).not.toContain('slug');
    expect(shadow.querySelector('.meta')!.classList.contains('hidden')).toBe(true);
  });

  it('uses compact 1.0.0 dark panel visuals', async () => {
    window.history.replaceState({}, '', '/pkowwww/github-extra');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));

    await lib.render();

    const shadow = document.getElementById('gh-extra-host')!.shadowRoot!;
    const style = shadow.querySelector('style')!.textContent || '';
    expect(style).toContain('background:#111');
    expect(style).toContain('border:1px solid #3a3a3a');
    expect(style).toContain('font:12px monospace');
    expect(style).toContain('background:#181818');
    expect(style).toContain('color:#f2f2f2');
    expect(shadow.querySelector('.head')).toBeNull();
  });

  it('builds zip archive URL from blob branch', async () => {
    window.history.replaceState({}, '', '/owner/repo/blob/dev/src/file.ts');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ default_branch: 'main' })
    }));

    await lib.render();

    const shadow = document.getElementById('gh-extra-host')!.shadowRoot!;
    const zip = [...shadow.querySelectorAll('button.copy')].find((b) => b.textContent === 'zip');
    expect(zip?.getAttribute('title')).toBe('https://github.com/owner/repo/archive/refs/heads/dev.zip');
  });
});
