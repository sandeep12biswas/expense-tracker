// @vitest-environment node
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import defaultBrand from '../../src/brand/brand.config';
import { buildManifest } from '../../src/pwa/manifest';

const appManifest = buildManifest(defaultBrand);

// The brand's assets folder is served as the site root (US-007).
const publicDir = resolve(__dirname, '../..', defaultBrand.assetsDir);
const icons = appManifest.icons ?? [];
const hex = /^#[0-9a-f]{6}$/i;

// AC1 / AC3: Chrome and Lighthouse require these manifest fields before they offer "Install app".
describe('web app manifest (AC1, AC3: installability)', () => {
  it('has a name and a short name for the home screen', () => {
    expect(appManifest.name).toBe('Family Expense Tracker');
    expect(appManifest.short_name).toBeTruthy();
    // "Family Expenses" per the mockup sidebar (US-007); short enough for home-screen labels.
    expect(appManifest.short_name!.length).toBeLessThanOrEqual(15);
  });

  it('opens as a standalone app', () => {
    expect(appManifest.display).toBe('standalone');
  });

  it('uses relative start_url and scope so it works under a GitHub Pages sub-path', () => {
    expect(appManifest.start_url).toBe('./');
    expect(appManifest.scope).toBe('./');
    expect(appManifest.id).toBe('./');
  });

  it('sets valid theme and background colours for the splash screen and title bar', () => {
    expect(appManifest.theme_color).toMatch(hex);
    expect(appManifest.background_color).toMatch(hex);
  });

  it('includes 192px and 512px PNG icons', () => {
    const sizes = icons.filter((i) => i.type === 'image/png').map((i) => i.sizes);
    expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
  });

  it('includes a 512px maskable icon for Android adaptive icons', () => {
    expect(icons).toContainEqual(
      expect.objectContaining({ sizes: '512x512', purpose: 'maskable' }),
    );
  });

  it('references only icon files that exist in public/', () => {
    expect(icons.length).toBeGreaterThan(0);
    for (const icon of icons) {
      expect(existsSync(resolve(publicDir, icon.src)), icon.src).toBe(true);
    }
  });

  it('ships an apple-touch-icon for iOS "Add to Home Screen"', () => {
    expect(existsSync(resolve(publicDir, 'apple-touch-icon-180x180.png'))).toBe(true);
  });
});
