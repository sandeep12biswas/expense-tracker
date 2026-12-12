import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HouseholdPanel } from '../../src/components/HouseholdPanel';
import { createRepo } from '../../src/db/repo';
import type { ExpenseDB } from '../../src/db/schema';
import { ACCOUNT_SETTING_KEY } from '../../src/sync/googleAuth';
import { createGoogleDrive } from '../../src/sync/googleDrive';
import { FakeDrive } from '../support/fakeDrive';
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
    return render(<HouseholdPanel database={db} provider={provider} />);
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
    render(<HouseholdPanel database={db} provider={provider} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Create household' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Household created, but not everything could be uploaded yet (0 changes uploaded).',
    );
  });
});
