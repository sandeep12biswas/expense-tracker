import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const TOKENS_PATH = resolve(__dirname, '../../src/styles/tokens.css');

export function readTokensCss(): string {
  return readFileSync(TOKENS_PATH, 'utf8');
}

/** Declarations of the first rule whose selector matches `selector` (exact, trimmed). */
function block(css: string, selector: string): Record<string, string> {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (const m of stripped.matchAll(re)) {
    if (m[1]?.trim() !== selector) continue;
    const decls: Record<string, string> = {};
    for (const d of (m[2] ?? '').split(';')) {
      const i = d.indexOf(':');
      if (i < 0) continue;
      const name = d.slice(0, i).trim();
      if (name.startsWith('--')) decls[name.slice(2)] = d.slice(i + 1).trim();
    }
    return decls;
  }
  throw new Error(`No rule for selector ${selector}`);
}

/** Resolves `var(--x)` references against the palette itself. */
function resolveVars(palette: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(palette)) {
    let value = v;
    for (let i = 0; i < 5; i++) {
      const ref = /^var\(--([\w-]+)\)$/.exec(value);
      if (!ref?.[1]) break;
      value = palette[ref[1]] ?? value;
    }
    out[k] = value;
  }
  return out;
}

export const LIGHT_SELECTOR = ':root';
export const DARK_SELECTOR = ":root[data-theme='dark']";
export const SYSTEM_DARK_SELECTOR = ":root:not([data-theme='light'])";

export function lightTokens(css = readTokensCss()) {
  return resolveVars(block(css, LIGHT_SELECTOR));
}

/** Dark theme = light tokens overridden by the dark block. */
export function darkTokens(css = readTokensCss()) {
  return resolveVars({ ...block(css, LIGHT_SELECTOR), ...block(css, DARK_SELECTOR) });
}

export function rawBlock(selector: string, css = readTokensCss()) {
  return block(css, selector);
}
