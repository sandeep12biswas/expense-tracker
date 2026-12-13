import Dexie, { type EntityTable } from 'dexie';
import type { Paise } from '../lib/money';

export const DB_NAME = 'expense-tracker';

/** Fields on every synced row (03-design §2.1). */
export interface SyncedRow {
  id: string;
  /** HLC of the last write. */
  hlc: string;
  /** Tombstone: deleted rows are hidden, never physically removed in v1. */
  deleted: boolean;
  /** Device name of the last writer, for display. */
  updatedBy: string;
}

export type NeedWant = 'need' | 'want';

export interface Category extends SyncedRow {
  name: string;
  icon: string;
  kind: NeedWant;
  monthlyBudgetPaise: Paise;
  excludeFromSpend: boolean;
  sortOrder: number;
  archived: boolean;
}

export interface Transaction extends SyncedRow {
  /** Local date `YYYY-MM-DD`. */
  date: string;
  description: string;
  /** Always > 0; the sign comes from `direction`. */
  amountPaise: Paise;
  direction: 'debit' | 'credit';
  categoryId: string | null;
  needWantOverride: NeedWant | null;
  notes: string;
  source: 'manual' | 'csv' | 'pdf';
  importBatchId: string | null;
  account: string;
  dedupeHash: string;
  createdBy: string;
  countAsIncome: boolean;
  recurringId: string | null;
  recurringPeriod: string | null;
}

/** `id` is the month, `YYYY-MM`. */
export interface MonthlyIncome extends SyncedRow {
  amountPaise: Paise;
  notes: string;
}

/** `id` is `YYYY-MM:<categoryId>`. */
export interface MonthlyBudget extends SyncedRow {
  month: string;
  categoryId: string;
  amountPaise: Paise;
}

export interface Recurring extends SyncedRow {
  type: 'fixed' | 'emi';
  name: string;
  categoryId: string;
  amountPaise: Paise;
  frequency: 'monthly' | 'quarterly' | 'yearly';
  dueDay: number;
  startDate: string;
  endDate: string | null;
  account: string;
  mode: 'auto' | 'confirm';
  matchKeyword: string;
  remindDaysBefore: 0 | 1 | 3 | 7;
  paused: boolean;
  lender: string;
  tenureMonths: number;
  principalPaise: Paise | null;
  annualRatePct: number | null;
  notes: string;
}

export interface Rule extends SyncedRow {
  keyword: string;
  categoryId: string;
  priority: number;
}

export interface ImportBatch extends SyncedRow {
  fileName: string;
  fileType: 'csv' | 'pdf';
  account: string;
  rowCount: number;
  importedAt: string;
}

export interface ColumnLayout extends SyncedRow {
  signature: string;
  mapping: {
    date: number;
    description: number;
    debit?: number;
    credit?: number;
    amount?: number;
    drcr?: number;
  };
}

/** Every table that syncs through the outbox, keyed by table name. */
export interface SyncedTables {
  categories: Category;
  transactions: Transaction;
  monthlyIncome: MonthlyIncome;
  monthlyBudgets: MonthlyBudget;
  recurring: Recurring;
  rules: Rule;
  importBatches: ImportBatch;
  columnLayouts: ColumnLayout;
}

export type SyncedTableName = keyof SyncedTables;

export const SYNCED_TABLES = [
  'categories',
  'transactions',
  'monthlyIncome',
  'monthlyBudgets',
  'recurring',
  'rules',
  'importBatches',
  'columnLayouts',
] as const satisfies readonly SyncedTableName[];

/** A local change waiting to be uploaded. Cleared only after Drive confirms it (NFR-09). */
export interface OutboxEntry {
  seq: number;
  table: SyncedTableName;
  rowId: string;
  row: SyncedTables[SyncedTableName];
  hlc: string;
}

/** Where this device's household lives in the cloud (set by Create / Join household). */
export interface HouseholdRef {
  provider: 'gdrive';
  householdId: string;
  name: string;
  /** Drive folder id of the household folder. */
  folderId: string;
  /** Drive folder id of `devices/<this deviceId>/`. */
  deviceFolderId: string;
}

export interface SyncState {
  key: string;
  deviceId: string;
  deviceName: string;
  householdRef: HouseholdRef | null;
  nextBatchSeq: number;
  /** Highest batch seq applied, per remote device. */
  cursors: Record<string, number>;
  lastSyncAt: string | null;
  lastError: string | null;
  hlcLast: string | null;
}

export interface Setting<T = unknown> {
  key: string;
  value: T;
}

/** Dexie schema v1, exactly as 03-design §2.4. */
export const SCHEMA_V1 = {
  categories: 'id, name, kind, deleted',
  transactions:
    'id, date, categoryId, direction, source, dedupeHash, importBatchId, recurringId, deleted, [date+deleted], [recurringId+recurringPeriod]',
  monthlyIncome: 'id',
  monthlyBudgets: 'id, month, categoryId',
  recurring: 'id, type, deleted',
  rules: 'id, keyword, deleted',
  importBatches: 'id, importedAt',
  columnLayouts: 'id, signature',
  outbox: '++seq, table, rowId',
  syncState: 'key',
  settings: 'key',
} as const;

export class ExpenseDB extends Dexie {
  declare categories: EntityTable<Category, 'id'>;
  declare transactions: EntityTable<Transaction, 'id'>;
  declare monthlyIncome: EntityTable<MonthlyIncome, 'id'>;
  declare monthlyBudgets: EntityTable<MonthlyBudget, 'id'>;
  declare recurring: EntityTable<Recurring, 'id'>;
  declare rules: EntityTable<Rule, 'id'>;
  declare importBatches: EntityTable<ImportBatch, 'id'>;
  declare columnLayouts: EntityTable<ColumnLayout, 'id'>;
  declare outbox: EntityTable<OutboxEntry, 'seq'>;
  declare syncState: EntityTable<SyncState, 'key'>;
  declare settings: EntityTable<Setting, 'key'>;

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(1).stores(SCHEMA_V1);
  }
}

/** The app's database. Tests create their own with `new ExpenseDB(uniqueName)`. */
export const db = new ExpenseDB();
