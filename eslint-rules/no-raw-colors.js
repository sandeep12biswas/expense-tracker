/**
 * ESLint rule: components and pages must take colours and fonts from the design tokens
 * (US-006 AC2). Flags hex colours, rgb()/rgba()/hsl()/hsla() and hard-coded font families
 * in string and template literals. Token and brand files are exempt via eslint.config.js.
 */

const COLOR_PATTERNS = [
  { re: /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/i, what: 'hex colour' },
  { re: /\b(?:rgba?|hsla?)\s*\(/i, what: 'colour function' },
];

// A font declaration that names a font rather than using var(--font-*).
const FONT_DECL = /font-family\s*:\s*(?!\s*var\()/i;
const FONT_PROPS = new Set(['fontFamily', 'font-family']);

function literalText(node) {
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral') return node.quasis.map((q) => q.value.cooked ?? '').join('');
  return null;
}

function propertyName(node) {
  const parent = node.parent;
  if (!parent || parent.type !== 'Property' || parent.value !== node) return null;
  const key = parent.key;
  if (key.type === 'Identifier') return key.name;
  if (key.type === 'Literal') return String(key.value);
  return null;
}

/** @type {import('eslint').Rule.RuleModule} */
export const noRawColors = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow colour literals and hard-coded font families outside the tokens',
    },
    messages: {
      color:
        'Raw {{what}} "{{value}}": use a design token (Tailwind class such as bg-surface, or var(--token)).',
      font: 'Hard-coded font family: use font-sans / font-display or var(--font-sans).',
    },
    schema: [],
  },
  create(context) {
    function check(node) {
      const text = literalText(node);
      if (text === null) return;
      for (const { re, what } of COLOR_PATTERNS) {
        const match = re.exec(text);
        if (match) {
          context.report({ node, messageId: 'color', data: { what, value: match[0] } });
          return;
        }
      }
      const prop = propertyName(node);
      if (prop && FONT_PROPS.has(prop) && !/^\s*var\(/.test(text)) {
        context.report({ node, messageId: 'font' });
        return;
      }
      if (FONT_DECL.test(text)) context.report({ node, messageId: 'font' });
    }
    return {
      Literal: check,
      TemplateLiteral: check,
      JSXText(node) {
        // Inline <style> blocks in JSX.
        if (FONT_DECL.test(node.value)) context.report({ node, messageId: 'font' });
      },
    };
  },
};

export default {
  meta: { name: 'expense-tracker' },
  rules: { 'no-raw-colors': noRawColors },
};
