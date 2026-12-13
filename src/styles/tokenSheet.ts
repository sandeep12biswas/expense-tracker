/**
 * Reads the token stylesheet (src/styles/tokens.css) as data, so the brand build check
 * (US-007) and the unit tests can resolve the full light and dark palettes. Pure: takes the
 * CSS text, never touches the file system.
 */

export const LIGHT_SELECTOR = ':root';
export const DARK_SELECTOR = ":root[data-theme='dark']";
export const SYSTEM_DARK_SELECTOR = ":root:not([data-theme='light'])";

export type TokenMap = Record<string, string>;

/** Custom-property declarations (without `--`) of the first rule whose selector is `selector`. */
export function tokenBlock(css: string, selector: string): TokenMap {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of stripped.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1]?.trim() !== selector) continue;
    const decls: TokenMap = {};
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

/** Replaces values that are only `var(--x)` with x's value from the same map. */
export function resolveTokenRefs(tokens: TokenMap): TokenMap {
  const out: TokenMap = {};
  for (const [k, v] of Object.entries(tokens)) {
    let value = v;
    for (let i = 0; i < 5; i++) {
      const ref = /^var\(--([\w-]+)\)$/.exec(value);
      if (!ref?.[1]) break;
      value = tokens[ref[1]] ?? value;
    }
    out[k] = value;
  }
  return out;
}

/** Full light and dark palettes, optionally with overrides (a brand) applied on top. */
export function palettes(
  css: string,
  overrides: { light?: TokenMap; dark?: TokenMap } = {},
): { light: TokenMap; dark: TokenMap } {
  const base = tokenBlock(css, LIGHT_SELECTOR);
  const dark = tokenBlock(css, DARK_SELECTOR);
  return {
    light: resolveTokenRefs({ ...base, ...overrides.light }),
    dark: resolveTokenRefs({ ...base, ...overrides.light, ...dark, ...overrides.dark }),
  };
}
