import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { runnerImport, type Plugin } from 'vite';
import type { Brand, ClientBrand } from '../src/brand/types.ts';
import { describeFailure, findContrastFailures } from '../src/styles/contrast.ts';
import { palettes, type TokenMap } from '../src/styles/tokenSheet.ts';

/**
 * Build-time branding (US-007). `BRAND` picks the brand: unset or `default` →
 * src/brand/brand.config.ts, a name → src/brand/examples/<name>.config.ts, or a path to a
 * `.ts` config. One build = one brand.
 */

const ROOT = resolve(import.meta.dirname, '..');

export const REQUIRED_ASSETS = [
  'icon.svg',
  'favicon.ico',
  'apple-touch-icon-180x180.png',
  'pwa-64x64.png',
  'pwa-192x192.png',
  'pwa-512x512.png',
  'maskable-icon-512x512.png',
] as const;

export function brandConfigPath(spec: string | undefined, root = ROOT): string {
  if (!spec || spec === 'default') return resolve(root, 'src/brand/brand.config.ts');
  if (/[\\/]/.test(spec) || spec.endsWith('.ts'))
    return isAbsolute(spec) ? spec : resolve(root, spec);
  return resolve(root, `src/brand/examples/${spec}.config.ts`);
}

export async function loadBrand(spec = process.env.BRAND, root = ROOT): Promise<Brand> {
  const path = brandConfigPath(spec, root);
  if (!existsSync(path)) throw new Error(`Unknown brand "${spec}": ${path} does not exist`);
  const { module } = await runnerImport<{ default: Brand }>(path);
  return module.default;
}

/**
 * Throws if the brand's palettes, applied over the tokens, break WCAG AA for any text pair,
 * or if its assets are missing. The message names every failing pair (AC3).
 */
export function validateBrand(brand: Brand, tokensCss: string, root = ROOT): void {
  const { light, dark } = palettes(tokensCss, brand.palette);
  const failures = [
    ...findContrastFailures(light).map((f) => `light: ${describeFailure(f)}`),
    ...findContrastFailures(dark).map((f) => `dark: ${describeFailure(f)}`),
  ];
  if (failures.length > 0) {
    throw new Error(`Brand "${brand.id}" fails WCAG AA contrast:\n  ${failures.join('\n  ')}`);
  }
  const missing = REQUIRED_ASSETS.filter((f) => !existsSync(resolve(root, brand.assetsDir, f)));
  if (missing.length > 0) {
    throw new Error(
      `Brand "${brand.id}" is missing assets in ${brand.assetsDir}: ${missing.join(', ')}`,
    );
  }
}

function declarations(tokens: TokenMap, indent: string): string {
  return Object.entries(tokens)
    .map(([k, v]) => `${indent}--${k}: ${v};`)
    .join('\n');
}

/** CSS that overrides the design tokens with the brand palette and fonts. */
export function brandCss(brand: Brand): string {
  const light = {
    ...brand.palette.light,
    'font-sans': brand.fonts.sans,
    'font-display': brand.fonts.display,
  };
  const dark = declarations(brand.palette.dark, '    ');
  return [
    `/* Brand "${brand.id}" (generated from its brand config; do not edit). */`,
    `:root {\n${declarations(light, '  ')}\n}`,
    `:root[data-theme='dark'] {\n${declarations(brand.palette.dark, '  ')}\n}`,
    `@media (prefers-color-scheme: dark) {\n  :root:not([data-theme='light']) {\n${dark}\n  }\n}`,
    '',
  ].join('\n');
}

export function clientBrand(brand: Brand): ClientBrand {
  const { id, name, shortName, description, logo } = brand;
  return { id, name, shortName, description, logo };
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Fills the `%BRAND_*%` placeholders in index.html. */
export function brandHtml(html: string, brand: Brand): string {
  const values: Record<string, string> = {
    '%BRAND_NAME%': brand.name,
    '%BRAND_SHORT_NAME%': brand.shortName,
    '%BRAND_DESCRIPTION%': brand.description,
    '%BRAND_THEME_COLOR%': brand.themeColor,
  };
  return html.replace(/%BRAND_[A-Z_]+%/g, (key) => {
    const value = values[key];
    if (value === undefined) throw new Error(`Unknown placeholder ${key} in index.html`);
    return escapeHtml(value);
  });
}

const VIRTUAL = {
  brand: 'virtual:brand',
  css: 'virtual:brand.css',
  fonts: 'virtual:brand-fonts',
} as const;

/** Vite plugin: exposes the brand to the app and checks it before every build. */
export function brandPlugin(brand: Brand): Plugin {
  const resolved = new Map<string, string>(Object.values(VIRTUAL).map((id) => [id, `\0${id}`]));
  return {
    name: 'expense-tracker:brand',
    enforce: 'pre',
    config() {
      validateBrand(brand, readFileSync(resolve(ROOT, 'src/styles/tokens.css'), 'utf8'));
      // The brand's folder is the site root (icons, favicon, logo).
      return { publicDir: resolve(ROOT, brand.assetsDir) };
    },
    resolveId(id) {
      return resolved.get(id);
    },
    load(id) {
      if (id === `\0${VIRTUAL.brand}`) {
        return `export default ${JSON.stringify(clientBrand(brand))};`;
      }
      if (id === `\0${VIRTUAL.css}`) return brandCss(brand);
      if (id === `\0${VIRTUAL.fonts}`) {
        return brand.fonts.imports.map((m) => `import ${JSON.stringify(m)};`).join('\n');
      }
      return undefined;
    },
    // 'pre' so the placeholders are filled before Vite's own %ENV% replacement.
    transformIndexHtml: { order: 'pre', handler: (html) => brandHtml(html, brand) },
  };
}
