#!/usr/bin/env node
// Fails if a build folder holds anything but static web files, or text that looks like a secret.
//   node scripts/check-static.mjs [dist]
import { readdir, readFile } from 'node:fs/promises';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const STATIC_EXTENSIONS = new Set([
  '.html',
  '.js',
  '.css',
  '.json',
  '.webmanifest',
  '.png',
  '.svg',
  '.ico',
  '.txt',
  '.woff2',
  // Self-hosted fonts' fallback format, from @fontsource (US-007).
  '.woff',
]);

const BINARY_EXTENSIONS = new Set(['.png', '.ico', '.woff2', '.woff']);

/** Secrets that must never ship in a browser app. A public OAuth client ID is fine. */
export const SECRET_PATTERNS = [
  { name: 'OAuth client secret', pattern: /client_secret|GOCSPX-[\w-]{10,}/i },
  { name: 'private key', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'GitHub token', pattern: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/ },
  { name: 'AWS access key', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  // Not a secret, but equally forbidden: fonts must be self-hosted to work offline and keep
  // third parties out (US-007 AC4, NFR-03, NFR-04).
  {
    name: 'font CDN link',
    pattern: /fonts\.googleapis\.com|fonts\.gstatic\.com|use\.typekit\.net|fonts\.bunny\.net/,
  },
];

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else yield path;
  }
}

/** @returns {Promise<{ files: number, problems: string[] }>} */
export async function checkStaticDir(dir) {
  const root = resolve(dir);
  const problems = [];
  let files = 0;
  for await (const file of walk(root)) {
    files += 1;
    const name = relative(root, file);
    const ext = extname(file).toLowerCase();
    if (!STATIC_EXTENSIONS.has(ext)) {
      problems.push(`${name}: not a static web file (${ext || 'no extension'})`);
      continue;
    }
    if (BINARY_EXTENSIONS.has(ext)) continue;
    const text = await readFile(file, 'utf8');
    for (const { name: kind, pattern } of SECRET_PATTERNS) {
      if (pattern.test(text)) problems.push(`${name}: looks like it contains a ${kind}`);
    }
  }
  if (files === 0) problems.push(`${dir} is empty`);
  if (!problems.length && !(await readdir(root)).includes('index.html')) {
    problems.push('index.html is missing');
  }
  return { files, problems };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? 'dist';
  const { files, problems } = await checkStaticDir(dir);
  if (problems.length) {
    console.error(`✖ ${dir} is not a clean static build:\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`✔ ${dir}: ${files} static files, no server code or secrets`);
}
