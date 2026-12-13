import type { Category, ExpenseDB, NeedWant, Rule } from './schema';

/**
 * Default categories and keyword rules (03-design §9, FR-35).
 *
 * Every device creates exactly the same seed rows: fixed ids and the lowest possible HLC. The
 * rows are not queued for upload, because every device in the household already has them. So
 * however many devices join, the household holds a single set. Any edit or deletion has a newer
 * HLC, so it wins on every device when it syncs.
 */
export const SEED_HLC = '0000000000000000-0000-00000000';
export const SEED_AUTHOR = 'Default';
export const SEED_SETTING_KEY = 'seed.version';
export const SEED_VERSION = 1;

interface SeedCategory {
  id: string;
  name: string;
  icon: string;
  kind: NeedWant;
  excludeFromSpend?: boolean;
  keywords: string[];
  /** A higher number wins when several rules match (§2.2). */
  rulePriority?: number;
}

const DEFAULT_RULE_PRIORITY = 10;

const CATEGORIES: SeedCategory[] = [
  {
    id: 'seed-cat-rent',
    name: 'Rent / Housing',
    icon: '🏠',
    kind: 'need',
    keywords: ['RENT', 'NOBROKER'],
  },
  {
    id: 'seed-cat-groceries',
    name: 'Groceries',
    icon: '🛒',
    kind: 'need',
    keywords: ['BIGBASKET', 'BLINKIT', 'ZEPTO', 'DMART', 'JIOMART', 'INSTAMART', 'MORE RETAIL'],
  },
  {
    id: 'seed-cat-utilities',
    name: 'Utilities',
    icon: '💡',
    kind: 'need',
    keywords: [
      'BESCOM',
      'TATA POWER',
      'ADANI ELEC',
      'MSEDCL',
      'BSES',
      'INDANE',
      'HP GAS',
      'BHARAT GAS',
    ],
  },
  {
    id: 'seed-cat-mobile',
    name: 'Mobile & Internet',
    icon: '📱',
    kind: 'need',
    // "VI " keeps its trailing space so it doesn't match words containing "VI".
    keywords: ['AIRTEL', 'JIO', 'VI ', 'BSNL', 'ACT FIBERNET'],
  },
  {
    id: 'seed-cat-transport',
    name: 'Transport & Fuel',
    icon: '🚗',
    kind: 'need',
    keywords: ['UBER', 'OLA', 'RAPIDO', 'IRCTC', 'HPCL', 'IOCL', 'BPCL', 'FASTAG'],
  },
  {
    id: 'seed-cat-health',
    name: 'Health & Medical',
    icon: '🏥',
    kind: 'need',
    keywords: ['APOLLO', 'PHARMEASY', '1MG', 'MEDPLUS', 'PRACTO'],
  },
  {
    id: 'seed-cat-insurance',
    name: 'Insurance',
    icon: '🛡',
    kind: 'need',
    keywords: ['LIC', 'HDFC LIFE', 'ICICI PRU', 'STAR HEALTH', 'POLICYBAZAAR'],
  },
  {
    id: 'seed-cat-emi',
    name: 'EMI / Loan',
    icon: '🏦',
    kind: 'need',
    keywords: ['EMI', 'LOAN', 'NACH'],
  },
  {
    id: 'seed-cat-education',
    name: 'Education / School fees',
    icon: '🎓',
    kind: 'need',
    keywords: [],
  },
  { id: 'seed-cat-household-help', name: 'Household help', icon: '👨‍👩‍👧', kind: 'need', keywords: [] },
  {
    id: 'seed-cat-dining',
    name: 'Dining & Food delivery',
    icon: '🍽',
    kind: 'want',
    keywords: ['SWIGGY', 'ZOMATO', 'DOMINOS', 'MCDONALD', 'KFC', 'STARBUCKS'],
  },
  {
    id: 'seed-cat-shopping',
    name: 'Shopping',
    icon: '🛍',
    kind: 'want',
    keywords: ['AMAZON', 'FLIPKART', 'MYNTRA', 'AJIO', 'NYKAA', 'MEESHO'],
  },
  {
    id: 'seed-cat-entertainment',
    name: 'Entertainment & Subscriptions',
    icon: '🎬',
    kind: 'want',
    keywords: ['NETFLIX', 'HOTSTAR', 'PRIME VIDEO', 'SPOTIFY', 'BOOKMYSHOW', 'YOUTUBE'],
  },
  {
    id: 'seed-cat-travel',
    name: 'Travel & Vacation',
    icon: '✈️',
    kind: 'want',
    keywords: ['MAKEMYTRIP', 'GOIBIBO', 'INDIGO', 'AIR INDIA', 'OYO', 'AIRBNB'],
  },
  { id: 'seed-cat-personal-care', name: 'Personal care', icon: '💅', kind: 'want', keywords: [] },
  { id: 'seed-cat-gifts', name: 'Gifts & Donations', icon: '🎁', kind: 'want', keywords: [] },
  { id: 'seed-cat-misc', name: 'Miscellaneous', icon: '📦', kind: 'want', keywords: [] },
  {
    id: 'seed-cat-income',
    name: 'Income',
    icon: '💰',
    // Credit only: never counted as spending, so the Need/Want kind is not used.
    kind: 'need',
    excludeFromSpend: true,
    keywords: ['SALARY', 'SAL CREDIT'],
  },
  {
    id: 'seed-cat-transfer',
    name: 'Transfer / CC payment',
    icon: '🔁',
    kind: 'need',
    excludeFromSpend: true,
    keywords: ['CC PAYMENT', 'CREDIT CARD PAYMENT', 'BILLDESK CC', 'AUTOPAY CC', 'SELF TRANSFER'],
    // Moving money between own accounts must never be counted as spending.
    rulePriority: 20,
  },
];

const seedFields = { hlc: SEED_HLC, deleted: false, updatedBy: SEED_AUTHOR } as const;

export const SEED_CATEGORIES: readonly Category[] = CATEGORIES.map((c, index) => ({
  id: c.id,
  name: c.name,
  icon: c.icon,
  kind: c.kind,
  monthlyBudgetPaise: 0,
  excludeFromSpend: c.excludeFromSpend ?? false,
  sortOrder: (index + 1) * 10,
  archived: false,
  ...seedFields,
}));

function ruleId(keyword: string): string {
  return `seed-rule-${keyword
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')}`;
}

export const SEED_RULES: readonly Rule[] = CATEGORIES.flatMap((c) =>
  c.keywords.map((keyword) => ({
    id: ruleId(keyword),
    keyword,
    categoryId: c.id,
    priority: c.rulePriority ?? DEFAULT_RULE_PRIORITY,
    ...seedFields,
  })),
);

export interface SeedResult {
  seeded: boolean;
  categories: number;
  rules: number;
}

/**
 * Creates the default categories and rules the first time the app runs on this device. Later
 * launches do nothing, so categories the family renamed or deleted are never brought back. Rows
 * that already exist (for example ones that arrived from the household) are left untouched.
 */
export function seedDefaults(
  db: ExpenseDB,
  now: () => Date = () => new Date(),
): Promise<SeedResult> {
  return db.transaction('rw', db.categories, db.rules, db.settings, async () => {
    if (await db.settings.get(SEED_SETTING_KEY)) {
      return { seeded: false, categories: 0, rules: 0 };
    }
    const categories = missing(
      SEED_CATEGORIES,
      await db.categories.bulkGet(SEED_CATEGORIES.map((c) => c.id)),
    );
    const rules = missing(SEED_RULES, await db.rules.bulkGet(SEED_RULES.map((r) => r.id)));
    await db.categories.bulkAdd(categories);
    await db.rules.bulkAdd(rules);
    await db.settings.put({
      key: SEED_SETTING_KEY,
      value: { version: SEED_VERSION, at: now().toISOString() },
    });
    return { seeded: true, categories: categories.length, rules: rules.length };
  });
}

/** The seed rows that are not in the database yet. */
function missing<T>(rows: readonly T[], existing: readonly unknown[]): T[] {
  return rows.filter((_, i) => existing[i] === undefined);
}
