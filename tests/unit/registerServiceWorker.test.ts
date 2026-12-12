import { beforeEach, describe, expect, it, vi } from 'vitest';

const updateSW = vi.fn<(reload?: boolean) => Promise<void>>(() => Promise.resolve());
const registerSW = vi.fn<(options?: unknown) => typeof updateSW>(() => updateSW);

vi.mock('virtual:pwa-register', () => ({ registerSW }));

const { registerServiceWorker } = await import('../../src/pwa/registerServiceWorker');

const withServiceWorker = { serviceWorker: {} } as unknown as Navigator;
const withoutServiceWorker = {} as Navigator;

// AC2: the service worker is what lets the app start in airplane mode.
describe('registerServiceWorker (AC2: offline start)', () => {
  beforeEach(() => {
    registerSW.mockClear();
    updateSW.mockClear();
  });

  it('registers the service worker immediately when the browser supports it', () => {
    const update = registerServiceWorker({}, withServiceWorker);
    expect(registerSW).toHaveBeenCalledTimes(1);
    expect(registerSW).toHaveBeenCalledWith(expect.objectContaining({ immediate: true }));
    expect(update).toBeTypeOf('function');
  });

  it('skips registration and returns null when service workers are unsupported', () => {
    expect(registerServiceWorker({}, withoutServiceWorker)).toBeNull();
    expect(registerServiceWorker({}, undefined)).toBeNull();
    expect(registerSW).not.toHaveBeenCalled();
  });

  it('forwards the offline-ready, need-refresh and error callbacks', () => {
    const callbacks = {
      onOfflineReady: vi.fn(),
      onNeedRefresh: vi.fn(),
      onRegisterError: vi.fn(),
    };
    registerServiceWorker(callbacks, withServiceWorker);
    expect(registerSW).toHaveBeenCalledWith(expect.objectContaining(callbacks));
  });

  it('applies an update by activating the waiting worker and reloading', async () => {
    const update = registerServiceWorker({}, withServiceWorker);
    await update!();
    expect(updateSW).toHaveBeenCalledWith(true);
  });
});
