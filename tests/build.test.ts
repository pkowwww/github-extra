import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function listZip(zipPath: string): string[] {
  const out = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' });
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
    expect(names).toContain('popup.html');
    expect(names).toContain('popup.js');
    expect(names).toContain('icons/icon-128.png');
    expect(names).not.toContain('src/manifest.json');
    expect(names.some((n) => n.startsWith('icons/'))).toBe(true);
  });

  it('produces a debug zip with -debug version suffix', () => {
    execFileSync('bash', ['scripts/build.sh', 'debug'], { cwd: root, stdio: 'pipe' });
    const zipPath = path.join(root, 'dist/github-extra-debug.zip');
    expect(existsSync(zipPath)).toBe(true);

    const names = listZip(zipPath);
    expect(names).toContain('manifest.json');
    expect(names).toContain('content.js');
    expect(names).toContain('popup.html');
    expect(names).toContain('popup.js');

    const normal = JSON.parse(readFileSync(path.join(root, 'src/manifest.json'), 'utf8'));
    const debugManifest = JSON.parse(
      execFileSync('unzip', ['-p', zipPath, 'manifest.json'], { encoding: 'utf8' })
    );
    expect(debugManifest.version).toBe(`${normal.version}-debug`);
  });
});
