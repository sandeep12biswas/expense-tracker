import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SyncBadge } from '../../src/components/SyncBadge';
import { SYNC_STATE_KEY, getSyncState } from '../../src/db/device';
import { createRepo } from '../../src/db/repo';
import type { ExpenseDB } from '../../src/db/schema';
import type { SyncEngine, SyncEngineState, SyncOutcome } from '../../src/sync/engine';
import { GoogleAuthError, type GoogleAuth } from '../../src/sync/googleAuth';
import { freshDbName, openDb } from './dbHelpers';

function fakeEngine(initial: Partial<SyncEngineState> = {}) {
  let state: SyncEngineState = {
    running: false,
    last: null,
    failures: 0,
    retryAt: null,
    trigger: null,
    ...initial,
  };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<SyncEngineState>) =>
    act(() => {
      state = { ...state, ...patch };
      listeners.forEach((l) => l());
    });
  const sync = vi.fn(async (): Promise<SyncOutcome> => {
    const outcome: SyncOutcome = { kind: 'synced', uploaded: 0, downloaded: 0 };
    state = { ...state, last: outcome, failures: 0, retryAt: null };
    listeners.forEach((l) => l());
    return outcome;
  });
  const engine = {
    getState: () => state,
    subscribe: (l: () => void) => (listeners.add(l), () => void listeners.delete(l)),
    sync,
    schedule: vi.fn(),
    start: vi.fn(() => () => {}),
  } as unknown as SyncEngine;
  return { engine, sync, set };
}

function fakeAuth(connect: () => Promise<unknown> = async () => ({})) {
  return {
    connect: vi.fn(connect),
    isConfigured: true,
    getSession: () => null,
    disconnect: vi.fn(),
  } as unknown as GoogleAuth & {
    connect: ReturnType<typeof vi.fn>;
  };
}

describe('SyncBadge (US-107)', () => {
  let db: ExpenseDB;
  beforeEach(async () => {
    db = openDb(freshDbName());
    await getSyncState(db);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await db.delete();
  });

  const inHousehold = () =>
    db.syncState.update(SYNC_STATE_KEY, {
      householdRef: {
        provider: 'gdrive',
        householdId: 'h',
        name: 'Family',
        folderId: 'f',
        deviceFolderId: 'd',
      },
    });
  const badge = () => screen.getByTestId('sync-badge');

  it('says Not syncing before the device is in a household', async () => {
    render(<SyncBadge database={db} engine={fakeEngine().engine} auth={fakeAuth()} />);
    expect(badge()).toHaveTextContent('Not syncing');
  });

  it('AC2: follows the state: Synced, Pending (n), Syncing, Error', async () => {
    await inHousehold();
    const fake = fakeEngine();
    render(<SyncBadge database={db} engine={fake.engine} auth={fakeAuth()} />);
    expect(await screen.findByText('Synced')).toBeInTheDocument();

    await createRepo(db).putMany('monthlyIncome', [
      { id: '2027-01', amountPaise: 1, notes: '' },
      { id: '2027-02', amountPaise: 1, notes: '' },
    ]);
    expect(await screen.findByText('Pending (2)')).toBeInTheDocument();
    await fake.set({ running: true });
    expect(badge()).toHaveTextContent('Syncing');
    expect(badge()).toHaveAccessibleName('Sync status: Syncing');
    await fake.set({ running: false, last: { kind: 'failed', error: new Error('Boom') } });
    expect(badge()).toHaveTextContent('Error');
  });

  it('AC2: shows Offline when the network is gone', async () => {
    await inHousehold();
    render(<SyncBadge database={db} engine={fakeEngine().engine} auth={fakeAuth()} />);
    await screen.findByText('Synced');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => void window.dispatchEvent(new Event('offline')));
    expect(badge()).toHaveTextContent('Offline');
  });

  it('AC3: tapping Sign-in needed explains it and signs in, then syncs', async () => {
    await inHousehold();
    const fake = fakeEngine({ last: { kind: 'skipped', reason: 'sign-in-needed' } });
    const auth = fakeAuth();
    render(<SyncBadge database={db} engine={fake.engine} auth={auth} />);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Sync status: Sign-in needed' }),
    );

    expect(screen.getByRole('dialog', { name: 'Sync help' })).toHaveTextContent(
      'Your Google sign-in has expired (it lasts about an hour). Your changes are safe on this device and will sync as soon as you sign in again.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Sign in to Google' }));
    expect(auth.connect).toHaveBeenCalledTimes(1);
    expect(fake.sync).toHaveBeenCalledWith('manual');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(badge()).toHaveTextContent('Synced');
  });

  it('AC3: a failed sign-in is explained and the help stays open', async () => {
    await inHousehold();
    const fake = fakeEngine({ last: { kind: 'skipped', reason: 'sign-in-needed' } });
    const auth = fakeAuth(async () => {
      throw new GoogleAuthError('cancelled', 'Sign-in was cancelled.');
    });
    render(<SyncBadge database={db} engine={fake.engine} auth={auth} />);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Sync status: Sign-in needed' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Sign in to Google' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign-in was cancelled.');
    expect(fake.sync).not.toHaveBeenCalled();
  });

  it('AC3: tapping Error shows the problem, when it retries, and Try again', async () => {
    await inHousehold();
    const retryAt = new Date('2027-01-05T10:30:00').getTime();
    const fake = fakeEngine({
      last: { kind: 'failed', error: new Error('Google Drive request failed (500).') },
      failures: 1,
      retryAt,
    });
    render(<SyncBadge database={db} engine={fake.engine} auth={fakeAuth()} />);
    const button = await screen.findByRole('button', { name: 'Sync status: Error' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');

    const help = screen.getByRole('dialog', { name: 'Sync help' });
    expect(help).toHaveTextContent("Sync didn't work: Google Drive request failed (500).");
    expect(help).toHaveTextContent(/The app will try again by itself at 10:30\s?am\./i);
    expect(help).toHaveTextContent('Your changes are safe on this device.');
    await userEvent.click(screen.getByRole('button', { name: 'Try again now' }));
    expect(fake.sync).toHaveBeenCalledWith('manual');
    expect(badge()).toHaveTextContent('Synced');
  });

  describe('US-108: Sync now from the header', () => {
    it('AC1: tapping the badge when Synced starts a sync, without opening any help', async () => {
      await inHousehold();
      const fake = fakeEngine();
      render(<SyncBadge database={db} engine={fake.engine} auth={fakeAuth()} />);
      const button = await screen.findByRole('button', {
        name: 'Sync status: Synced. Tap to sync now',
      });
      expect(button).toHaveAttribute('title', 'Sync now');
      await userEvent.click(button);
      expect(fake.sync).toHaveBeenCalledWith('manual');
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(button).not.toHaveAttribute('aria-expanded');
    });

    it('AC1: tapping Pending (n) syncs too', async () => {
      await inHousehold();
      await createRepo(db).put('monthlyIncome', { id: '2027-01', amountPaise: 1, notes: '' });
      const fake = fakeEngine();
      render(<SyncBadge database={db} engine={fake.engine} auth={fakeAuth()} />);
      await userEvent.click(
        await screen.findByRole('button', { name: 'Sync status: Pending (1). Tap to sync now' }),
      );
      expect(fake.sync).toHaveBeenCalledTimes(1);
    });

    it('AC2: shows Syncing (and is disabled) while it runs, then the result, which is announced', async () => {
      await inHousehold();
      let finish: (o: SyncOutcome) => void = () => {};
      const fake = fakeEngine();
      fake.sync.mockImplementation(
        () =>
          new Promise<SyncOutcome>((resolve) => {
            void fake.set({ running: true });
            finish = (o) => {
              void fake.set({ running: false, last: o });
              resolve(o);
            };
          }),
      );
      render(<SyncBadge database={db} engine={fake.engine} auth={fakeAuth()} />);
      await userEvent.click(await screen.findByRole('button', { name: /Synced/ }));
      expect(badge()).toHaveTextContent('Syncing');
      expect(badge()).toBeDisabled();

      await act(async () =>
        finish({ kind: 'failed', error: new Error('Google Drive request failed (500).') }),
      );
      expect(badge()).toHaveTextContent('Error');
      expect(badge()).toBeEnabled();
      expect(screen.getByRole('status')).toHaveTextContent(
        'Sync failed. Tap the sync status for details.',
      );
    });

    it.each<[SyncOutcome, string]>([
      [{ kind: 'synced', uploaded: 1, downloaded: 2 }, 'Sync complete.'],
      [
        { kind: 'skipped', reason: 'offline' },
        'You are offline. Changes will sync when you are back online.',
      ],
      [{ kind: 'skipped', reason: 'sign-in-needed' }, 'Sign in to Google again to sync.'],
      [{ kind: 'skipped', reason: 'no-household' }, ''],
    ])('announces the result %o', async (outcome, text) => {
      await inHousehold();
      const fake = fakeEngine();
      fake.sync.mockResolvedValue(outcome);
      render(<SyncBadge database={db} engine={fake.engine} auth={fakeAuth()} />);
      await userEvent.click(await screen.findByRole('button', { name: /Synced/ }));
      expect(screen.getByRole('status')).toHaveTextContent(text);
    });

    it('does nothing when tapped offline or outside a household', async () => {
      const fake = fakeEngine();
      render(<SyncBadge database={db} engine={fake.engine} auth={fakeAuth()} />);
      await userEvent.click(
        await screen.findByRole('button', { name: 'Sync status: Not syncing' }),
      );
      await inHousehold();
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      act(() => void window.dispatchEvent(new Event('offline')));
      await userEvent.click(await screen.findByRole('button', { name: 'Sync status: Offline' }));
      expect(fake.sync).not.toHaveBeenCalled();
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });
});
