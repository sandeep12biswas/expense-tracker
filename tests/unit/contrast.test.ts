import { describe, expect, it } from 'vitest';
import {
  contrastRatio,
  describeFailure,
  findContrastFailures,
  parseColor,
  TEXT_PAIRS,
} from '../../src/styles/contrast';
import { darkTokens, lightTokens } from './tokenCss';

describe('contrast helpers', () => {
  it('parses hex and rgb colours', () => {
    expect(parseColor('#fff')).toEqual([255, 255, 255]);
    expect(parseColor('#0F766E')).toEqual([15, 118, 110]);
    expect(parseColor('rgb(1 2 3)')).toEqual([1, 2, 3]);
    expect(parseColor('rgb(1, 2, 3)')).toEqual([1, 2, 3]);
    expect(() => parseColor('teal')).toThrow(/Unsupported colour/);
  });

  it('computes WCAG ratios (black on white is 21:1, same colour is 1:1)', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1, 5);
    // Known value: #767676 on white is the classic 4.54:1 grey.
    expect(contrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });

  it('reports pairs below AA and missing tokens, with readable messages', () => {
    const failures = findContrastFailures({ ink: '#999999', bg: '#ffffff' }, [
      ['ink', 'bg'],
      ['ink-2', 'bg'],
    ]);
    expect(failures).toHaveLength(2);
    expect(describeFailure(failures[0]!)).toMatch(/^ink on bg is 2\.85:1 \(needs 4\.5:1\)$/);
    expect(describeFailure(failures[1]!)).toBe('ink-2 on bg: token missing');
  });
});

// US-006 AC4: every text/background pair from 04-ui-design meets WCAG 2.1 AA in both themes.
describe('design tokens meet WCAG 2.1 AA (US-006 AC4)', () => {
  it.each([
    ['light', lightTokens()],
    ['dark', darkTokens()],
  ])('%s theme: all text pairs ≥ 4.5:1', (_theme, palette) => {
    const failures = findContrastFailures(palette).map(describeFailure);
    expect(failures).toEqual([]);
  });

  it('checks a meaningful set of pairs', () => {
    expect(TEXT_PAIRS.length).toBeGreaterThanOrEqual(20);
  });

  it('fails when a token is changed to a low-contrast value', () => {
    const palette = { ...lightTokens(), 'ink-3': '#a0aaa6' };
    const failures = findContrastFailures(palette).map((f) => `${f.text}/${f.background}`);
    expect(failures).toContain('ink-3/surface');
  });
});
