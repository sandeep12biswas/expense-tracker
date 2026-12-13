import { expect, test } from '@playwright/test';

/**
 * Performance budget (US-005, NFR-06), measured in Chrome with the CPU slowed 4× — Lighthouse's
 * setting for a mid-range phone.
 *
 * The dashboard must render 20,000 transactions in under 300 ms. Until the dashboard exists
 * (US-501), this enforces the data half of that budget: reading and totalling the month's
 * transactions from IndexedDB must take under 150 ms, leaving 150 ms for rendering.
 */
interface BenchmarkResult {
  rows: number;
  monthRows: number;
  seedMs: number;
  runsMs: number[];
  medianMs: number;
  spentPaise: number;
}

type PerfWindow = Window & {
  perf: {
    benchmarkDashboardData(options: { count: number; month?: string }): Promise<BenchmarkResult>;
  };
};

const CPU_SLOWDOWN = 4;
const DASHBOARD_DATA_BUDGET_MS = 150;

test('dashboard data for 20,000 transactions stays within budget on a mid-range phone', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await expect(page.locator('#status')).toHaveText('Ready');

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN });

  const result = await page.evaluate(() =>
    (window as unknown as PerfWindow).perf.benchmarkDashboardData({
      count: 20_000,
      month: '2027-01',
    }),
  );
  await testInfo.attach('dashboard-data.json', {
    body: JSON.stringify(
      { cpuSlowdown: CPU_SLOWDOWN, budgetMs: DASHBOARD_DATA_BUDGET_MS, ...result },
      null,
      2,
    ),
    contentType: 'application/json',
  });
  console.log(
    `dashboard data: ${result.monthRows} of ${result.rows} rows, median ${result.medianMs.toFixed(1)} ms ` +
      `(runs ${result.runsMs.map((ms) => ms.toFixed(0)).join(', ')}), seed ${result.seedMs.toFixed(0)} ms, ` +
      `CPU ${CPU_SLOWDOWN}× slower, budget ${DASHBOARD_DATA_BUDGET_MS} ms`,
  );

  expect(result.rows).toBe(20_000);
  expect(result.monthRows).toBeGreaterThan(400); // ~550 of the rows fall in the month
  expect(result.spentPaise).toBeGreaterThan(0);
  expect(result.medianMs).toBeLessThan(DASHBOARD_DATA_BUDGET_MS);
});
