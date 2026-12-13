import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRepo } from '../../src/db/repo';
import type { ExpenseDB } from '../../src/db/schema';
import {
  SEED_CATEGORIES,
  SEED_HLC,
  SEED_RULES,
  SEED_SETTING_KEY,
  seedDefaults,
} from '../../src/db/seed';
import { initLocalData } from '../../src/db/startup';
import { compareHlc, parseHlc } from '../../src/sync/hlc';
import { freshDbName, openDb, restart } from './dbHelpers';

/** The 03-design §9 table, transcribed independently of the seed module. */
const DESIGN_CATEGORIES: [string, 'need' | 'want', boolean][] = [
  ['Rent / Housing', 'need', false],
  ['Groceries', 'need', false],
  ['Utilities', 'need', false],
  ['Mobile & Internet', 'need', false],
  ['Transport & Fuel', 'need', false],
  ['Health & Medical', 'need', false],
  ['Insurance', 'need', false],
  ['EMI / Loan', 'need', false],
  ['Education / School fees', 'need', false],
  ['Household help', 'need', false],
  ['Dining & Food delivery', 'want', false],
  ['Shopping', 'want', false],
  ['Entertainment & Subscriptions', 'want', false],
  ['Travel & Vacation', 'want', false],
  ['Personal care', 'want', false],
  ['Gifts & Donations', 'want', false],
  ['Miscellaneous', 'want', false],
  ['Income', 'need', true],
  ['Transfer / CC payment', 'need', true],
];

const DESIGN_RULES: Record<string, string[]> = {
  'Dining & Food delivery': ['SWIGGY', 'ZOMATO', 'DOMINOS', 'MCDONALD', 'KFC', 'STARBUCKS'],
  Groceries: ['BIGBASKET', 'BLINKIT', 'ZEPTO', 'DMART', 'JIOMART', 'INSTAMART', 'MORE RETAIL'],
  Shopping: ['AMAZON', 'FLIPKART', 'MYNTRA', 'AJIO', 'NYKAA', 'MEESHO'],
  'Entertainment & Subscriptions': [
    'NETFLIX',
    'HOTSTAR',
    'PRIME VIDEO',
    'SPOTIFY',
    'BOOKMYSHOW',
    'YOUTUBE',
  ],
  Utilities: [
    'BESCOM',
    'TATA POWER',
    'ADANI ELEC',
    'MSEDCL',
    'BSES',
    'INDANE',
    'HP GAS',
    'BHARAT GAS',
  ],
  'Mobile & Internet': ['AIRTEL', 'JIO', 'VI ', 'BSNL', 'ACT FIBERNET'],
  'Transport & Fuel': ['UBER', 'OLA', 'RAPIDO', 'IRCTC', 'HPCL', 'IOCL', 'BPCL', 'FASTAG'],
  'Health & Medical': ['APOLLO', 'PHARMEASY', '1MG', 'MEDPLUS', 'PRACTO'],
  Insurance: ['LIC', 'HDFC LIFE', 'ICICI PRU', 'STAR HEALTH', 'POLICYBAZAAR'],
  'EMI / Loan': ['EMI', 'LOAN', 'NACH'],
  'Travel & Vacation': ['MAKEMYTRIP', 'GOIBIBO', 'INDIGO', 'AIR INDIA', 'OYO', 'AIRBNB'],
  'Rent / Housing': ['RENT', 'NOBROKER'],
  'Transfer / CC payment': [
    'CC PAYMENT',
    'CREDIT CARD PAYMENT',
    'BILLDESK CC',
    'AUTOPAY CC',
    'SELF TRANSFER',
  ],
  Income: ['SALARY', 'SAL CREDIT'],
};

const active = async (db: ExpenseDB) => ({
  categories: (await db.categories.toArray()).filter((c) => !c.deleted),
  rules: (await db.rules.toArray()).filter((r) => !r.deleted),
});

/** 03-design §4.4 merge rule, as the sync engine will apply it. */
async function mergeRow(
  db: ExpenseDB,
  table: 'categories' | 'rules',
  row: { id: string; hlc: string },
) {
  const local = await db.table(table).get(row.id);
  if (!local || row.hlc > local.hlc) await db.table(table).put(row);
}

describe('US-405 seed categories', () => {
  let db: ExpenseDB;
  beforeEach(() => {
    db = openDb(freshDbName());
  });
  afterEach(async () => {
    await db.delete();
  });

  describe('AC1: the §9 categories and rules are created on first launch', () => {
    it('creates every category from the design with its kind and spend flag', async () => {
      await expect(seedDefaults(db)).resolves.toEqual({
        seeded: true,
        categories: 19,
        rules: SEED_RULES.length,
      });
      const { categories } = await active(db);
      const byName = Object.fromEntries(categories.map((c) => [c.name, c]));
      expect(categories).toHaveLength(DESIGN_CATEGORIES.length);
      for (const [name, kind, excluded] of DESIGN_CATEGORIES) {
        expect(byName[name], name).toMatchObject({
          kind,
          excludeFromSpend: excluded,
          monthlyBudgetPaise: 0, // "suggested budget = 0, so the user sets it"
          archived: false,
          deleted: false,
        });
        expect(byName[name]!.icon.length).toBeGreaterThan(0);
      }
    });

    it('keeps the design order and unique names', async () => {
      await seedDefaults(db);
      const sorted = (await db.categories.toArray()).sort((a, b) => a.sortOrder - b.sortOrder);
      expect(sorted.map((c) => c.name)).toEqual(DESIGN_CATEGORIES.map(([name]) => name));
      const lower = sorted.map((c) => c.name.toLowerCase());
      expect(new Set(lower).size).toBe(lower.length);
    });

    it('creates every keyword rule from the design, pointing at the right category', async () => {
      await seedDefaults(db);
      const { categories, rules } = await active(db);
      const nameOf = new Map(categories.map((c) => [c.id, c.name]));
      const actual: Record<string, string[]> = {};
      for (const rule of rules) {
        const name = nameOf.get(rule.categoryId);
        expect(name, `rule ${rule.keyword} points at a missing category`).toBeDefined();
        (actual[name!] ??= []).push(rule.keyword);
      }
      for (const [name, keywords] of Object.entries(DESIGN_RULES)) {
        expect(actual[name]?.sort(), name).toEqual([...keywords].sort());
      }
      expect(rules).toHaveLength(Object.values(DESIGN_RULES).flat().length);
    });

    it('stores keywords in upper case, keeping the significant space in "VI "', async () => {
      await seedDefaults(db);
      const { rules } = await active(db);
      for (const rule of rules) expect(rule.keyword).toBe(rule.keyword.toUpperCase());
      expect(rules.map((r) => r.keyword)).toContain('VI ');
      expect(new Set(rules.map((r) => r.id)).size).toBe(rules.length);
    });

    it('ranks transfer rules above the others so card payments are never counted as spending', async () => {
      await seedDefaults(db);
      const { rules } = await active(db);
      const transfer = rules.filter((r) => r.categoryId === 'seed-cat-transfer');
      const others = rules.filter((r) => r.categoryId !== 'seed-cat-transfer');
      expect(Math.min(...transfer.map((r) => r.priority))).toBeGreaterThan(
        Math.max(...others.map((r) => r.priority)),
      );
    });

    it('runs from app start-up (initLocalData)', async () => {
      await initLocalData(db);
      expect(await db.categories.count()).toBe(19);
      expect(await db.rules.count()).toBe(SEED_RULES.length);
    });

    it('is not counted as a pending change', async () => {
      await seedDefaults(db);
      expect(await db.outbox.count()).toBe(0);
    });
  });

  describe('AC2: seeding happens only once per household, even with several devices', () => {
    it('does not seed again on later launches', async () => {
      await seedDefaults(db);
      db = await restart(db);
      await expect(seedDefaults(db)).resolves.toEqual({ seeded: false, categories: 0, rules: 0 });
      expect(await db.categories.count()).toBe(19);
      expect(await db.settings.get(SEED_SETTING_KEY)).toMatchObject({ value: { version: 1 } });
    });

    it('never brings back a category the family deleted or renamed', async () => {
      await seedDefaults(db);
      const repo = createRepo(db);
      await repo.remove('categories', 'seed-cat-shopping');
      const groceries = (await db.categories.get('seed-cat-groceries'))!;
      await repo.put('categories', { ...groceries, name: 'Kirana' });

      db = await restart(db);
      await seedDefaults(db);
      expect((await db.categories.get('seed-cat-shopping'))!.deleted).toBe(true);
      expect((await db.categories.get('seed-cat-groceries'))!.name).toBe('Kirana');
    });

    it('does not overwrite rows that already arrived from the household', async () => {
      const fromHousehold = {
        ...SEED_CATEGORIES[1]!,
        name: 'Kirana',
        hlc: '0001798000000000-0000-a1b2c3d4',
      };
      await db.categories.put(fromHousehold);
      await expect(seedDefaults(db)).resolves.toMatchObject({ seeded: true, categories: 18 });
      expect(await db.categories.get('seed-cat-groceries')).toEqual(fromHousehold);
    });

    it('creates identical rows on every device, so a household never gets two sets', async () => {
      const other = openDb(freshDbName());
      try {
        await seedDefaults(db);
        await seedDefaults(other);
        expect(await other.categories.toArray()).toEqual(await db.categories.toArray());
        expect(await other.rules.toArray()).toEqual(await db.rules.toArray());

        // Merging one device's seed rows into the other changes nothing and adds nothing.
        for (const c of await db.categories.toArray()) await mergeRow(other, 'categories', c);
        for (const r of await db.rules.toArray()) await mergeRow(other, 'rules', r);
        expect(await other.categories.count()).toBe(19);
        expect(await other.rules.count()).toBe(SEED_RULES.length);
      } finally {
        await other.delete();
      }
    });

    it('lets any edit win over the seed on every device', async () => {
      const other = openDb(freshDbName());
      try {
        await seedDefaults(db);
        await seedDefaults(other);
        const edited = await createRepo(db).put('categories', {
          ...(await db.categories.get('seed-cat-dining'))!,
          monthlyBudgetPaise: 800000,
        });
        await mergeRow(other, 'categories', edited);
        expect((await other.categories.get('seed-cat-dining'))!.monthlyBudgetPaise).toBe(800000);
      } finally {
        await other.delete();
      }
    });

    it('uses the lowest possible HLC, a valid one', () => {
      expect(parseHlc(SEED_HLC)).toEqual({ pt: 0, counter: 0, deviceId: '00000000' });
      expect(compareHlc(SEED_HLC, '0000000000000000-0000-00000001')).toBe(-1);
      for (const row of [...SEED_CATEGORIES, ...SEED_RULES]) expect(row.hlc).toBe(SEED_HLC);
    });
  });
});
