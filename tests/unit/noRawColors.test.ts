// @vitest-environment node
import { ESLint, RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
import { noRawColors } from '../../eslint-rules/no-raw-colors.js';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

// US-006 AC2: colour literals and hard-coded fonts fail lint in components and pages.
tester.run('no-raw-colors', noRawColors, {
  valid: [
    { code: `const c = <div className="bg-surface text-ink-3 rounded-card" />;` },
    { code: `const s = { color: 'var(--accent)', fontFamily: 'var(--font-sans)' };` },
    { code: `const s = { boxShadow: 'var(--shadow-fab)' };` },
    { code: `const href = '#main-content';` },
    { code: `const label = 'Order #12';` },
  ],
  invalid: [
    { code: `const s = { color: '#0F766E' };`, errors: [{ messageId: 'color' }] },
    { code: `const s = { color: '#fff' };`, errors: [{ messageId: 'color' }] },
    {
      code: `const c = <div style={{ background: 'rgb(0 0 0 / .5)' }} />;`,
      errors: [{ messageId: 'color' }],
    },
    { code: `const s = 'rgba(0,0,0,0.2)';`, errors: [{ messageId: 'color' }] },
    { code: 'const s = `hsl(10 20% 30%)`;', errors: [{ messageId: 'color' }] },
    { code: `const c = <div className="bg-[#123456]" />;`, errors: [{ messageId: 'color' }] },
    { code: `const s = { fontFamily: 'Inter, sans-serif' };`, errors: [{ messageId: 'font' }] },
    { code: `const s = 'font-family: Arial';`, errors: [{ messageId: 'font' }] },
  ],
});

describe('lint configuration (US-006 AC2)', () => {
  const eslint = new ESLint({ cwd: process.cwd() });
  const bad = `export const x = { color: '#ff0000' };\n`;

  it.each(['src/components/Example.tsx', 'src/pages/Example.tsx'])(
    'fails a colour literal in %s',
    async (filePath) => {
      const [result] = await eslint.lintText(bad, { filePath });
      expect(result?.messages.map((m) => m.ruleId)).toContain('local/no-raw-colors');
    },
  );

  it('exempts token and brand files', async () => {
    for (const filePath of ['src/styles/palette.ts', 'src/brand/brand.config.ts']) {
      const [result] = await eslint.lintText(bad, { filePath });
      expect(result?.messages.map((m) => m.ruleId)).not.toContain('local/no-raw-colors');
    }
  });
});
