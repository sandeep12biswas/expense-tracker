import {
  AlertTriangle,
  Check,
  CircleOff,
  CloudOff,
  CloudUpload,
  KeyRound,
  RefreshCw,
  type LucideIcon,
} from 'lucide-react';
import type { SyncStatus } from '../sync/status';

/** Icons per sync state, 04-ui-design §2.5. */
const SYNC_ICONS: Record<SyncStatus['kind'], LucideIcon> = {
  'not-syncing': CircleOff,
  synced: Check,
  pending: CloudUpload,
  syncing: RefreshCw,
  offline: CloudOff,
  'sign-in-needed': KeyRound,
  error: AlertTriangle,
};

export function SyncStatusIcon({ kind, size = 16 }: { kind: SyncStatus['kind']; size?: number }) {
  const Icon = SYNC_ICONS[kind];
  return (
    <Icon
      aria-hidden="true"
      size={size}
      strokeWidth={2}
      className={kind === 'syncing' ? 'spin shrink-0' : 'shrink-0'}
    />
  );
}
