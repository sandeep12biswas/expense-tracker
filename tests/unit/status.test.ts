// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { SyncEngineState } from '../../src/sync/engine';
import { statusLabel, syncStatus, type SyncStatusInput } from '../../src/sync/status';

const idle: SyncEngineState = {
  running: false,
  last: null,
  failures: 0,
  retryAt: null,
  trigger: null,
};
const base: SyncStatusInput = { inHousehold: true, online: true, pending: 0, engine: idle };
const failed = (error: unknown): SyncEngineState => ({
  ...idle,
  last: { kind: 'failed', error },
  failures: 1,
  retryAt: 1_000,
});
const signInNeeded: SyncEngineState = {
  ...idle,
  last: { kind: 'skipped', reason: 'sign-in-needed' },
};

describe('syncStatus (US-107 AC2: one of the six states)', () => {
  it.each<[string, Partial<SyncStatusInput>, string]>([
    ['Synced: nothing waiting', {}, 'Synced'],
    [
      'Synced after a successful sync',
      { engine: { ...idle, last: { kind: 'synced', uploaded: 1, downloaded: 0 } } },
      'Synced',
    ],
    ['Pending (n): changes waiting to upload', { pending: 3 }, 'Pending (3)'],
    ['Syncing: a sync is running', { engine: { ...idle, running: true }, pending: 3 }, 'Syncing'],
    ['Offline: no network', { online: false, pending: 2 }, 'Offline'],
    ['Sign-in needed: token expired', { engine: signInNeeded, pending: 1 }, 'Sign-in needed'],
    [
      'Error: the last sync failed',
      { engine: failed(new Error('Google Drive request failed (500).')) },
      'Error',
    ],
  ])('%s', (_label, input, label) => {
    expect(statusLabel(syncStatus({ ...base, ...input }))).toBe(label);
  });

  it('shows Syncing over everything else while a sync runs', () => {
    expect(
      syncStatus({ ...base, online: false, engine: { ...failed('x'), running: true } }).kind,
    ).toBe('syncing');
  });

  it('shows Offline over sign-in and error problems (nothing can be fixed offline)', () => {
    expect(syncStatus({ ...base, online: false, engine: signInNeeded }).kind).toBe('offline');
    expect(syncStatus({ ...base, online: false, engine: failed('x') }).kind).toBe('offline');
  });

  it('shows the problem over a pending count', () => {
    expect(syncStatus({ ...base, pending: 5, engine: signInNeeded }).kind).toBe('sign-in-needed');
    expect(syncStatus({ ...base, pending: 5, engine: failed('x') }).kind).toBe('error');
  });

  it('carries the error message and the retry time', () => {
    expect(syncStatus({ ...base, engine: failed(new Error('Boom')) })).toEqual({
      kind: 'error',
      message: 'Boom',
      retryAt: 1_000,
    });
    expect(syncStatus({ ...base, engine: failed('not an Error') })).toMatchObject({
      message: 'Sync failed.',
    });
  });

  it('a device in no household is not syncing (local-only, FR-09)', () => {
    expect(statusLabel(syncStatus({ ...base, inHousehold: false, pending: 4 }))).toBe(
      'Not syncing',
    );
  });

  it('an offline-skipped sync with nothing pending reads Synced once back online', () => {
    const skipped: SyncEngineState = { ...idle, last: { kind: 'skipped', reason: 'offline' } };
    expect(syncStatus({ ...base, engine: skipped }).kind).toBe('synced');
  });
});
