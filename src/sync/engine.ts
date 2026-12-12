/**
 * The sync engine (02-architecture §7.3, 03-design §4.3–4.6): decides *when* to sync and makes
 * sure only one sync runs at a time. A sync pushes this device's outbox, then pulls everyone
 * else's batches. Sync only runs while the app is open: there is no background sync, which iOS
 * doesn't allow anyway (C-3).
 */
import { liveQuery } from 'dexie';
import { SYNC_STATE_KEY, getSyncState } from '../db/device';
import type { ExpenseDB } from '../db/schema';
import { DriveError } from './googleDrive';
import type { SyncProvider } from './provider';
import { pullAll } from './pull';
import { pushOutbox } from './push';

/** Wait after the last local write before uploading, so a burst of edits goes in one batch. */
export const WRITE_DEBOUNCE_MS = 5_000;
/** Poll for other devices' changes this often while the app is visible (NFR-07: ≤ 2 minutes). */
export const POLL_INTERVAL_MS = 120_000;
/** Retry delays after consecutive failures (§4.6): 30 s → 1 m → 2 m → 5 m, then every 15 m. */
export const BACKOFF_MS = [30_000, 60_000, 120_000, 300_000, 900_000] as const;

export type SyncTrigger = 'start' | 'online' | 'write' | 'poll' | 'visible' | 'manual' | 'retry';

const DEFERRED_DURING_BACKOFF = new Set<SyncTrigger>(['poll', 'visible', 'write']);

export type SyncOutcome =
  | { kind: 'synced'; uploaded: number; downloaded: number }
  | { kind: 'skipped'; reason: 'no-household' | 'offline' | 'sign-in-needed' }
  | { kind: 'failed'; error: unknown };

export interface SyncEngineState {
  /** A sync is running right now. */
  running: boolean;
  /** Result of the last finished sync, or null before the first one. */
  last: SyncOutcome | null;
  /** Consecutive failures; drives the backoff. */
  failures: number;
  /** When the next automatic retry happens after a failure (epoch ms), or null. */
  retryAt: number | null;
  /** What started the current or last sync. */
  trigger: SyncTrigger | null;
}

interface Timers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(id: unknown): void;
}

/** Web Locks name: only one sync runs per device, even with the app open in several tabs. */
export const SYNC_LOCK = 'expense-tracker-sync';

/** The part of the Web Locks API (`navigator.locks`) the engine uses. */
export interface SyncLocks {
  request<T>(name: string, callback: () => Promise<T>): Promise<T>;
}

export interface SyncEngineOptions {
  db: ExpenseDB;
  provider: SyncProvider;
  /** Whether a Google access token is available now. */
  hasSession: () => boolean;
  isOnline?: () => boolean;
  now?: () => number;
  timers?: Timers;
  /** Where `online` and `visibilitychange` events come from. */
  win?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  doc?: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>;
  /**
   * Cross-tab lock. Without it two tabs could upload the same outbox at once and create two
   * batch files with the same name. Defaults to `navigator.locks` where the browser has it.
   */
  locks?: SyncLocks | null;
}

export function createSyncEngine({
  db,
  provider,
  hasSession,
  isOnline = () => navigator.onLine,
  now = Date.now,
  timers = {
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: (id) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>),
    setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
    clearInterval: (id) => globalThis.clearInterval(id as ReturnType<typeof setInterval>),
  },
  win = window,
  doc = document,
  locks = (globalThis.navigator as { locks?: SyncLocks } | undefined)?.locks ?? null,
}: SyncEngineOptions) {
  let state: SyncEngineState = {
    running: false,
    last: null,
    failures: 0,
    retryAt: null,
    trigger: null,
  };
  const listeners = new Set<() => void>();
  let current: Promise<SyncOutcome> | null = null;
  let again = false;
  let debounceTimer: unknown = null;
  let retryTimer: unknown = null;

  function set(patch: Partial<SyncEngineState>) {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  }

  function runOnce(): Promise<SyncOutcome> {
    return locks ? locks.request(SYNC_LOCK, runLocked) : runLocked();
  }

  async function runLocked(): Promise<SyncOutcome> {
    const { householdRef } = await getSyncState(db);
    if (!householdRef) return { kind: 'skipped', reason: 'no-household' };
    if (!isOnline()) return { kind: 'skipped', reason: 'offline' };
    if (!hasSession()) return { kind: 'skipped', reason: 'sign-in-needed' };
    try {
      // Push first, then pull (§4.4).
      const pushed = await pushOutbox(db, provider, () => new Date(now()));
      const pulled = await pullAll(db, provider, now);
      await db.syncState.update(SYNC_STATE_KEY, {
        lastSyncAt: new Date(now()).toISOString(),
        lastError: null,
      });
      return { kind: 'synced', uploaded: pushed.changes, downloaded: pulled.changes };
    } catch (error) {
      if (error instanceof DriveError && error.code === 'sign-in-needed') {
        return { kind: 'skipped', reason: 'sign-in-needed' };
      }
      await db.syncState.update(SYNC_STATE_KEY, {
        lastError: error instanceof Error ? error.message : String(error),
      });
      return { kind: 'failed', error };
    }
  }

  function settle(outcome: SyncOutcome) {
    if (retryTimer !== null) timers.clearTimeout(retryTimer);
    retryTimer = null;
    if (outcome.kind === 'failed') {
      const failures = state.failures + 1;
      const delay = BACKOFF_MS[Math.min(failures, BACKOFF_MS.length) - 1]!;
      retryTimer = timers.setTimeout(() => {
        retryTimer = null;
        void sync('retry');
      }, delay);
      set({ running: false, last: outcome, failures, retryAt: now() + delay });
    } else {
      set({ running: false, last: outcome, failures: 0, retryAt: null });
    }
  }

  /**
   * Runs a sync now. If one is already running, it runs once more when that finishes (changes
   * may have arrived meanwhile) and both callers get the final result.
   */
  function sync(trigger: SyncTrigger = 'manual'): Promise<SyncOutcome> {
    // While backing off after a failure, routine triggers wait for the scheduled retry; the
    // user ("Sync now") and a returning network still try straight away.
    if (retryTimer !== null && DEFERRED_DURING_BACKOFF.has(trigger) && state.last) {
      return Promise.resolve(state.last);
    }
    if (current) {
      again = true;
      return current;
    }
    set({ running: true, trigger });
    current = (async () => {
      let outcome: SyncOutcome;
      do {
        again = false;
        outcome = await runOnce();
      } while (again && outcome.kind === 'synced');
      return outcome;
    })()
      .catch((error: unknown): SyncOutcome => ({ kind: 'failed', error }))
      .then((outcome) => {
        current = null;
        settle(outcome);
        return outcome;
      });
    return current;
  }

  /** Syncs once the device has been quiet for WRITE_DEBOUNCE_MS. */
  function schedule() {
    if (debounceTimer !== null) timers.clearTimeout(debounceTimer);
    debounceTimer = timers.setTimeout(() => {
      debounceTimer = null;
      void sync('write');
    }, WRITE_DEBOUNCE_MS);
  }

  /** Starts the automatic triggers; returns a function that stops them. */
  function start(): () => void {
    const visible = () => doc.visibilityState === 'visible';
    const onOnline = () => void sync('online');
    const onVisibility = () => {
      if (visible()) void sync('visible');
    };
    win.addEventListener('online', onOnline);
    doc.addEventListener('visibilitychange', onVisibility);
    const poll = timers.setInterval(() => {
      if (visible()) void sync('poll');
    }, POLL_INTERVAL_MS);

    // A local write adds to the outbox: upload it shortly after.
    let lastCount: number | null = null;
    const subscription = liveQuery(() => db.outbox.count()).subscribe({
      next: (count) => {
        if (lastCount !== null && count > lastCount) schedule();
        lastCount = count;
      },
      error: () => {},
    });

    void sync('start');

    return () => {
      win.removeEventListener('online', onOnline);
      doc.removeEventListener('visibilitychange', onVisibility);
      timers.clearInterval(poll);
      subscription.unsubscribe();
      for (const timer of [debounceTimer, retryTimer]) {
        if (timer !== null) timers.clearTimeout(timer);
      }
      debounceTimer = null;
      retryTimer = null;
    };
  }

  return {
    sync,
    schedule,
    start,
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export type SyncEngine = ReturnType<typeof createSyncEngine>;
