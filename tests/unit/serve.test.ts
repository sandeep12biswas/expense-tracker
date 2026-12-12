// @vitest-environment node
import type { AddressInfo } from 'node:net';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  cacheControlFor,
  createStaticServer,
  normalizeBase,
  parseArgs,
  resolveRequest,
} from '../../scripts/serve.mjs';

describe('serve.mjs helpers (AC2: local Node static server)', () => {
  it('normalizes the base path', () => {
    expect(normalizeBase()).toBe('/');
    expect(normalizeBase('')).toBe('/');
    expect(normalizeBase('expense-tracker')).toBe('/expense-tracker/');
    expect(normalizeBase('/expense-tracker')).toBe('/expense-tracker/');
  });

  it('maps URLs to files under the root, ignoring query strings', () => {
    expect(resolveRequest('dist', '/', '/assets/a.js?v=1')).toEqual({
      file: resolve('dist', 'assets/a.js'),
    });
    expect(resolveRequest('dist', '/app/', '/app/icon.svg')).toEqual({
      file: resolve('dist', 'icon.svg'),
    });
  });

  it('redirects the bare base path to the trailing-slash form', () => {
    expect(resolveRequest('dist', '/app/', '/app')).toEqual({ redirect: '/app/' });
  });

  it.each(['/../package.json', '/%2e%2e/package.json', '/assets/../../package.json'])(
    'collapses dot-segments so %s cannot leave the root',
    (url) => {
      expect(resolveRequest('dist', '/', url)).toEqual({ file: resolve('dist', 'package.json') });
    },
  );

  it.each(['/..%2f..%2fetc/passwd', '/assets/..%2F..%2F..%2Fetc/passwd', '/a%00b', '/%E0%A4%A'])(
    'refuses encoded traversal and malformed paths: %s',
    (url) => {
      expect(resolveRequest('dist', '/', url)).toBeNull();
    },
  );

  it('refuses paths outside the base', () => {
    expect(resolveRequest('dist', '/app/', '/other/index.html')).toBeNull();
  });

  it('caches only hashed assets forever', () => {
    expect(cacheControlFor(resolve('dist/assets/index-7JAtqUXl.js'))).toContain('immutable');
    expect(cacheControlFor(resolve('dist/sw.js'))).toBe('no-cache');
    expect(cacheControlFor(resolve('dist/index.html'))).toBe('no-cache');
    expect(cacheControlFor(resolve('dist/manifest.webmanifest'))).toBe('no-cache');
  });

  it('parses command-line options and rejects bad ones', () => {
    expect(
      parseArgs(['--port', '8080', '--base', '/x/', '--root', 'out', '--host', '0.0.0.0']),
    ).toEqual({
      root: 'out',
      port: 8080,
      host: '0.0.0.0',
      base: '/x/',
    });
    expect(() => parseArgs(['--port'])).toThrow(/Missing value/);
    expect(() => parseArgs(['--port', 'abc'])).toThrow(/Invalid port/);
    expect(() => parseArgs(['--nope', '1'])).toThrow(/Unknown option/);
  });
});

describe('createStaticServer (AC2)', () => {
  let root: string;
  let origin: string;
  let close: () => Promise<void>;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'serve-test-'));
    await mkdir(join(root, 'assets'));
    await writeFile(join(root, 'index.html'), '<!doctype html><title>shell</title>');
    await writeFile(join(root, 'sw.js'), 'self.x=1');
    await writeFile(join(root, 'manifest.webmanifest'), '{}');
    await writeFile(join(root, 'assets', 'index-ABCDEFGH.js'), 'console.log(1)');
    const server = createStaticServer({ root, base: '/app/' });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    close = () => new Promise((done) => server.close(() => done()));
  });

  afterAll(async () => {
    await close();
    await rm(root, { recursive: true, force: true });
  });

  it('serves index.html for the base path', async () => {
    const res = await fetch(`${origin}/app/`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(await res.text()).toContain('shell');
  });

  it('serves the service worker as JavaScript, never cached', async () => {
    const res = await fetch(`${origin}/app/sw.js`);
    expect(res.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-cache');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('serves the manifest with its own MIME type', async () => {
    const res = await fetch(`${origin}/app/manifest.webmanifest`);
    expect(res.headers.get('content-type')).toContain('application/manifest+json');
  });

  it('falls back to the app shell for in-app routes', async () => {
    const res = await fetch(`${origin}/app/transactions/2027-01`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('shell');
  });

  it('returns 404 for missing files and paths outside the base', async () => {
    expect((await fetch(`${origin}/app/missing.png`)).status).toBe(404);
    expect((await fetch(`${origin}/index.html`)).status).toBe(404);
  });

  it('redirects /app to /app/', async () => {
    const res = await fetch(`${origin}/app`, { redirect: 'manual' });
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('/app/');
  });

  it('answers HEAD without a body and rejects other methods', async () => {
    const head = await fetch(`${origin}/app/assets/index-ABCDEFGH.js`, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(head.headers.get('cache-control')).toContain('immutable');
    expect(await head.text()).toBe('');
    const post = await fetch(`${origin}/app/`, { method: 'POST' });
    expect(post.status).toBe(405);
    expect(post.headers.get('allow')).toBe('GET, HEAD');
  });
});
