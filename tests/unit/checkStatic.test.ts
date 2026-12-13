// @vitest-environment node
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkStaticDir } from '../../scripts/check-static.mjs';

describe('checkStaticDir', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'static-check-'));
    await writeFile(join(dir, 'index.html'), '<!doctype html>');
    await mkdir(join(dir, 'assets'));
    await writeFile(
      join(dir, 'assets', 'app.js'),
      'const clientId = "123.apps.googleusercontent.com";',
    );
    await writeFile(join(dir, 'icon.png'), Buffer.from([0x89, 0x50]));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // AC1: the build is static files only.
  it('passes a folder of static web files, including a public OAuth client ID', async () => {
    await expect(checkStaticDir(dir)).resolves.toEqual({ files: 3, problems: [] });
  });

  it.each(['server.cjs', 'api.php', 'handler.mjs', 'Dockerfile'])(
    'flags server-side or unknown files: %s (AC1)',
    async (name) => {
      await writeFile(join(dir, name), 'x');
      const { problems } = await checkStaticDir(dir);
      expect(problems).toEqual([expect.stringContaining(name)]);
    },
  );

  // AC3: no server-side secret ships.
  it.each([
    ['an OAuth client secret', 'const client_secret = "x"'],
    ['a Google client secret value', 'const s = "GOCSPX-abcdefghijklmnop"'],
    ['a private key', '-----BEGIN PRIVATE KEY-----'],
    ['a GitHub token', `const t = "ghp_${'a'.repeat(36)}"`],
  ])('flags %s (AC3)', async (_label, content) => {
    await writeFile(join(dir, 'assets', 'leak.js'), content);
    const { problems } = await checkStaticDir(dir);
    expect(problems).toEqual([expect.stringMatching(/leak\.js: looks like it contains/)]);
  });

  it('flags an empty build and a missing index.html', async () => {
    const empty = await mkdtemp(join(tmpdir(), 'static-empty-'));
    try {
      expect((await checkStaticDir(empty)).problems).toContain(`${empty} is empty`);
      await writeFile(join(empty, 'a.js'), '');
      expect((await checkStaticDir(empty)).problems).toEqual(['index.html is missing']);
    } finally {
      await rm(empty, { recursive: true, force: true });
    }
  });
});
