import { useSyncExternalStore } from 'react';
import type { SyncEngine, SyncEngineState } from '../sync/engine';

/** The engine's live state, re-rendering when it changes. */
export function useSyncEngine(engine: SyncEngine): SyncEngineState {
  return useSyncExternalStore(engine.subscribe, engine.getState, engine.getState);
}
