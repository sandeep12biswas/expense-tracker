// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../..');

function build(outDir: string, env: Record<string, string>) {
  const result = spawnSync('npx', ['vite', 'build', '--outDir', outDir], {
    cwd: ROOT,
    env: { ...process.env, ...env },
    encoding: 'utf8',
  });
  expect(result.status, result.stderr).toBe(0);
  const assets = join(ROOT, outDir, 'assets');
  return readdirSync(assets)
    .filter((f) => f.endsWith('.js'))
    .map((f) => readFileSync(join(assets, f), 'utf8'))
    .join('\n');
}

// US-010: the component gallery exists only for the screenshot tests.
describe('component gallery build flag', () => {
  it('a production build leaves the gallery out; VITE_GALLERY=true puts it in', () => {
    const prod = build('node_modules/.tmp/build-prod', { VITE_GALLERY: '' });
    // The gallery's code (its specimens and sample copy) must not ship.
    expect(prod.includes('data-specimen')).toBe(false);
    expect(prod.includes('Undo import')).toBe(false);
    const gallery = build('node_modules/.tmp/build-gallery', { VITE_GALLERY: 'true' });
    expect(gallery.includes('data-specimen')).toBe(true);
  }, 120_000);
});
