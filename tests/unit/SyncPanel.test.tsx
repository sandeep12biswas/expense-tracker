import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SyncPanel } from '../../src/components/SyncPanel';
import { SYNC_STATE_KEY, getSyncState } from '../../src/db/device';
import type { ExpenseDB } from '../../src/db/schema';
import type { SyncEngine, SyncEngineState, SyncOutcome } from '../../src/sync/engine';
import { freshDbName, openDb } from './dbHelpers';

/** A controllable stand-in for the engine. */
function fakeEngine() {
  let state: SyncEngineState = {
    running: false,
    last: null,
    failures: 0,
    retryAt: null,
    trigger: null,
  };
  const listeners = new Set<() => void>();
  let finish: (o: SyncOutcome) => void = () => {};
  const engine = {
    getState: () => state,
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    sync: vi.fn(
      () =>
        new Promise<SyncOutcome>((resolve) => {
          set({ running: true, trigger: 'manual' });
          finish = (o) => {
            set({ running: false, last: o });
            resolve(o);
          };
        }),
    ),
    schedule: vi.fn(),
    start: vi.fn(() => () => {}),
  };
  function set(patch: Partial<SyncEngineState>) {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  }
  return {
    engine: engine as unknown as SyncEngine,
    sync: engine.sync,
    finish: (o: SyncOutcome) => act(() => finish(o)),
    set: (p: Partial<SyncEngineState>) => act(() => set(p)),
  };
}

describe('SyncPanel', () => {
  let db: ExpenseDB;
  beforeEach(async () => {
    db = openDb(freshDbName());
    await getSyncState(db);
  });
  afterEach(async () => {
    await db.delete();
  });

  const joinHousehold = () =>
    db.syncState.update(SYNC_STATE_KEY, {
      householdRef: {
        provider: 'gdrive',
        householdId: 'h',
        name: 'Family',
        folderId: 'f',
        deviceFolderId: 'd',
      },
    });

  it('is hidden until the device is in a household', async () => {
    const { engine } = fakeEngine();
    const view = render(<SyncPanel database={db} engine={engine} />);
    await new Promise((r) => setTimeout(r, 50));
    expect(view.container).toBeEmptyDOMElement();
    await joinHousehold();
    expect(await screen.findByRole('button', { name: 'Sync now' })).toBeEnabled();
    expect(screen.getByTestId('last-sync')).toHaveTextContent('Never');
  });

  it('"Sync now" starts a sync, shows Syncing… and then the result (US-104 AC2)', async () => {
    await joinHousehold();
    const fake = fakeEngine();
    render(<SyncPanel database={db} engine={fake.engine} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Sync now' }));
    expect(fake.sync).toHaveBeenCalledWith('manual');
    expect(screen.getByRole('button', { name: 'Syncing…' })).toBeDisabled();

    await db.syncState.update(SYNC_STATE_KEY, { lastSyncAt: '2027-01-05T10:00:00.000Z' });
    await fake.finish({ kind: 'synced', uploaded: 2, downloaded: 3 });
    expect(screen.getByRole('button', { name: 'Sync now' })).toBeEnabled();
    expect(screen.getByTestId('sync-result')).toHaveTextContent('Up to date: 2 sent, 3 received.');
    expect(await screen.findByTestId('last-sync')).toHaveTextContent('5 Jan 2027');
  });

  it.each([
    [
      { kind: 'skipped', reason: 'offline' },
      'Offline: changes will sync when you are back online.',
    ],
    [{ kind: 'skipped', reason: 'sign-in-needed' }, 'Sign in to Google again to sync.'],
    [
      { kind: 'failed', error: new Error('Google Drive request failed (500).') },
      'Google Drive request failed (500).',
    ],
    [{ kind: 'failed', error: 'weird' }, 'Sync failed.'],
  ] as [SyncOutcome, string][])('explains the outcome %o', async (outcome, text) => {
    await joinHousehold();
    const fake = fakeEngine();
    render(<SyncPanel database={db} engine={fake.engine} />);
    await screen.findByRole('button', { name: 'Sync now' });
    await fake.set({ last: outcome });
    expect(screen.getByTestId('sync-result')).toHaveTextContent(text);
  });

  it('shows nothing extra for a device without a household outcome', async () => {
    await joinHousehold();
    const fake = fakeEngine();
    render(<SyncPanel database={db} engine={fake.engine} />);
    await screen.findByRole('button', { name: 'Sync now' });
    await fake.set({ last: { kind: 'skipped', reason: 'no-household' } });
    expect(screen.queryByTestId('sync-result')).toBeNull();
  });
});
