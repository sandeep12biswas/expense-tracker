import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { palettes, tokenBlock } from '../../src/styles/tokenSheet';

export { DARK_SELECTOR, LIGHT_SELECTOR, SYSTEM_DARK_SELECTOR } from '../../src/styles/tokenSheet';

export const TOKENS_PATH = resolve(__dirname, '../../src/styles/tokens.css');

export function readTokensCss(): string {
  return readFileSync(TOKENS_PATH, 'utf8');
}

export function lightTokens(css = readTokensCss()) {
  return palettes(css).light;
}

/** Dark theme = light tokens overridden by the dark block. */
export function darkTokens(css = readTokensCss()) {
  return palettes(css).dark;
}

export function rawBlock(selector: string, css = readTokensCss()) {
  return tokenBlock(css, selector);
}
