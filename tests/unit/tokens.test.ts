// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { compile } from '@tailwindcss/node';
import { describe, expect, it } from 'vitest';
import tailwindConfig from '../../tailwind.config';
import { DARK_SELECTOR, rawBlock, readTokensCss, SYSTEM_DARK_SELECTOR } from './tokenCss';

const ROOT = resolve(__dirname, '../..');
const SRC = join(ROOT, 'src');

async function buildClasses(candidates: string[]): Promise<string> {
  const css = readFileSync(join(SRC, 'index.css'), 'utf8');
  const compiler = await compile(css, { base: SRC, onDependency: () => {} });
  return compiler.build(candidates);
}

function rule(css: string, className: string): string {
  const escaped = className.replace(/[-/]/g, (c) => `\\${c}`);
  return new RegExp(`\\.${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1]?.replace(/\s+/g, ' ') ?? '';
}

function configVars(value: unknown, out = new Set<string>()): Set<string> {
  if (typeof value === 'string') {
    for (const m of value.matchAll(/var\(--([\w-]+)\)/g)) out.add(m[1]!);
  } else if (Array.isArray(value)) {
    value.forEach((v) => configVars(v, out));
  } else if (value && typeof value === 'object') {
    Object.values(value).forEach((v) => configVars(v, out));
  }
  return out;
}

describe('design tokens as Tailwind classes (US-006 AC1)', () => {
  it('builds token classes that read the CSS variables', async () => {
    const css = await buildClasses([
      'bg-surface',
      'text-ink-3',
      'bg-need-bg',
      'rounded-card',
      'text-want-text',
      'border-border-strong',
      'font-display',
      'font-sans',
      'shadow-fab',
      'max-w-content',
      'bg-hero',
    ]);
    expect(rule(css, 'bg-surface')).toContain('background-color: var(--surface)');
    expect(rule(css, 'text-ink-3')).toContain('color: var(--ink-3)');
    expect(rule(css, 'bg-need-bg')).toContain('background-color: var(--need-bg)');
    expect(rule(css, 'rounded-card')).toContain('border-radius: var(--r-card)');
    expect(rule(css, 'text-want-text')).toContain('color: var(--want-text)');
    expect(rule(css, 'border-border-strong')).toContain('border-color: var(--border-strong)');
    expect(rule(css, 'font-display')).toContain('font-family: var(--font-display)');
    expect(rule(css, 'font-sans')).toContain('font-family: var(--font-sans)');
    expect(rule(css, 'shadow-fab')).toContain('var(--shadow-fab)');
    expect(rule(css, 'max-w-content')).toContain('max-width: var(--content-max)');
    expect(rule(css, 'bg-hero')).toContain('background-color: var(--hero)');
  });

  it('the compiled stylesheet includes the token definitions', async () => {
    const css = await buildClasses([]);
    expect(css).toContain('--surface: #ffffff');
    expect(css).toContain('--accent: #0f766e');
  });

  it('every variable referenced by tailwind.config.ts is defined in tokens.css', () => {
    const defined = new Set(Object.keys(rawBlock(':root')));
    const missing = [...configVars(tailwindConfig.theme)].filter((v) => !defined.has(v));
    expect(missing).toEqual([]);
  });

  it('dark theme applies via [data-theme="dark"] and via the system preference, identically', () => {
    const css = readTokensCss();
    expect(css).toMatch(
      /@media \(prefers-color-scheme: dark\)\s*\{\s*:root:not\(\[data-theme='light'\]\)/,
    );
    expect(rawBlock(SYSTEM_DARK_SELECTOR)).toEqual(rawBlock(DARK_SELECTOR));
  });

  it('dark only overrides tokens that exist in light', () => {
    const light = new Set(Object.keys(rawBlock(':root')));
    const extra = Object.keys(rawBlock(DARK_SELECTOR)).filter((k) => !light.has(k));
    expect(extra).toEqual([]);
  });
});

// US-006 AC3: changing only --accent must re-colour every accent use, so nothing outside the
// token file may hold a colour literal, and the accent-derived tokens must reference var(--accent).
describe('accent is the single source for accent-coloured UI (US-006 AC3)', () => {
  // Token files (src/styles) hold the raw values; the manifest's colours move to the brand
  // config in US-007.
  const isExempt = (f: string) => f.startsWith('src/styles/') || f === 'src/pwa/manifest.ts';
  const COLOR = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|\b(?:rgba?|hsla?)\s*\(/gi;

  function files(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? files(path) : [path];
    });
  }

  it('no colour literal appears in src outside the token files', () => {
    const offenders = files(SRC)
      .filter((f) => /\.(css|ts|tsx)$/.test(f))
      .map((f) => relative(ROOT, f).split('\\').join('/'))
      .filter((f) => !isExempt(f))
      .flatMap((f) =>
        [...readFileSync(join(ROOT, f), 'utf8').matchAll(COLOR)].map((m) => `${f}: ${m[0]}`),
      );
    expect(offenders).toEqual([]);
  });

  it('FAB shadow, focus ring and Need fill are derived from --accent', () => {
    const light = rawBlock(':root');
    expect(light['shadow-fab']).toBe(
      '0 6px 16px color-mix(in srgb, var(--accent) 35%, transparent)',
    );
    expect(light['focus-ring']).toBe('2px solid var(--accent)');
    expect(light['need']).toBe('var(--accent)');
  });

  it('global styles use the accent token for links, focus and primary buttons', () => {
    const css = readFileSync(join(SRC, 'index.css'), 'utf8');
    expect(css).toMatch(/a\s*\{\s*color: var\(--accent\);/);
    expect(css).toMatch(/:focus-visible\s*\{\s*outline: var\(--focus-ring\);/);
    expect(css).toMatch(/\.button\.primary\s*\{[^}]*background: var\(--accent\);/);
  });
});
