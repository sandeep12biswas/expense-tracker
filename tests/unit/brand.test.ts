// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import defaultBrand from '../../src/brand/brand.config';
import indigo from '../../src/brand/examples/indigo.config';
import type { Brand } from '../../src/brand/types';
import { buildManifest } from '../../src/pwa/manifest';
import { palettes } from '../../src/styles/tokenSheet';
import { SECRET_PATTERNS } from '../../scripts/check-static.mjs';
import {
  brandConfigPath,
  brandCss,
  brandHtml,
  brandPlugin,
  clientBrand,
  loadBrand,
  REQUIRED_ASSETS,
  validateBrand,
} from '../../vite-plugins/brand';
import { readTokensCss } from './tokenCss';

const ROOT = resolve(__dirname, '../..');
const tokensCss = readTokensCss();
const LOW_CONTRAST = 'tests/fixtures/brand/low-contrast.config.ts';

describe('brand config drives name, title, manifest and icons (US-007 AC1)', () => {
  it('the manifest takes name, short_name, colours and icons from the brand', () => {
    const manifest = buildManifest(defaultBrand);
    expect(manifest.name).toBe('Family Expense Tracker');
    expect(manifest.short_name).toBe('Family Expenses');
    expect(manifest.theme_color).toBe(defaultBrand.themeColor);
    expect(manifest.background_color).toBe(defaultBrand.backgroundColor);
    for (const icon of manifest.icons ?? []) {
      expect(existsSync(join(ROOT, defaultBrand.assetsDir, icon.src)), icon.src).toBe(true);
    }
  });

  it('index.html uses placeholders only, filled from the brand', () => {
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    expect(html).not.toContain('Family Expense Tracker');
    const filled = brandHtml(html, indigo);
    expect(filled).toContain('<title>Household Ledger</title>');
    expect(filled).toContain('<meta name="theme-color" content="#4338ca" />');
    expect(filled).toContain('name="apple-mobile-web-app-title" content="Ledger"');
    expect(filled).not.toMatch(/%BRAND_/);
  });

  it('escapes brand text in HTML and rejects unknown placeholders', () => {
    const brand = { ...indigo, name: 'A & B <Co>' };
    expect(brandHtml('<title>%BRAND_NAME%</title>', brand)).toBe(
      '<title>A &amp; B &lt;Co&gt;</title>',
    );
    expect(() => brandHtml('%BRAND_LOGO%', brand)).toThrow(/Unknown placeholder %BRAND_LOGO%/);
  });

  it('serves the brand assets folder as the site root (favicon, icons, logo)', () => {
    const config = brandPlugin(indigo).config as () => { publicDir: string };
    expect(config().publicDir).toBe(resolve(ROOT, indigo.assetsDir));
  });

  it('exposes only what the app needs to the client', () => {
    expect(clientBrand(defaultBrand)).toEqual({
      id: 'default',
      name: 'Family Expense Tracker',
      shortName: 'Family Expenses',
      description: defaultBrand.description,
      logo: 'icon.svg',
    });
  });

  it('generates token overrides for light, dark and the system dark preference', () => {
    const css = brandCss(indigo);
    expect(css).toMatch(/:root \{[^}]*--accent: #4338ca;[^}]*--font-sans: 'IBM Plex Sans'/);
    expect(css).toMatch(/:root\[data-theme='dark'\] \{[^}]*--accent: #a5b4fc;/);
    expect(css).toMatch(
      /@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme='light'\]\) \{[^}]*--accent: #a5b4fc;/,
    );
  });

  it('every palette key is a real design token', () => {
    const known = new Set(Object.keys(palettes(tokensCss).light));
    for (const brand of [defaultBrand, indigo]) {
      const keys = [...Object.keys(brand.palette.light), ...Object.keys(brand.palette.dark)];
      expect(
        keys.filter((k) => !known.has(k)),
        brand.id,
      ).toEqual([]);
    }
  });
});

describe('selecting a brand at build time (US-007 AC2)', () => {
  it('resolves BRAND to a config file', () => {
    expect(brandConfigPath(undefined, ROOT)).toBe(join(ROOT, 'src/brand/brand.config.ts'));
    expect(brandConfigPath('default', ROOT)).toBe(join(ROOT, 'src/brand/brand.config.ts'));
    expect(brandConfigPath('indigo', ROOT)).toBe(join(ROOT, 'src/brand/examples/indigo.config.ts'));
    expect(brandConfigPath(LOW_CONTRAST, ROOT)).toBe(join(ROOT, LOW_CONTRAST));
  });

  it('loads the example brand by name, and rejects unknown brands', async () => {
    expect((await loadBrand('indigo', ROOT)).name).toBe('Household Ledger');
    expect((await loadBrand(undefined, ROOT)).id).toBe('default');
    await expect(loadBrand('nope', ROOT)).rejects.toThrow(/Unknown brand "nope"/);
  });

  it('each shipped brand passes validation and has every required asset', () => {
    for (const brand of [defaultBrand, indigo]) {
      expect(() => validateBrand(brand, tokensCss, ROOT)).not.toThrow();
      for (const file of REQUIRED_ASSETS) {
        expect(existsSync(join(ROOT, brand.assetsDir, file)), `${brand.id}/${file}`).toBe(true);
      }
    }
  });

  it('a brand with missing assets fails validation', () => {
    const broken: Brand = { ...indigo, assetsDir: 'tests/fixtures/brand' };
    expect(() => validateBrand(broken, tokensCss, ROOT)).toThrow(/missing assets.*icon\.svg/);
  });

  it('no component or page refers to a specific brand', () => {
    const files = [
      'src/App.tsx',
      ...['src/components', 'src/pages'].flatMap((dir) =>
        (readdirSync(join(ROOT, dir), { recursive: true }) as string[])
          .filter((f) => /\.tsx?$/.test(f))
          .map((f) => `${dir}/${f}`),
      ),
    ];
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) {
      const text = readFileSync(join(ROOT, f), 'utf8');
      expect(text, f).not.toMatch(/Family Expense|Household Ledger|brand\.config/);
    }
  });
});

describe('low-contrast brands fail the build (US-007 AC3)', () => {
  it('validateBrand names every failing token pair', () => {
    const bad: Brand = {
      ...indigo,
      palette: {
        light: { ...indigo.palette.light, 'ink-3': '#b0b0b0' },
        dark: indigo.palette.dark,
      },
    };
    expect(() => validateBrand(bad, tokensCss, ROOT)).toThrow(
      /Brand "indigo" fails WCAG AA contrast:\n {2}light: ink-3 on bg is 2\.00:1 \(needs 4\.5:1\)/,
    );
  });

  it('checks the dark palette too', () => {
    const bad: Brand = {
      ...indigo,
      palette: { light: indigo.palette.light, dark: { ...indigo.palette.dark, accent: '#3730a3' } },
    };
    expect(() => validateBrand(bad, tokensCss, ROOT)).toThrow(/dark: accent on surface/);
  });

  it('`vite build` exits non-zero and prints the failing pair', () => {
    const result = spawnSync('npx', ['vite', 'build', '--outDir', 'node_modules/.tmp/bad-brand'], {
      cwd: ROOT,
      env: { ...process.env, BRAND: LOW_CONTRAST },
      encoding: 'utf8',
    });
    expect(result.status).not.toBe(0);
    expect(result.stdout + result.stderr).toContain('light: ink-3 on surface is 2.17:1');
  }, 60_000);
});

describe('fonts are self-hosted (US-007 AC4)', () => {
  it('brands load fonts from @fontsource packages only', () => {
    for (const brand of [defaultBrand, indigo]) {
      expect(brand.fonts.imports.length).toBeGreaterThan(0);
      for (const m of brand.fonts.imports) {
        expect(m).toMatch(/^@fontsource\/[\w-]+\/\d{3}\.css$/);
        expect(existsSync(join(ROOT, 'node_modules', m)), m).toBe(true);
      }
    }
  });

  it('the static check rejects font CDN links in a build', () => {
    const cdn = SECRET_PATTERNS.find((p) => p.name === 'font CDN link')!;
    expect(cdn.pattern.test('<link href="https://fonts.googleapis.com/css2?family=Inter">')).toBe(
      true,
    );
    expect(cdn.pattern.test('src:url(https://fonts.gstatic.com/s/inter.woff2)')).toBe(true);
    expect(cdn.pattern.test('src:url(./assets/inter-latin-400-normal.woff2)')).toBe(false);
  });

  it('no source file links a font CDN', () => {
    for (const f of ['index.html', 'src/index.css', 'src/styles/tokens.css', 'src/main.tsx']) {
      expect(readFileSync(join(ROOT, f), 'utf8'), f).not.toMatch(/fonts\.(googleapis|gstatic)/);
    }
  });
});
