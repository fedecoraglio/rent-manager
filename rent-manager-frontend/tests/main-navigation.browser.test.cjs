const assert = require('node:assert/strict');
const { mkdir, readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { after, before, test } = require('node:test');
const { chromium, devices } = require('playwright');

const baseUrl = process.env.RM_BASE_URL || 'http://localhost:4200';
const menuToggle = (page) => page.locator('button[aria-controls="main-navigation"]');
const navigation = (page) => page.getByRole('navigation', { name: 'Navegación principal' });
const section = (page, name) => navigation(page).getByRole('button', { name, exact: true });
const link = (page, name) => navigation(page).getByRole('link', { name, exact: true });

let browser;
before(async () => {
  browser = await chromium.launch({
    ...(process.env.RM_CHROMIUM_PATH ? { executablePath: process.env.RM_CHROMIUM_PATH } : {}),
  });
});
after(async () => browser?.close());

async function fixture(t, { mobile = false, path = '/app/dashboard', language = 'es' } = {}) {
  const context = await browser.newContext(
    mobile ? devices['Pixel 7'] : { viewport: { width: 1440, height: 900 } },
  );
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.addInitScript((lang) => {
    localStorage.setItem('rent_manager_access_token', 'browser-test-token');
    localStorage.setItem('rent_manager_language', lang);
  }, language);
  await page.route('**/assets/config.json', (route) =>
    route.fulfill({ json: { apiBaseUrl: '/v1' } }),
  );
  await page.route('**/v1/**', (route) => {
    const data =
      new URL(route.request().url()).pathname === '/v1/properties/summaries'
        ? [
            {
              id: 21,
              title: 'Local de ejemplo',
              summary: {
                rental_contract_id: 31,
                total_payments: 12,
                paid_payments: 3,
                remaining_payments: 9,
                current_amount: 250000,
                next_suggested_amount: 265000,
                next_pending_period: '2027-01',
                next_adjustment_period: '2027-02',
              },
            },
          ]
        : [];
    return route.fulfill({ json: { data } });
  });
  await page.goto(baseUrl + path);
  await menuToggle(page).waitFor();
  return page;
}

async function screenshot(page, name) {
  const directory = process.env.RM_NAV_SCREENSHOTS;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  await page.getByText('Local de ejemplo', { exact: true }).waitFor({ state: 'attached' });
  const fontPath = process.env.RM_MATERIAL_ICONS_FONT;
  if (fontPath) {
    const source = (await readFile(fontPath)).toString('base64');
    await page.evaluate(async (data) => {
      const icons = new FontFace('Material Icons', `url(data:font/ttf;base64,${data})`);
      await icons.load();
      document.fonts.add(icons);
    }, source);
    await page.addStyleTag({
      content:
        '.material-icons { font-family: "Material Icons"; font-feature-settings: "liga"; font-weight: normal; font-style: normal; }',
    });
  }
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(directory, name + '.png'), animations: 'disabled' });
}

async function expectMenuState(page, expanded) {
  await menuToggle(page)
    .and(page.locator(`[aria-expanded="${expanded}"]`))
    .waitFor();
  await navigation(page).waitFor({ state: expanded ? 'visible' : 'hidden' });
}

test('desktop hamburger closes the dock, returns space to the content and reopens it', async (t) => {
  const page = await fixture(t);
  const toggle = menuToggle(page);
  await expectMenuState(page, true);
  await screenshot(page, 'navigation-desktop');
  assert.equal(await toggle.getAttribute('aria-label'), 'Cerrar menú');
  const main = page.getByRole('main');
  const openWidth = (await main.boundingBox()).width;
  await toggle.click();
  await expectMenuState(page, false);
  await page.waitForFunction(
    (width) => document.querySelector('main').getBoundingClientRect().width > width + 200,
    openWidth,
  );
  assert.equal(await toggle.getAttribute('aria-label'), 'Abrir menú');
  await toggle.click();
  await expectMenuState(page, true);
  await page.waitForFunction(
    (width) => Math.abs(document.querySelector('main').getBoundingClientRect().width - width) < 1,
    openWidth,
  );
});

test('one group expands at a time; links and deep-route current location are preserved', async (t) => {
  const page = await fixture(t, { path: '/app/rent-contracts/create' });
  assert.equal(await link(page, 'Contratos de Alquiler').getAttribute('aria-current'), 'page');
  assert.equal(await section(page, 'Alquileres').getAttribute('aria-expanded'), 'true');
  await section(page, 'Personas').click();
  await link(page, 'Propietarios').waitFor();
  assert.equal(await section(page, 'Alquileres').getAttribute('aria-expanded'), 'false');
  assert.equal(await link(page, 'Propietarios').getAttribute('href'), '/app/owners');
  assert.equal(await link(page, 'Inquilinos').getAttribute('href'), '/app/tenants');
  await section(page, 'Administración').click();
  assert.equal(await link(page, 'Usuarios').getAttribute('href'), '/app/users');
  await link(page, 'Índices de inflación').click();
  await page.waitForURL('**/app/inflation-indexes');
  assert.equal(await link(page, 'Índices de inflación').getAttribute('aria-current'), 'page');
  assert.equal(await section(page, 'Personas').getAttribute('aria-expanded'), 'false');
  assert.equal(await link(page, 'Dashboard').getAttribute('href'), '/app/dashboard');
});

test('mobile menu has a backdrop, traps focus, and restores the hamburger on Escape', async (t) => {
  const page = await fixture(t, { mobile: true });
  const toggle = menuToggle(page);
  const drawer = page.getByRole('dialog', { name: 'Navegación principal' });
  const close = drawer.getByRole('button', { name: 'Cerrar menú' });
  await expectMenuState(page, false);
  await toggle.click();
  await expectMenuState(page, true);
  await close.and(page.locator(':focus')).waitFor();
  await screenshot(page, 'navigation-mobile');
  assert.equal(await drawer.getAttribute('aria-modal'), 'true');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.keyboard.press('Shift+Tab');
  await drawer.getByRole('button', { name: 'Salir' }).and(page.locator(':focus')).waitFor();
  await page.keyboard.press('Escape');
  await expectMenuState(page, false);
  await toggle.and(page.locator(':focus')).waitFor();
  await toggle.click();
  await close.and(page.locator(':focus')).waitFor();
  await page.mouse.click(page.viewportSize().width - 10, 200);
  await expectMenuState(page, false);
});

test('mobile closes after navigation (even the current link) and allows signing out', async (t) => {
  const page = await fixture(t, { mobile: true });
  const toggle = menuToggle(page);
  await toggle.click();
  await link(page, 'Propiedades').click();
  await page.waitForURL('**/app/properties');
  await expectMenuState(page, false);
  await toggle.click();
  assert.equal(await link(page, 'Propiedades').getAttribute('aria-current'), 'page');
  await link(page, 'Propiedades').click();
  await expectMenuState(page, false);
  await toggle.click();
  await navigation(page).waitFor();
  await page.getByRole('button', { name: 'Salir', exact: true }).click();
  await page.waitForURL('**/login');
  assert.equal(await page.evaluate(() => localStorage.getItem('rent_manager_access_token')), null);
});

test('crossing the desktop breakpoint switches mode and preserves translated entries', async (t) => {
  const page = await fixture(t, { language: 'en' });
  const toggle = menuToggle(page);
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await nav.getByRole('button', { name: 'Administration' }).click();
  await nav.getByRole('link', { name: 'Inflation Indexes' }).waitFor();
  await page.setViewportSize({ width: 700, height: 800 });
  await toggle.and(page.getByRole('button', { name: 'Open menu' })).waitFor();
  await nav.waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 1200, height: 800 });
  await toggle.and(page.getByRole('button', { name: 'Close menu' })).waitFor();
  await nav.getByRole('link', { name: 'Inflation Indexes' }).waitFor();
});
