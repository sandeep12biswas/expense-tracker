#!/usr/bin/env node
// Zero-dependency static server for the built app (US-002). Needs only Node.js 20+.
//   node scripts/serve.mjs [--root dist] [--port 4173] [--host localhost] [--base /]
// `--base /expense-tracker/` serves the files under that path, the way GitHub Pages does.
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { basename, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

/** `'expense-tracker'` → `'/expense-tracker/'`; `''` → `'/'`. */
export function normalizeBase(base = '/') {
  let value = base.startsWith('/') ? base : `/${base}`;
  if (!value.endsWith('/')) value += '/';
  return value;
}

/**
 * Maps a request URL to a file under `root`.
 * @returns {{ file: string } | { redirect: string } | null} null when outside the base path or root.
 */
export function resolveRequest(root, base, url) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(url, 'http://localhost').pathname);
  } catch {
    return null;
  }
  if (pathname.includes('\0')) return null;
  if (`${pathname}/` === base) return { redirect: base };
  if (!pathname.startsWith(base)) return null;

  const rootDir = resolve(root);
  const file = resolve(rootDir, `.${sep}${pathname.slice(base.length)}`);
  if (file !== rootDir && !file.startsWith(rootDir + sep)) return null;
  return { file };
}

/** Hashed build assets are immutable; everything else must be revalidated so updates arrive. */
export function cacheControlFor(file) {
  const isHashedAsset =
    file.split(sep).includes('assets') && /-[\w-]{8,}\.\w+$/.test(basename(file));
  return isHashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache';
}

/** In-app routes (no file extension) get the app shell, like GitHub Pages' 404.html fallback. */
export function isAppRoute(pathname) {
  return extname(pathname) === '';
}

async function fileIfExists(path) {
  try {
    const info = await stat(path);
    if (info.isFile()) return path;
    if (info.isDirectory()) return fileIfExists(join(path, 'index.html'));
  } catch {
    // missing
  }
  return null;
}

export function createStaticServer({ root = 'dist', base = '/' } = {}) {
  const basePath = normalizeBase(base);
  const shell = join(resolve(root), 'index.html');

  return createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const target = resolveRequest(root, basePath, req.url ?? '/');
    if (!target) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
      return;
    }
    if ('redirect' in target) {
      res.writeHead(301, { Location: target.redirect }).end();
      return;
    }

    let file = await fileIfExists(target.file);
    if (!file && isAppRoute(target.file)) file = await fileIfExists(shell);
    if (!file) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
      return;
    }

    res.writeHead(200, {
      'Content-Type': MIME_TYPES[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': cacheControlFor(file),
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    createReadStream(file).pipe(res);
  });
}

export function parseArgs(argv) {
  const options = { root: 'dist', port: 4173, host: 'localhost', base: '/' };
  for (let i = 0; i < argv.length; i += 1) {
    const [flag, value] = [argv[i], argv[i + 1]];
    if (value === undefined) throw new Error(`Missing value for ${flag}`);
    if (flag === '--root') options.root = value;
    else if (flag === '--port') options.port = Number(value);
    else if (flag === '--host') options.host = value;
    else if (flag === '--base') options.base = value;
    else throw new Error(`Unknown option ${flag}`);
    i += 1;
  }
  if (!Number.isInteger(options.port) || options.port < 0 || options.port > 65535) {
    throw new Error(`Invalid port ${options.port}`);
  }
  return options;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { root, port, host, base } = parseArgs(process.argv.slice(2));
  const server = createStaticServer({ root, base });
  server.listen(port, host, () => {
    console.log(`Serving ${resolve(root)} at http://${host}:${port}${normalizeBase(base)}`);
  });
  const stop = () => server.close(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
