const assert = require('node:assert/strict');
const { mkdir, readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { after, before, test } = require('node:test');
const { chromium, devices } = require('playwright');

const baseUrl = process.env.RM_BASE_URL || 'http://localhost:4200';
const periods = ['2026-09', '2026-10', '2026-11'];
const indexes = [
  { period: '2026-09', percentage: 2 },
  { period: '2026-10', percentage: 3 },
  { period: '2026-11', percentage: 4 },
];
const exact = {
  status: 'calculated',
  expected_periods: periods,
  missing_periods: [],
  used_indexes: indexes,
  used_fallback: false,
};
const fallback = {
  ...exact,
  missing_periods: ['2026-11'],
  used_indexes: [{ period: '2026-08', percentage: 1 }, ...indexes.slice(0, 2)],
  used_fallback: true,
};
const missing = {
  ...exact,
  status: 'missing_indexes',
  missing_periods: ['2026-10', '2026-11'],
  used_indexes: [],
};
const notApplicable = {
  ...exact,
  status: 'not_applicable',
  expected_periods: [],
  used_indexes: [],
};
const contract = { id: 21, property_id: 17, currency: 'ARS' };
const property = { id: 17, title: 'Local de ejemplo' };

let browser;
before(async () => {
  browser = await chromium.launch({
    ...(process.env.RM_CHROMIUM_PATH ? { executablePath: process.env.RM_CHROMIUM_PATH } : {}),
  });
});
after(async () => browser?.close());

async function fixture(t, detail, { mobile = false, percent = 9.26, path } = {}) {
  const context = await browser.newContext(
    mobile ? devices['Pixel 7'] : { viewport: { width: 1440, height: 900 } },
  );
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.clock.setFixedTime(new Date('2026-12-01T16:00:00Z'));
  await page.addInitScript(() => {
    localStorage.setItem('rent_manager_access_token', 'browser-test-token');
    localStorage.setItem('rent_manager_language', 'es');
  });
  const state = { payload: null };
  await page.route('**/assets/config.json', (route) =>
    route.fulfill({ json: { apiBaseUrl: '/v1' } }),
  );
  await page.route('**/v1/**', (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const success = (data) => route.fulfill({ json: { data } });
    if (url.pathname === '/v1/rental-contracts/21/payment-suggestions') {
      return success({
        rental_contract_id: 21,
        period: '2026-12',
        due_date: '2026-12-05',
        payment_date: url.searchParams.get('payment_date'),
        base_amount: 100000,
        suggested_adjustment_percentage: percent,
        suggested_adjustment_amount: percent * 1000,
        suggested_interest_amount: 0,
        suggested_total_amount: 100000 + percent * 1000,
        adjustment_detail: detail,
      });
    }
    if (url.pathname === '/v1/rent-payments' && req.method() === 'POST') {
      state.payload = req.postDataJSON();
      return success({ id: 31, ...state.payload });
    }
    if (url.pathname === '/v1/properties/summaries') {
      return success([
        {
          ...property,
          currency: 'ARS',
          summary: { rental_contract_id: 21, total_payments: 3, paid_payments: 0 },
        },
      ]);
    }
    if (url.pathname === '/v1/rental-contracts/21') return success(contract);
    if (url.pathname === '/v1/properties/17') return success(property);
    if (url.pathname === '/v1/rental-contracts/21/payment-schedules') {
      return success([
        {
          rental_contract_id: 21,
          rent_payment_id: 0,
          period: '2026-12',
          due_date: '2026-12-05',
          total_amount: 100000,
          suggested_total_amount: 100000 + percent * 1000,
          paid_amount: 100000,
          is_paid: false,
          adjustment_detail: detail,
        },
      ]);
    }
    return success([]);
  });
  await page.goto(
    baseUrl +
      (path || '/app/rent-payments/create?rentalContractId=21&period=2026-12&from=dashboard'),
  );
  return { page, state };
}

const expand = (page) => page.getByRole('button', { name: 'Ver cálculo del IPC' });

test('shows the expected indexes for a zero-percent calculation without a warning', async (t) => {
  const detail = { ...exact, used_indexes: indexes.map((index) => ({ ...index, percentage: 0 })) };
  const { page } = await fixture(t, detail, { percent: 0 });
  await expand(page).click();
  await page.getByText('2026-11: 0%', { exact: true }).waitFor();
  assert.equal(await page.getByText('Meses faltantes', { exact: true }).count(), 0);
  assert.equal(await page.getByText('No se pudo calcular el IPC:', { exact: false }).count(), 0);
});

test('labels the fallback and shows the actual indexes without sending trace data when saving', async (t) => {
  const { page, state } = await fixture(t, fallback, { mobile: true, percent: 6.11 });
  await page.getByText('El IPC es provisional:', { exact: false }).waitFor();
  await expand(page).click();
  await page.getByText('2026-08: 1%', { exact: true }).waitFor();
  await page.getByText('Meses faltantes', { exact: true }).waitFor();
  await page.getByText('6.11%', { exact: true }).waitFor();
  assert.equal(await page.getByText('2026-11', { exact: true }).count(), 1);
  assert(
    await page.evaluate(() => {
      const content = document.querySelector('mat-sidenav-content');
      return content.scrollWidth <= content.clientWidth + 1;
    }),
  );
  const screenshots = process.env.RM_IPC_SCREENSHOTS;
  if (screenshots) {
    const fontPath = process.env.RM_MATERIAL_ICONS_FONT;
    if (fontPath) {
      await page.evaluate(
        async (data) => {
          const font = new FontFace('Material Icons', `url(data:font/ttf;base64,${data})`);
          await font.load();
          document.fonts.add(font);
        },
        (await readFile(fontPath)).toString('base64'),
      );
      await page.addStyleTag({
        content:
          '.material-icons{font-family:"Material Icons";font-feature-settings:"liga";font-weight:normal;font-style:normal}',
      });
    }
    await expand(page).evaluate((panel) => {
      const content = panel.closest('mat-sidenav-content');
      const warning = panel.closest('mat-expansion-panel').previousElementSibling;
      content.scrollTop += warning.getBoundingClientRect().top - 65;
    });
    await mkdir(screenshots, { recursive: true });
    await page.screenshot({
      path: join(screenshots, 'ipc-fallback-mobile.png'),
      animations: 'disabled',
      scale: 'css',
    });
  }
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await page.waitForURL('**/app/dashboard');
  assert.equal(state.payload.suggested_adjustment_percentage, 6.11);
  assert.equal(state.payload.applied_adjustment_percentage, 6.11);
  assert(!('adjustment_detail' in state.payload));
});

test('distinguishes missing indexes from a period where CPI does not apply', async (t) => {
  const { page } = await fixture(t, missing, { percent: 0 });
  await page.getByText('No se pudo calcular el IPC:', { exact: false }).waitFor();
  await expand(page).click();
  await page
    .getByText('No se usaron índices para calcular un porcentaje.', { exact: true })
    .waitFor();
  const next = await fixture(t, notApplicable, { percent: 0 });
  await next.page.getByText('Esta cuota no tiene ajuste por IPC.', { exact: true }).waitFor();
  assert.equal(await expand(next.page).count(), 0);
});

test('flags pending IPC in the projection and provisional IPC in the contract schedule', async (t) => {
  const { page } = await fixture(t, missing, { path: '/app/dashboard', percent: 0 });
  await page.getByText('IPC pendiente', { exact: true }).waitFor();
  await page.getByText('Cuotas con IPC pendiente o provisional: 1.', { exact: true }).waitFor();
  const overview = await fixture(t, fallback, {
    path: '/app/rent-contracts/overview/21',
    percent: 6.11,
  });
  await overview.page.getByText('IPC provisional', { exact: true }).waitFor();
});
