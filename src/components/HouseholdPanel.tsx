import { useLiveQuery } from 'dexie-react-hooks';
import { useId, useState } from 'react';
import { SYNC_STATE_KEY } from '../db/device';
import type { ExpenseDB } from '../db/schema';
import { ACCOUNT_SETTING_KEY } from '../sync/googleAuth';
import { DriveError } from '../sync/googleDrive';
import { HouseholdError, createHousehold } from '../sync/household';
import { DEFAULT_HOUSEHOLD_NAME, type SyncProvider } from '../sync/provider';

export interface HouseholdPanelProps {
  database: ExpenseDB;
  provider: SyncProvider;
}

function messageFor(error: unknown): string {
  if (error instanceof HouseholdError || error instanceof DriveError) return error.message;
  return 'Something went wrong. Try again.';
}

/** Create a household (FR-02). Stand-in for Setup step 3 until the setup flow exists. */
export function HouseholdPanel({ database, provider }: HouseholdPanelProps) {
  const connected = useLiveQuery(
    async () => Boolean(await database.settings.get(ACCOUNT_SETTING_KEY)),
    [database],
  );
  const household = useLiveQuery(
    async () => (await database.syncState.get(SYNC_STATE_KEY))?.householdRef ?? null,
    [database],
  );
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
            {busy ? 'Creating…' : 'Create household'}
          </button>
        </form>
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
