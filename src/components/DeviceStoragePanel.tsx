import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { SYNC_STATE_KEY } from '../db/device';
import type { ExpenseDB } from '../db/schema';
import type { StorageStatus } from '../db/storage';

const STATUS_LABELS: Record<StorageStatus | 'checking', string> = {
  checking: 'Checking…',
  persistent: 'Persistent',
  'best-effort': 'Best effort (the browser may clear it)',
  unsupported: 'Not supported by this browser',
};

export interface DeviceStoragePanelProps {
  database: ExpenseDB;
  storageStatus: Promise<StorageStatus>;
}

/** Shows what this device holds locally: storage durability, device id, unsynced changes, data. */
export function DeviceStoragePanel({ database, storageStatus }: DeviceStoragePanelProps) {
  const [status, setStatus] = useState<StorageStatus | 'checking'>('checking');
  const syncState = useLiveQuery(() => database.syncState.get(SYNC_STATE_KEY), [database]);
  const pending = useLiveQuery(() => database.outbox.count(), [database]);
  const transactions = useLiveQuery(
    () => database.transactions.filter((t) => !t.deleted).count(),
    [database],
  );

  useEffect(() => {
    let current = true;
    void storageStatus.then((value) => {
      if (current) setStatus(value);
    });
    return () => {
      current = false;
    };
  }, [storageStatus]);

  return (
    <section className="panel" aria-labelledby="device-panel-title">
      <h2 id="device-panel-title">This device</h2>
      <dl>
        <div>
          <dt>Storage</dt>
          <dd data-testid="storage-status">{STATUS_LABELS[status]}</dd>
        </div>
        <div>
          <dt>Device ID</dt>
          <dd data-testid="device-id">{syncState?.deviceId ?? '…'}</dd>
        </div>
        <div>
          <dt>Pending changes</dt>
          <dd data-testid="pending-changes">{pending ?? '…'}</dd>
        </div>
        <div>
          <dt>Transactions</dt>
          <dd data-testid="transaction-count">{transactions ?? '…'}</dd>
        </div>
      </dl>
    </section>
  );
}
