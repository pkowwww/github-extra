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

  it('requests no elevated host permissions (api.github.com is CORS-open)', () => {
    expect(manifest.host_permissions).toBeUndefined();
  });

  it('exposes toolbar popup and only local storage permission', () => {
    expect(manifest.action?.default_popup).toBe('popup.html');
    expect(manifest.permissions).toEqual(['storage']);
  });
});
