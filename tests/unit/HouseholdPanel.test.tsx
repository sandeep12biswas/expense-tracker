import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HouseholdPanel } from '../../src/components/HouseholdPanel';
import { createRepo } from '../../src/db/repo';
import type { ExpenseDB } from '../../src/db/schema';
import { ACCOUNT_SETTING_KEY } from '../../src/sync/googleAuth';
import { createGoogleDrive } from '../../src/sync/googleDrive';
import { PickerError, type PickFolder } from '../../src/sync/googlePicker';
import { createHousehold } from '../../src/sync/household';
import { pushOutbox } from '../../src/sync/push';
import { FOLDER_MIME_TYPE, FakeDrive } from '../support/fakeDrive';
import { freshDbName, openDb } from './dbHelpers';

describe('HouseholdPanel', () => {
  let db: ExpenseDB;
  let drive: FakeDrive;

  beforeEach(() => {
    db = openDb(freshDbName());
    drive = new FakeDrive('tok');
  });
  afterEach(async () => {
    await db.delete();
  });

  function renderPanel(token: string | null = 'tok') {
    const provider = createGoogleDrive({ getAccessToken: () => token, fetchFn: drive.fetch });
    return render(
      <HouseholdPanel database={db} provider={provider} pickFolder={async () => null} />,
    );
  }

  const connect = () =>
    db.settings.put({
      key: ACCOUNT_SETTING_KEY,
      value: { email: 'owner@example.com', displayName: '', connectedAt: '' },
    });

  it('is hidden until a Google account is connected ("Given I am connected")', async () => {
    const view = renderPanel();
    await new Promise((r) => setTimeout(r, 50));
    expect(view.container).toBeEmptyDOMElement();
    await connect();
    expect(await screen.findByRole('button', { name: 'Create household' })).toBeInTheDocument();
  });

  it('creates the household with the default name and reports the upload (AC1, AC3)', async () => {
    await connect();
    await createRepo(db).put('monthlyIncome', { id: '2027-01', amountPaise: 100, notes: '' });
    renderPanel();

    expect(await screen.findByLabelText('Folder name')).toHaveValue('ExpenseTracker');
    await userEvent.click(screen.getByRole('button', { name: 'Create household' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Household created in your Google Drive. 1 change uploaded.',
    );
    expect(await screen.findByTestId('household-name')).toHaveTextContent(
      'Household ExpenseTracker in Google Drive',
    );
    expect(drive.findPath('ExpenseTracker', 'household.json')).toBeDefined();
  });

  it('uses the name I type (AC1)', async () => {
    await connect();
    renderPanel();
    const input = await screen.findByLabelText('Folder name');
    await userEvent.clear(input);
    await userEvent.type(input, 'Biswas Family');
    await userEvent.click(screen.getByRole('button', { name: 'Create household' }));
    expect(await screen.findByTestId('household-name')).toHaveTextContent('Biswas Family');
  });

  it('explains when the Google sign-in has expired', async () => {
    await connect();
    renderPanel(null);
    await userEvent.click(await screen.findByRole('button', { name: 'Create household' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Connect Google Drive again');
  });

  it('explains an invalid name', async () => {
    await connect();
    renderPanel();
    const input = await screen.findByLabelText('Folder name');
    await userEvent.clear(input);
    await userEvent.type(input, 'a/b');
    await userEvent.click(screen.getByRole('button', { name: 'Create household' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('cannot contain slashes');
  });

  it('says so when the folder was created but uploading failed', async () => {
    await connect();
    await createRepo(db).put('monthlyIncome', { id: '2027-01', amountPaise: 100, notes: '' });
    let manifestWritten = false;
    const provider = createGoogleDrive({
      getAccessToken: () => 'tok',
      fetchFn: async (input, init) => {
        if (String(input).includes('uploadType=multipart')) {
          if (manifestWritten) return new Response('{}', { status: 500 });
          manifestWritten = true;
        }
        return drive.fetch(input, init);
      },
    });
    render(<HouseholdPanel database={db} provider={provider} pickFolder={async () => null} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Create household' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Household created, but not everything could be uploaded yet (0 changes uploaded).',
    );
  });

  describe('join an existing household (US-103)', () => {
    async function sharedHousehold() {
      const ownerDb = openDb(freshDbName());
      const owner = createGoogleDrive({ getAccessToken: () => 'tok', fetchFn: drive.fetch });
      const { household } = await createHousehold(ownerDb, owner, { name: 'Biswas Family' });
      await createRepo(ownerDb).put('monthlyIncome', {
        id: '2027-01',
        amountPaise: 100,
        notes: '',
      });
      await pushOutbox(ownerDb, owner);
      await ownerDb.delete();
      return household.folderId;
    }
    const renderJoin = (pickFolder: PickFolder) =>
      render(
        <HouseholdPanel
          database={db}
          provider={createGoogleDrive({ getAccessToken: () => 'tok', fetchFn: drive.fetch })}
          pickFolder={pickFolder}
        />,
      );

    it('joins the folder I pick and reports what was downloaded (AC1)', async () => {
      await connect();
      const folderId = await sharedHousehold();
      const pick = vi.fn(async () => folderId);
      renderJoin(pick);

      await userEvent.click(await screen.findByRole('button', { name: 'Join existing household' }));
      expect(await screen.findByRole('status')).toHaveTextContent(
        'Joined "Biswas Family". 1 change downloaded.',
      );
      expect(await screen.findByTestId('household-name')).toHaveTextContent(
        'Household Biswas Family in Google Drive',
      );
      expect((await db.monthlyIncome.get('2027-01'))?.amountPaise).toBe(100);
      expect(pick).toHaveBeenCalledTimes(1);
    });

    it('shows a clear error for a folder that is not a household (AC3)', async () => {
      await connect();
      const folder = drive.add({ name: 'Photos', mimeType: FOLDER_MIME_TYPE });
      renderJoin(async () => folder.id);
      await userEvent.click(await screen.findByRole('button', { name: 'Join existing household' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        "This folder isn't an Expense Tracker household (there is no household.json in it).",
      );
      expect(screen.getByRole('button', { name: 'Join existing household' })).toBeEnabled();
    });

    it('does nothing when the picker is closed', async () => {
      await connect();
      renderJoin(async () => null);
      await userEvent.click(await screen.findByRole('button', { name: 'Join existing household' }));
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.queryByRole('status')).toBeNull();
      expect(screen.getByRole('button', { name: 'Join existing household' })).toBeEnabled();
    });

    it('explains a picker problem', async () => {
      await connect();
      renderJoin(async () => {
        throw new PickerError("Couldn't open the Google Drive folder picker.");
      });
      await userEvent.click(await screen.findByRole('button', { name: 'Join existing household' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        "Couldn't open the Google Drive folder picker.",
      );
    });

    it('asks what to do with changes already on this device, and can discard them', async () => {
      await connect();
      const folderId = await sharedHousehold();
      await createRepo(db).put('monthlyIncome', { id: '2026-12', amountPaise: 5, notes: '' });
      renderJoin(async () => folderId);

      const merge = await screen.findByRole('radio', { name: 'Add them to the household' });
      expect(merge).toBeChecked();
      expect(
        screen.getByText(/This device has 1 change not in any household yet/),
      ).toBeInTheDocument();
      await userEvent.click(screen.getByRole('radio', { name: 'Discard them' }));
      await userEvent.click(screen.getByRole('button', { name: 'Join existing household' }));

      expect(await screen.findByRole('status')).toHaveTextContent(
        'Joined "Biswas Family". 1 change downloaded.',
      );
      expect(await db.monthlyIncome.get('2026-12')).toBeUndefined();
    });

    it('merges them by default and says so', async () => {
      await connect();
      const folderId = await sharedHousehold();
      await createRepo(db).put('monthlyIncome', { id: '2026-12', amountPaise: 5, notes: '' });
      renderJoin(async () => folderId);
      await userEvent.click(await screen.findByRole('button', { name: 'Join existing household' }));
      expect(await screen.findByRole('status')).toHaveTextContent(
        'Joined "Biswas Family". 1 change downloaded, 1 change from this device added.',
      );
    });

    it('says so when it joined but the download did not finish', async () => {
      await connect();
      const folderId = await sharedHousehold();
      let downloads = 0;
      render(
        <HouseholdPanel
          database={db}
          provider={createGoogleDrive({
            getAccessToken: () => 'tok',
            fetchFn: async (input, init) => {
              if (String(input).includes('alt=media') && ++downloads === 2)
                return new Response('{}', { status: 500 });
              return drive.fetch(input, init);
            },
          })}
          pickFolder={async () => folderId}
        />,
      );
      await userEvent.click(await screen.findByRole('button', { name: 'Join existing household' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Joined "Biswas Family", but not everything could be synced yet (0 changes downloaded). Google Drive request failed (500).',
      );
    });
  });
});
