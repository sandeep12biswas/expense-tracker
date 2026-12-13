/**
 * WCAG 2.1 contrast helpers (US-006 AC4, reused by the brand build check in US-007).
 * Pure functions: no DOM, so they run in unit tests and in the Vite config.
 */

export type Rgb = readonly [number, number, number];

/** Parses `#rgb`, `#rrggbb` or `rgb(r g b)` / `rgb(r, g, b)`. Alpha is not supported. */
export function parseColor(value: string): Rgb {
  const v = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(v);
  if (hex?.[1]) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const rgb = /^rgb\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*\)$/.exec(v);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  throw new Error(`Unsupported colour "${value}"`);
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance([r, g, b]: Rgb): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** Contrast ratio between two colours, 1–21. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(parseColor(a));
  const lb = relativeLuminance(parseColor(b));
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** WCAG 2.1 AA for normal-size text. */
export const AA_TEXT = 4.5;

/**
 * Text/background token pairs used in docs/04-ui-design.md (§2.1, §4). Every one must reach
 * AA in both themes. Names are token names without the leading `--`.
 */
export const TEXT_PAIRS: ReadonlyArray<readonly [text: string, background: string]> = [
  ['ink', 'bg'],
  ['ink', 'surface'],
  ['ink', 'surface-muted'],
  ['ink-2', 'bg'],
  ['ink-2', 'surface'],
  ['ink-2', 'surface-muted'],
  ['ink-3', 'bg'],
  ['ink-3', 'surface'],
  ['ink-3', 'surface-muted'],
  ['accent', 'surface'],
  ['accent', 'bg'],
  ['on-accent', 'accent'],
  ['need-text', 'need-bg'],
  ['need-text', 'accent-soft'],
  ['want-text', 'want-bg'],
  ['warning-text', 'warning-bg'],
  ['positive', 'surface'],
  ['negative', 'surface'],
  ['negative', 'bg'],
  ['on-hero', 'hero'],
  ['hero-sub', 'hero'],
  ['surface', 'ink'],
  // DueStatus pills (US-010).
  ['surface', 'negative'],
  ['want-text', 'want-bg'],
];

export type Palette = Readonly<Record<string, string>>;

export interface ContrastFailure {
  text: string;
  background: string;
  ratio: number;
}

/** Returns every pair in `palette` below AA. Pairs naming a missing token are reported too. */
export function findContrastFailures(
  palette: Palette,
  pairs: typeof TEXT_PAIRS = TEXT_PAIRS,
): ContrastFailure[] {
  const failures: ContrastFailure[] = [];
  for (const [text, background] of pairs) {
    const fg = palette[text];
    const bg = palette[background];
    if (fg === undefined || bg === undefined) {
      failures.push({ text, background, ratio: 0 });
      continue;
    }
    const ratio = contrastRatio(fg, bg);
    if (ratio < AA_TEXT) failures.push({ text, background, ratio });
  }
  return failures;
}

export function describeFailure({ text, background, ratio }: ContrastFailure): string {
  return ratio === 0
    ? `${text} on ${background}: token missing`
    : `${text} on ${background} is ${ratio.toFixed(2)}:1 (needs ${AA_TEXT}:1)`;
}
