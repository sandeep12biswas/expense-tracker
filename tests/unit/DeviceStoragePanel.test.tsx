import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DeviceStoragePanel } from '../../src/components/DeviceStoragePanel';
import { getSyncState } from '../../src/db/device';
import { createRepo } from '../../src/db/repo';
import type { ExpenseDB } from '../../src/db/schema';
import type { StorageStatus } from '../../src/db/storage';
import { freshDbName, openDb } from './dbHelpers';

describe('DeviceStoragePanel', () => {
  let db: ExpenseDB;
  beforeEach(() => {
    db = openDb(freshDbName());
  });
  afterEach(async () => {
    await db.delete();
  });

  it.each<[StorageStatus, string]>([
    ['persistent', 'Persistent'],
    ['best-effort', 'Best effort (the browser may clear it)'],
    ['unsupported', 'Not supported by this browser'],
  ])('shows the %s storage status (AC1)', async (status, label) => {
    render(<DeviceStoragePanel database={db} storageStatus={Promise.resolve(status)} />);
    await waitFor(() => expect(screen.getByTestId('storage-status')).toHaveTextContent(label));
  });

  it('shows "Checking…" until the request finishes', () => {
    render(<DeviceStoragePanel database={db} storageStatus={new Promise(() => {})} />);
    expect(screen.getByTestId('storage-status')).toHaveTextContent('Checking…');
  });

  it('shows the device id and a live count of pending changes (AC3)', async () => {
    const { deviceId } = await getSyncState(db);
    render(<DeviceStoragePanel database={db} storageStatus={Promise.resolve('persistent')} />);

    await waitFor(() => expect(screen.getByTestId('device-id')).toHaveTextContent(deviceId));
    await waitFor(() => expect(screen.getByTestId('pending-changes')).toHaveTextContent('0'));

    await createRepo(db).put('monthlyIncome', {
      id: '2027-01',
      amountPaise: 10_000_000,
      notes: '',
    });
    await waitFor(() => expect(screen.getByTestId('pending-changes')).toHaveTextContent('1'));
  });
});
