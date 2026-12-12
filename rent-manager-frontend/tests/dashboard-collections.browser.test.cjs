const assert = require('node:assert/strict');
const { mkdir, readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { after, before, test } = require('node:test');
const { chromium, devices } = require('playwright');

const baseUrl = process.env.RM_BASE_URL || 'http://localhost:4200';
const inbox = (page) => page.getByRole('region', { name: 'Bandeja de cobranzas' });
const row = (page, name) => inbox(page).getByRole('listitem').filter({ hasText: name });
const property = (id, title, currency, tenant_name = 'Inquilino de ejemplo') => ({
  id: 100 + id,
  title,
  currency,
  tenant_name,
  summary: {
    rental_contract_id: id,
    total_payments: 12,
    paid_payments: 4,
    remaining_payments: 8,
    current_amount: 250000,
    next_pending_period: '2026-12',
    next_adjustment_period: '2027-01',
  },
});
const item = (contractId, due_date, attrs = {}) => ({
  rental_contract_id: contractId,
  rent_payment_id: 0,
  period: due_date.slice(0, 7),
  total_amount: 90000,
  paid_amount: 90000,
  suggested_total_amount: 0,
  due_date,
  payment_date: null,
  is_paid: false,
  ...attrs,
});
const defaults = [
  property(1, 'Local Centro', 'ARS', 'Valentina Díaz'),
  property(2, 'Local Norte', 'USD', 'Julián Vidal'),
  property(3, 'Depto. Parque', 'ARS', 'Camila Arias'),
  property(4, 'Local Taller', 'ARS', 'Ana Herrera'),
];
const schedules = {
  1: [
    item(1, '2026-11-05', { rent_payment_id: 100, is_paid: false }),
    item(1, '2026-10-10', {
      rent_payment_id: 101,
      paid_amount: 125000,
      is_paid: true,
      payment_date: '2026-12-10',
    }),
    item(1, '2026-09-10', {
      rent_payment_id: 102,
      paid_amount: 75000,
      is_paid: true,
      payment_date: '2026-11-30',
    }),
    item(1, '2026-12-23', { total_amount: 95000, suggested_total_amount: 110000 }),
  ],
  2: [
    item(2, '2026-12-12', { total_amount: 520, paid_amount: 520 }),
    item(2, '2026-11-12', {
      rent_payment_id: 201,
      paid_amount: 300,
      is_paid: true,
      payment_date: '2026-12-09',
    }),
    item(2, '2027-01-12', { total_amount: 540 }),
  ],
  3: [
    item(3, '2026-12-18', { total_amount: 230000, rent_payment_id: 303 }),
    item(3, '2026-12-19', { period: '2027-01', total_amount: 260000 }),
    item(3, '2026-08-18', { rent_payment_id: 304, is_paid: true, payment_date: '2026-12-15' }),
  ],
  4: [
    item(4, '2026-12-09', { total_amount: 185000 }),
    item(4, '2027-01-09', { total_amount: 190000 }),
  ],
};

let browser;
before(async () => {
  browser = await chromium.launch({
    ...(process.env.RM_CHROMIUM_PATH ? { executablePath: process.env.RM_CHROMIUM_PATH } : {}),
  });
});
after(async () => browser?.close());

async function fixture(t, options = {}) {
  const pageContext = await browser.newContext({
    ...(options.mobile ? devices['Pixel 7'] : { viewport: { width: 1440, height: 1000 } }),
    timezoneId: 'America/Argentina/Cordoba',
  });
  t.after(() => pageContext.close());
  const page = await pageContext.newPage();
  page.setDefaultTimeout(5000);
  await page.clock.setFixedTime(new Date('2026-12-12T16:00:00Z'));
  await page.addInitScript(() => {
    localStorage.setItem('rent_manager_access_token', 'browser-test-token');
    localStorage.setItem('rent_manager_language', 'es');
  });
  const state = {
    properties: options.properties ?? defaults,
    failures: new Set(options.failures),
    summaryFailure: options.summaryFailure ?? false,
    pages: [],
    schedules: [],
    mutations: [],
  };
  await page.route('**/assets/config.json', (route) =>
    route.fulfill({ json: { apiBaseUrl: '/v1' } }),
  );
  await page.route('**/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const success = (data) => route.fulfill({ json: { data } });
    const error = () => route.fulfill({ status: 503, json: { message: 'Fixture: unavailable' } });
    if (url.pathname === '/v1/properties/summaries') {
      const current = Number(url.searchParams.get('page'));
      const limit = Number(url.searchParams.get('limit'));
      state.pages.push(current);
      return state.summaryFailure
        ? error()
        : success(state.properties.slice((current - 1) * limit, current * limit));
    }
    const match = url.pathname.match(/^\/v1\/rental-contracts\/(\d+)\/payment-schedules$/);
    if (match) {
      const id = Number(match[1]);
      state.schedules.push(id);
      const rows = (schedules[id] ?? []).map((value) =>
        id === 1 && state.mutations.length && value.rent_payment_id === 100
          ? { ...value, ...state.mutations.at(-1) }
          : value,
      );
      return state.failures.has(id) ? error() : success(rows);
    }
    if (url.pathname === '/v1/rent-payments/100') {
      if (req.method() === 'PUT') state.mutations.push(req.postDataJSON());
      return success({
        ...schedules[1][0],
        id: 100,
        base_amount: 90000,
        payment_date: '2026-12-12',
        notes: '',
        is_paid: req.method() === 'PUT',
      });
    }
    if (url.pathname.endsWith('/payment-suggestions')) {
      return success({
        rental_contract_id: 2,
        period: url.searchParams.get('period'),
        due_date: '2026-12-12',
        payment_date: url.searchParams.get('payment_date'),
        base_amount: 520,
        suggested_total_amount: 520,
        suggested_interest_amount: 0,
      });
    }
    return success([]);
  });
  await page.goto(baseUrl + '/app/dashboard');
  await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
  return { page, state };
}

async function screenshot(page, name) {
  const directory = process.env.RM_DASH_SCREENSHOTS;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  const fontPath = process.env.RM_MATERIAL_ICONS_FONT;
  if (fontPath) {
    await page.evaluate(
      async (source) => {
        const font = new FontFace('Material Icons', `url(data:font/ttf;base64,${source})`);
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
  await page.screenshot({
    path: join(directory, name + '.png'),
    animations: 'disabled',
    scale: 'css',
  });
}

test('separates overdue, coming due, projected and collected amounts across currencies', async (t) => {
  const { page } = await fixture(t);
  await inbox(page).waitFor();
  assert.deepEqual(
    (await inbox(page).getByRole('listitem').allTextContents()).map(
      (value) => defaults.find(({ title }) => value.includes(title)).title,
    ),
    ['Local Centro', 'Local Taller', 'Local Norte', 'Depto. Parque'],
  );
  const received = await page.getByTestId('received-kpi').innerText();
  assert.match(received, /ARS\s*125,000\.00/);
  assert.match(received, /USD\s*300\.00/);
  assert.match(received, /Pagos registrados: 2/);
  assert.doesNotMatch(received, /75,000|90,000|520/);
  const projected = await page.getByTestId('projected-kpi').innerText();
  assert.match(projected, /ARS\s*790,000\.00/);
  assert.match(projected, /USD\s*520\.00/);
  assert.doesNotMatch(projected, /125,000|540/);
  assert.match(await row(page, 'Local Centro').innerText(), /Vencida/);
  assert.match(await row(page, 'Local Norte').innerText(), /Vence pronto/);
  await screenshot(page, 'collections-desktop');
});

test('filters and navigates to the correct create or edit payment form', async (t) => {
  const { page } = await fixture(t, { mobile: true });
  await inbox(page).waitFor();
  await screenshot(page, 'collections-mobile');
  if (process.env.RM_DASH_SCREENSHOTS) {
    await inbox(page).evaluate((element) => {
      const content = element.closest('mat-sidenav-content');
      content.scrollTop += element.getBoundingClientRect().top - 65;
    });
    await screenshot(page, 'collections-mobile-inbox');
  }
  assert(
    await page.evaluate(() => {
      const content = document.querySelector('mat-sidenav-content');
      return content.scrollWidth <= content.clientWidth + 1;
    }),
  );
  await inbox(page).getByRole('button', { name: 'Más adelante' }).click();
  await row(page, 'Local Centro').getByText('Futura', { exact: true }).waitFor();
  await inbox(page).getByRole('button', { name: 'Próximos 7 días' }).click();
  await row(page, 'Local Norte').getByRole('link', { name: 'Registrar pago' }).click();
  await page.waitForURL(/rent-payments\/create\?/);
  const params = new URL(page.url()).searchParams;
  assert.equal(params.get('rentalContractId'), '2');
  assert.equal(params.get('period'), '2026-12');
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await page.waitForURL('**/app/dashboard');
  await row(page, 'Local Centro').getByRole('link', { name: 'Editar pago' }).click();
  await page.waitForURL(/rent-payments\/edit\/100\?/);
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await page.waitForURL('**/app/dashboard');
});

test('reports partial schedule failures and reloads them without showing them as zero', async (t) => {
  const { page, state } = await fixture(t, { failures: [2] });
  await page.getByText('Datos incompletos:', { exact: false }).waitFor();
  assert.equal(await row(page, 'Local Norte').count(), 0);
  assert.doesNotMatch(await page.getByTestId('received-kpi').innerText(), /USD/);
  state.failures.clear();
  await page.getByRole('button', { name: 'Actualizar' }).click();
  await row(page, 'Local Norte').waitFor();
  assert.equal(await page.getByText('Datos incompletos:', { exact: false }).count(), 0);
});

test('handles a failed summary request, retry, and an empty portfolio', async (t) => {
  const { page, state } = await fixture(t, { properties: [], summaryFailure: true });
  await page.getByText('No se pudo cargar el dashboard.', { exact: false }).waitFor();
  assert.equal(await page.getByTestId('received-kpi').count(), 0);
  state.summaryFailure = false;
  await page.getByRole('button', { name: 'Actualizar' }).click();
  await page.getByRole('heading', { name: 'No hay contratos activos' }).waitFor();
  assert.deepEqual(state.pages, [1, 1]);
  assert.deepEqual(state.schedules, []);
});

test('includes every summary page and does not invent a currency for legacy summary responses', async (t) => {
  const portfolios = [
    ...Array.from({ length: 25 }, (_, index) => property(100 + index, `Contrato ${index}`, 'ARS')),
    ...defaults.map((value) => ({ ...value, currency: undefined })),
  ];
  const { page, state } = await fixture(t, { properties: portfolios });
  await inbox(page).waitFor();
  assert.deepEqual(state.pages, [1, 2]);
  assert.equal(new Set(state.schedules).size, portfolios.length);
  assert.match(
    await page.getByTestId('received-kpi').innerText(),
    /Sin importe confirmado o moneda: 2/,
  );
  assert.match(await row(page, 'Local Norte').innerText(), /Sin importe disponible/);
});

test('moves a newly paid installment out of the inbox and into collected totals', async (t) => {
  const { page, state } = await fixture(t);
  await row(page, 'Local Centro').getByRole('link', { name: 'Editar pago' }).click();
  const paid = page.getByRole('checkbox');
  await paid.and(page.locator(':not(:checked)')).waitFor();
  await paid.check();
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await page.waitForURL('**/app/dashboard');
  await inbox(page).waitFor();
  assert.equal(await row(page, 'Local Centro').count(), 0);
  assert.match(await page.getByTestId('received-kpi').innerText(), /ARS\s*215,000\.00/);
  assert.equal(state.mutations.length, 1);
  assert.equal(state.mutations[0].is_paid, true);
  assert.equal(state.mutations[0].paid_amount, 90000);
});
