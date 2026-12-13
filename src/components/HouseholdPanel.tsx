import { useLiveQuery } from 'dexie-react-hooks';
import { useId, useState } from 'react';
import { SYNC_STATE_KEY } from '../db/device';
import type { ExpenseDB } from '../db/schema';
import { ACCOUNT_SETTING_KEY } from '../sync/googleAuth';
import { DriveError } from '../sync/googleDrive';
import { PickerError, type PickFolder } from '../sync/googlePicker';
import {
  HouseholdError,
  createHousehold,
  joinHousehold,
  type LocalDataChoice,
} from '../sync/household';
import { BatchFormatError } from '../sync/pull';
import { DEFAULT_HOUSEHOLD_NAME, InvalidHouseholdError, type SyncProvider } from '../sync/provider';

export interface HouseholdPanelProps {
  database: ExpenseDB;
  provider: SyncProvider;
  /** Opens the Google Drive folder picker (US-103). */
  pickFolder: PickFolder;
}

function messageFor(error: unknown): string {
  if (
    error instanceof HouseholdError ||
    error instanceof DriveError ||
    error instanceof InvalidHouseholdError ||
    error instanceof PickerError ||
    error instanceof BatchFormatError
  ) {
    return error.message;
  }
  return 'Something went wrong. Try again.';
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Create (FR-02) or join (FR-03) a household. Stand-in for Setup step 3 until the setup flow exists. */
export function HouseholdPanel({ database, provider, pickFolder }: HouseholdPanelProps) {
  const connected = useLiveQuery(
    async () => Boolean(await database.settings.get(ACCOUNT_SETTING_KEY)),
    [database],
  );
  const household = useLiveQuery(
    async () => (await database.syncState.get(SYNC_STATE_KEY))?.householdRef ?? null,
    [database],
  );
  const pending = useLiveQuery(() => database.outbox.count(), [database]) ?? 0;
  const [localData, setLocalData] = useState<LocalDataChoice>('merge');
  const [name, setName] = useState(DEFAULT_HOUSEHOLD_NAME);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const inputId = useId();

  if (!connected && !household) return null;

  async function create() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await createHousehold(database, provider, { name });
      const uploaded = `${result.uploadedChanges} ${result.uploadedChanges === 1 ? 'change' : 'changes'} uploaded`;
      if (result.uploadError) {
        setError(
          `Household created, but not everything could be uploaded yet (${uploaded}). ${messageFor(result.uploadError)}`,
        );
      } else {
        setNotice(`Household created in your Google Drive. ${uploaded}.`);
      }
    } catch (cause) {
      setError(messageFor(cause));
    } finally {
      setBusy(false);
    }
  }

  async function join() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const folderId = await pickFolder();
      if (!folderId) return;
      const result = await joinHousehold(database, provider, {
        folderId,
        localData: pending > 0 ? localData : 'merge',
      });
      const summary = [
        `${plural(result.downloadedChanges, 'change')} downloaded`,
        ...(result.uploadedChanges
          ? [`${plural(result.uploadedChanges, 'change')} from this device added`]
          : []),
      ].join(', ');
      if (result.syncError) {
        setError(
          `Joined "${result.household.name}", but not everything could be synced yet (${summary}). ${messageFor(result.syncError)}`,
        );
      } else {
        setNotice(`Joined "${result.household.name}". ${summary}.`);
      }
    } catch (cause) {
      setError(messageFor(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" aria-labelledby="household-panel-title">
      <h2 id="household-panel-title">Household</h2>
      {household ? (
        <p data-testid="household-name">
          Household <strong>{household.name}</strong> in Google Drive
        </p>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
        >
          <p className="hint">Create a shared folder in your Drive for your family&apos;s data.</p>
          <label htmlFor={inputId} className="label">
            Folder name
          </label>
          <input
            id={inputId}
            className="input"
            value={name}
            maxLength={100}
            onChange={(event) => setName(event.target.value)}
          />
          <button type="submit" className="button primary" disabled={busy}>
            {busy ? 'Working…' : 'Create household'}
          </button>
        </form>
      )}
      {!household && (
        <div className="join" role="group" aria-labelledby={`${inputId}-join`}>
          <p className="hint" id={`${inputId}-join`}>
            Or join the household folder someone in your family shared with you.
          </p>
          {pending > 0 && (
            <fieldset className="choice">
              <legend>
                This device has {plural(pending, 'change')} not in any household yet. When joining:
              </legend>
              <label>
                <input
                  type="radio"
                  name={`${inputId}-local`}
                  checked={localData === 'merge'}
                  onChange={() => setLocalData('merge')}
                />{' '}
                Add them to the household
              </label>
              <label>
                <input
                  type="radio"
                  name={`${inputId}-local`}
                  checked={localData === 'discard'}
                  onChange={() => setLocalData('discard')}
                />{' '}
                Discard them
              </label>
            </fieldset>
          )}
          <button type="button" className="button" disabled={busy} onClick={() => void join()}>
            Join existing household
          </button>
        </div>
      )}
      {notice && (
        <p className="hint" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
