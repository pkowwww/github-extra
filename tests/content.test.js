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
