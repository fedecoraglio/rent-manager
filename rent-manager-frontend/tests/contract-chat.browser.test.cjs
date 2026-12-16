const assert = require('node:assert/strict');
const { mkdir, readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { after, before, test } = require('node:test');
const { chromium, devices } = require('playwright');

const baseUrl = process.env.RM_BASE_URL || 'http://localhost:4200';
const docsPath = (id) => `/v1/rental-contracts/${id}/documents`;
const guidedPath = (id) => `/v1/rental-contracts/${id}/chat/guided`;
const chatPath = (id) => `/v1/rental-contracts/${id}/chat`;
const contract = (id, property, tenant) => ({
  id,
  property_id: id + 10,
  tenant_id: id + 20,
  status_id: 1,
  start_date: '2026-01-01',
  end_date: '2027-01-01',
  monthly_amount: 800,
  property: { id: id + 10, title: property },
  tenant: { id: id + 20, name: tenant },
});
const first = contract(101, 'Local Norte', 'Inquilino de ejemplo A');
const second = contract(202, 'Local Sur', 'Inquilino de ejemplo B');
const documentRecord = {
  id: 'synthetic-id',
  type: 'RENT_CONTRACT',
  filename: 'contrato-de-ejemplo.pdf',
  contentType: 'application/pdf',
  size: 4096,
  createdAt: '2026-10-25T10:00:00Z',
};

const row = (page, item) => page.getByRole('row').filter({ hasText: item.property.title });
const action = (page, item) => row(page, item).getByRole('button', { name: 'Chat con IA' });
const heading = (page) => page.getByRole('heading', { name: 'Chat del contrato', exact: true });
const question = (page) => page.getByRole('textbox', { name: 'Pregunta' });
const send = (page) => page.getByRole('button', { name: 'Enviar', exact: true });
const close = (page) => page.getByRole('button', { name: 'Cerrar chat' });
const retry = (page) => page.getByRole('button', { name: /reintentar/i });

let browser;
before(async () => {
  browser = await chromium.launch({
    ...(process.env.RM_CHROMIUM_PATH ? { executablePath: process.env.RM_CHROMIUM_PATH } : {}),
  });
});
after(async () => browser?.close());

async function fixture(t, options = {}) {
  const context = await browser.newContext(options.mobile ? devices['Pixel 7'] : {});
  const page = await context.newPage();
  t.after(() => context.close());
  page.setDefaultTimeout(5000);
  await page.route(
    (url) => url.origin !== new URL(baseUrl).origin,
    (route) => route.abort(),
  );
  await page.addInitScript(() => {
    localStorage.setItem('rent_manager_access_token', 'browser-test-token');
    localStorage.setItem('rent_manager_language', 'es');
  });
  const state = {
    reads: [],
    guidedPosts: [],
    guidedAnswer: undefined,
    posts: [],
    documents: options.documents || {},
    answer: () => ({ status: 200, json: { data: { answer: 'Respuesta simulada del contrato.' } } }),
  };
  await page.route('**/assets/config.json', (route) =>
    route.fulfill({ json: { apiBaseUrl: '/v1' } }),
  );
  await page.route('**/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const respond = (data) => route.fulfill({ json: { data } });
    if (path === '/v1/rental-contracts/chat/questions') {
      return respond(['expiration', 'late_payment', 'handover'].map((id) => ({ id })));
    }
    if (path === guidedPath(first.id) || path === guidedPath(second.id)) {
      state.guidedPosts.push(request);
      return route.fulfill(await state.guidedAnswer(request));
    }
    if (path === '/v1/rental-contracts') return respond([first, second]);
    if (path === docsPath(first.id) || path === docsPath(second.id)) {
      state.reads.push(path);
      const response = state.documents[path];
      return response ? route.fulfill(response) : respond([documentRecord]);
    }
    if (path === chatPath(first.id) || path === chatPath(second.id)) {
      state.posts.push(request);
      const response = await state.answer(request);
      // A test deliberately closes the drawer while Angular has an HTTP request in flight.
      // Playwright may still complete the intercepted request, or the browser may cancel it.
      await route.fulfill(response).catch((error) => {
        if (
          !/cancel|closed|invalid interception|invalid request|already handled/i.test(error.message)
        ) {
          throw error;
        }
      });
      return;
    }
    return respond([]);
  });
  await page.goto(baseUrl + '/app/rent-contracts');
  await row(page, first).waitFor();
  return { page, state };
}

async function open(page, item = second, waitForComposer = true) {
  await action(page, item).click();
  await heading(page).waitFor();
  if (waitForComposer) await question(page).waitFor();
}

function responseError(status, code) {
  return { status, json: { code, message: 'Fixture response' } };
}

async function waitForDisabled(locator) {
  await locator.and(locator.page().locator(':disabled, [aria-disabled="true"]')).waitFor();
}

async function expectNoHorizontalOverflow(page) {
  await page.evaluate(() => {
    if (document.documentElement.scrollWidth > window.innerWidth + 1) {
      throw new Error('The entire page scrolls horizontally');
    }
  });
}

async function screenshot(page, name) {
  const directory = process.env.RM_CHAT_SCREENSHOTS || process.env.RM_SCREENSHOTS;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  const fontPath = process.env.RM_MATERIAL_ICONS_FONT;
  if (fontPath) {
    const font = (await readFile(fontPath)).toString('base64');
    await page.evaluate(async (source) => {
      const icons = new FontFace('Material Icons', `url(data:font/ttf;base64,${source})`);
      await icons.load();
      document.fonts.add(icons);
    }, font);
    await page.addStyleTag({
      content:
        '.material-icons { font-family: "Material Icons"; font-feature-settings: "liga"; font-weight: normal; font-style: normal; }',
    });
  }
  await page.screenshot({ path: join(directory, name + '.png'), fullPage: true });
}

test('removes monthly amount, preserves row actions and opens the selected right-side drawer', async (t) => {
  const { page, state } = await fixture(t);
  assert.equal(await page.getByRole('columnheader', { name: 'Monto Mensual' }).count(), 0);
  for (const name of ['Ver', 'Editar', 'Documentos', 'Chat con IA']) {
    await row(page, second).getByRole('button', { name, exact: true }).waitFor();
  }
  await screenshot(page, 'contract-chat-list');
  await open(page);
  assert.deepEqual(state.reads, [docsPath(second.id)]);
  await page.getByText(second.property.title, { exact: false }).last().waitFor();
  const drawer = page.getByRole('dialog', { name: 'Chat del contrato' });
  await drawer.waitFor();
  await close(page).and(page.locator(':focus')).waitFor();
  const box = await drawer.boundingBox();
  assert(box && box.x > 0, 'Desktop drawer starts inside the right half of the viewport');
  assert.equal(Math.round(box.x + box.width), page.viewportSize().width);
  assert.equal(await page.locator('tr').filter({ hasText: first.property.title }).count(), 1);
  await page.keyboard.press('Escape');
  await heading(page).waitFor({ state: 'hidden' });
  await action(page, second).and(page.locator(':focus')).waitFor();
});

test('sends trimmed questions to the selected contract only, keeps local session history, and renders answers as text', async (t) => {
  const { page, state } = await fixture(t);
  const unsafe = '<img src=x onerror="globalThis.rentChatInjected=true">';
  state.answer = () => ({ status: 200, json: { data: { answer: unsafe } } });
  await open(page);
  await question(page).fill('  ¿Cuándo termina el contrato?  ');
  await send(page).click();
  await page.getByText(unsafe, { exact: true }).waitFor();
  assert.equal(await page.locator('img[src="x"]').count(), 0);
  assert.equal(await page.evaluate(() => globalThis.rentChatInjected), undefined);
  assert.equal(state.posts.length, 1);
  const request = state.posts[0];
  assert.equal(new URL(request.url()).pathname, chatPath(second.id));
  assert.equal(request.headers().authorization, 'Bearer browser-test-token');
  assert.deepEqual(request.postDataJSON(), { question: '¿Cuándo termina el contrato?' });

  const safeAnswer = 'El contrato de ejemplo termina el 1 de enero de 2027.';
  state.answer = () => ({ status: 200, json: { data: { answer: safeAnswer } } });
  await question(page).fill('¿Cuál es la fecha de vencimiento?');
  await send(page).click();
  await page.getByText(safeAnswer, { exact: true }).waitFor();
  assert.deepEqual(state.posts[1].postDataJSON(), {
    question: '¿Cuál es la fecha de vencimiento?',
  });
  assert.equal(await page.getByText(unsafe, { exact: true }).count(), 1);
});

test('supports Shift+Enter, composition, plain Enter and the UTF-8 byte limit', async (t) => {
  const { page, state } = await fixture(t);
  await open(page);
  const input = question(page);
  await input.fill('   ');
  await waitForDisabled(send(page));
  await input.fill('á'.repeat(4001));
  await waitForDisabled(send(page));
  await input.fill('á'.repeat(4000));
  assert.equal(await send(page).isEnabled(), true);

  await input.fill('Primera línea');
  await input.press('End');
  await input.press('Shift+Enter');
  await input.pressSequentially('Segunda linea');
  assert.equal(await input.inputValue(), 'Primera línea\nSegunda linea');
  await input.dispatchEvent('keydown', { key: 'Enter', code: 'Enter', isComposing: true });
  assert.equal(state.posts.length, 0);
  await input.press('Enter');
  await page.getByText('Respuesta simulada del contrato.', { exact: true }).waitFor();
  assert.equal(state.posts.length, 1);
  assert.deepEqual(state.posts[0].postDataJSON(), { question: 'Primera línea\nSegunda linea' });
});

test('disables duplicate submissions and prevents late answers from reaching another contract', async (t) => {
  const { page, state } = await fixture(t);
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  state.answer = async (request) => {
    if (new URL(request.url()).pathname === chatPath(first.id)) {
      await gate;
      return { status: 200, json: { data: { answer: 'Respuesta tardía del Local Norte.' } } };
    }
    return { status: 200, json: { data: { answer: 'Respuesta del Local Sur.' } } };
  };
  try {
    await open(page, first);
    await question(page).fill('Consulta del Local Norte');
    await send(page).click();
    await waitForDisabled(send(page));
    await page
      .getByRole('status')
      .filter({ hasText: /respondiendo|respuesta|consultando/i })
      .waitFor();
    await send(page).evaluate((button) => {
      button.form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    assert.equal(state.posts.length, 1);
    const aborted = page.waitForEvent('requestfailed', {
      predicate: (request) => new URL(request.url()).pathname === chatPath(first.id),
    });
    await close(page).click();
    await heading(page).waitFor({ state: 'hidden' });
    await aborted;

    await open(page, second);
    await question(page).fill('Consulta del Local Sur');
    await send(page).click();
    await page.getByText('Respuesta del Local Sur.', { exact: true }).waitFor();
    release();
    assert.deepEqual(
      state.posts.map((request) => new URL(request.url()).pathname),
      [chatPath(first.id), chatPath(second.id)],
    );
    assert.equal(await page.getByText('Consulta del Local Norte', { exact: true }).count(), 0);
    assert.equal(
      await page.getByText('Respuesta tardía del Local Norte.', { exact: true }).count(),
      0,
    );
  } finally {
    release();
  }
});

test('distinguishes no documents from a failed document lookup and links to the correct documents page', async (t) => {
  const { page, state } = await fixture(t, {
    documents: {
      [docsPath(first.id)]: responseError(503, 'AI_0001'),
      [docsPath(second.id)]: { status: 200, json: { data: [] } },
    },
  });
  await open(page, first, false);
  await retry(page).waitFor();
  assert.equal(await page.getByText(/no hay un archivo de contrato principal/i).count(), 0);
  state.documents[docsPath(first.id)] = { status: 200, json: { data: [documentRecord] } };
  await retry(page).click();
  await question(page).waitFor();
  assert.deepEqual(state.reads, [docsPath(first.id), docsPath(first.id)]);

  await close(page).click();
  await heading(page).waitFor({ state: 'hidden' });
  await open(page, second, false);
  await page.getByText(/no hay un archivo de contrato principal/i).waitFor();
  const documentsLink = page.getByRole('link', { name: /documentos/i });
  assert.equal(await documentsLink.getAttribute('href'), '/app/rent-contracts/documents/202');
  assert.equal(state.posts.length, 0);
});

test('retains a timed-out question and retries without duplicating its visible history', async (t) => {
  const { page, state } = await fixture(t);
  state.answer = () => responseError(504, 'AI_0002');
  await open(page);
  await question(page).fill('Pregunta que agota el tiempo');
  await send(page).click();
  await retry(page).waitFor();
  await page
    .getByText(/tiempo|demoró/i)
    .filter({ visible: true })
    .last()
    .waitFor();
  assert.equal(state.posts.length, 1);
  state.answer = () => ({
    status: 200,
    json: { data: { answer: 'Respuesta después del reintento.' } },
  });
  await retry(page).click();
  await page.getByText('Respuesta después del reintento.', { exact: true }).waitFor();
  assert.deepEqual(
    state.posts.map((request) => request.postDataJSON()),
    [{ question: 'Pregunta que agota el tiempo' }, { question: 'Pregunta que agota el tiempo' }],
  );
  assert.equal(await page.getByText('Pregunta que agota el tiempo', { exact: true }).count(), 1);
});

test('shows specific authentication, authorization, missing contract and unavailable service errors', async (t) => {
  const { page, state } = await fixture(t);
  const errors = [
    [401, 'AUTH_0001', /sesión|autentic/i],
    [403, 'AUTH_0002', /permiso|autoriz/i],
    [404, 'RENT_0001', /no se encontr|no existe/i],
    [503, 'AI_0001', /no está disponible|no disponible/i],
  ];
  for (const [status, code, message] of errors) {
    state.answer = () => responseError(status, code);
    await open(page);
    await question(page).fill(`Prueba del error ${status}`);
    await send(page).click();
    await page.getByRole('alert').filter({ hasText: message }).first().waitFor();
    await close(page).click();
    await heading(page).waitFor({ state: 'hidden' });
  }
  assert.equal(state.posts.length, errors.length);
});

for (const mobile of [false, true]) {
  test(`opens, answers and closes on ${mobile ? 'mobile' : 'desktop'}`, async (t) => {
    const { page, state } = await fixture(t, { mobile });
    state.answer = () => ({
      status: 200,
      json: {
        data: {
          answer: 'Según el contrato de ejemplo, la vigencia finaliza el 1 de enero de 2027.',
        },
      },
    });
    await open(page, second);
    await question(page).fill('¿Hasta cuándo está vigente el contrato?');
    await send(page).click();
    await page.getByText(/según el contrato de ejemplo/i).waitFor();
    if (mobile) await expectNoHorizontalOverflow(page);
    await screenshot(page, mobile ? 'contract-chat-drawer-mobile' : 'contract-chat-drawer-desktop');
    await close(page).click();
    await heading(page).waitFor({ state: 'hidden' });
  });
}

test('requires the main contract instead of treating an annex as the contract', async (t) => {
  const { page, state } = await fixture(t, {
    documents: {
      [docsPath(second.id)]: {
        status: 200,
        json: { data: [{ ...documentRecord, type: 'ANNEX' }] },
      },
    },
  });
  await open(page, second, false);
  await page
    .getByText('Todavía no hay un archivo de contrato principal.', { exact: false })
    .waitFor();
  assert.equal(await send(page).count(), 0);
  assert.equal(state.posts.length, 0);
});

test('selects a system question and shows grounded fields without sending free text', async (t) => {
  const { page, state } = await fixture(t);
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  state.guidedAnswer = async () => {
    await gate;
    return {
      json: {
        data: {
          schemaVersion: 1,
          questionId: 'late_payment',
          status: 'answered',
          details: {
            paymentWindow: 'hasta el día 12',
            penaltyRate: '0,7 % diario',
            penaltyStart: 'desde el día 2',
            penaltyBasis: 'sobre el saldo',
          },
          sources: [
            { field: 'penaltyStart', clause: 'Mora', quote: 'La mora se cuenta desde el día 2.' },
          ],
        },
      },
    };
  };
  await open(page, first);
  const preset = page.getByRole('button', { name: '¿Qué pasa si pago fuera de término?' });
  try {
    await question(page).fill('Borrador sin enviar');
    await preset.click();
    await waitForDisabled(preset);
  } finally {
    release();
  }
  await page.getByText('Desde cuándo se cuenta', { exact: true }).waitFor();
  await page.getByText('desde el día 2', { exact: true }).waitFor();
  await page.getByText('hasta el día 12', { exact: true }).waitFor();
  await page.getByText('Ver cláusulas citadas', { exact: true }).click();
  await page.getByText('La mora se cuenta desde el día 2.', { exact: true }).waitFor();
  assert.equal(await question(page).inputValue(), 'Borrador sin enviar');
  assert.equal(state.posts.length, 0);
  assert.equal(state.guidedPosts.length, 1);
  assert.equal(new URL(state.guidedPosts[0].url()).pathname, guidedPath(first.id));
  assert.deepEqual(state.guidedPosts[0].postDataJSON(), { questionId: 'late_payment' });
  assert.equal(state.guidedPosts[0].headers().authorization, 'Bearer browser-test-token');
});

test('guided retry keeps the original selection and no-evidence is not a transport error', async (t) => {
  const { page, state } = await fixture(t, { mobile: true });
  state.guidedAnswer = () =>
    state.guidedPosts.length === 1
      ? responseError(503, 'AI_0001')
      : {
          json: {
            data: {
              schemaVersion: 1,
              questionId: 'handover',
              status: 'not_found',
              details: {},
              sources: [],
            },
          },
        };
  await open(page, second);
  await page.getByRole('button', { name: '¿Cómo debo entregar el inmueble?' }).click();
  await retry(page).click();
  await page
    .getByText('No encontré respaldo suficiente en el contrato.', { exact: true })
    .waitFor();
  assert.equal(await page.getByText('Pintura', { exact: true }).count(), 0);
  assert.deepEqual(
    state.guidedPosts.map((request) => request.postDataJSON()),
    [{ questionId: 'handover' }, { questionId: 'handover' }],
  );
  assert.equal(state.posts.length, 0);
  await expectNoHorizontalOverflow(page);
});
