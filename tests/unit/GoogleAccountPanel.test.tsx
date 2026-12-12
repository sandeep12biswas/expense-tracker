import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GoogleAccountPanel } from '../../src/components/GoogleAccountPanel';
import type { ExpenseDB } from '../../src/db/schema';
import { DRIVE_FILE_SCOPE, createGoogleAuth } from '../../src/sync/googleAuth';
import { freshDbName, openDb } from './dbHelpers';
import { aboutResponse, fakeGis, memorySession, type FakeOutcome } from './fakeGis';

describe('GoogleAccountPanel', () => {
  let db: ExpenseDB;
  beforeEach(() => {
    db = openDb(freshDbName());
  });
  afterEach(async () => {
    await db.delete();
  });

  function setup(
    outcome?: FakeOutcome,
    clientId: string | null = 'id.apps.googleusercontent.com',
    onConnected?: () => void,
  ) {
    const gis = fakeGis(outcome);
    const auth = createGoogleAuth({
      db,
      clientId: clientId ?? undefined,
      loadGis: async () => gis.oauth2,
      fetchFn: aboutResponse('family@example.com'),
      session: memorySession(),
      isOnline: () => true,
    });
    render(<GoogleAccountPanel database={db} auth={auth} onConnected={onConnected} />);
    return { gis };
  }

  it('connects on "Connect Google Drive" and then shows the account email (AC1, AC2, AC3)', async () => {
    const { gis } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Connect Google Drive' }));

    expect(gis.oauth2.initTokenClient).toHaveBeenCalledWith(
      expect.objectContaining({ scope: DRIVE_FILE_SCOPE }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('google-account')).toHaveTextContent(
        'Connected as family@example.com',
      ),
    );
    expect(screen.queryByRole('button', { name: 'Connect Google Drive' })).not.toBeInTheDocument();
  });

  it('reports a successful sign-in, so the app can sync straight away (US-107)', async () => {
    const onConnected = vi.fn();
    setup(undefined, undefined, onConnected);
    await userEvent.click(screen.getByRole('button', { name: 'Connect Google Drive' }));
    await waitFor(() => expect(onConnected).toHaveBeenCalledTimes(1));
  });

  it('does not report a failed sign-in', async () => {
    const onConnected = vi.fn();
    setup({ kind: 'error-callback', type: 'popup_closed' }, undefined, onConnected);
    await userEvent.click(screen.getByRole('button', { name: 'Connect Google Drive' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(onConnected).not.toHaveBeenCalled();
  });

  it('shows why sign-in failed and lets the user try again', async () => {
    setup({ kind: 'error-callback', type: 'popup_closed' });
    await userEvent.click(screen.getByRole('button', { name: 'Connect Google Drive' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign-in was cancelled.');
    expect(screen.getByRole('button', { name: 'Connect Google Drive' })).toBeEnabled();
  });

  it('disconnects', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Connect Google Drive' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByRole('button', { name: 'Connect Google Drive' })).toBeInTheDocument();
  });

  it('disables the button and explains when sign-in is not configured', () => {
    setup(undefined, null);
    expect(screen.getByRole('button', { name: 'Connect Google Drive' })).toBeDisabled();
    expect(screen.getByText(/isn't set up for this copy of the app/)).toBeInTheDocument();
  });
});
