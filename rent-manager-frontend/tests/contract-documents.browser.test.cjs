const assert = require('node:assert/strict');
const { mkdir, readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { after, before, test } = require('node:test');
const { chromium, devices } = require('playwright');

const baseUrl = process.env.RM_BASE_URL || 'http://localhost:4200';
const routeFor = (id) => `/app/rent-contracts/documents/${id}`;
const apiFor = (id) => `/v1/rental-contracts/${id}/documents`;
const pdfMime = 'application/pdf';
const docxMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const maxBytes = 20 * 1024 * 1024;
const file = (name = 'agreement.docx', mimeType = docxMime, size = 8) => ({
  name,
  mimeType,
  buffer: Buffer.alloc(size, 0x61),
});
const documentRecord = (filename = 'previous.pdf', type = 'RENT_CONTRACT') => ({
  id: filename,
  type,
  filename,
  contentType: filename.endsWith('.docx') ? docxMime : pdfMime,
  size: 4096,
  createdAt: '2026-10-25T10:00:00Z',
});
const contract = (id) => ({
  id,
  property_id: id + 10,
  tenant_id: id + 20,
  status_id: 1,
  start_date: '2026-01-01',
  end_date: '2027-01-01',
  monthly_amount: 800,
  property: { id: id + 10, title: `Property ${id}` },
  tenant: { id: id + 20, name: `Tenant ${id}` },
});
const loaded = (page) =>
  page.getByRole('heading', { name: 'Documentos del contrato', exact: true }).waitFor();
const uploadButton = (page) => page.getByRole('button', { name: 'Subir documento', exact: true });
const fileInput = (page) => page.locator('input[type="file"]');
const listRetry = (page) => page.getByRole('button', { name: 'Reintentar', exact: true });
const refresh = (page) => page.getByRole('button', { name: 'Actualizar listado' });
const choose = async (page, type) => {
  const selector = page.getByRole('combobox', { name: 'Tipo de documento' });
  await selector.click();
  await page.getByRole('option', { name: type }).click();
};
const until = (predicate, message) =>
  new Promise((resolve, reject) => {
    const end = Date.now() + 5000;
    const poll = () => {
      if (predicate()) resolve();
      else if (Date.now() >= end) reject(new Error(message));
      else setTimeout(poll, 25);
    };
    poll();
  });
const isDisabled = async (button) => assert.equal(await button.isDisabled(), true);
const selectedFileName = (page) => fileInput(page).evaluate((element) => element.files[0]?.name);
const assertNoHorizontalOverflow = (page) =>
  page.evaluate(() => {
    if (document.documentElement.scrollWidth > window.innerWidth + 1) {
      throw new Error('The entire page scrolls horizontally');
    }
  });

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
  await page.addInitScript(() => {
    localStorage.setItem('rent_manager_access_token', 'browser-test-token');
    localStorage.setItem('rent_manager_language', 'es');
  });
  const state = {
    requests: [],
    posts: [],
    listReads: 0,
    docs: options.documents || [],
    listCode: options.listCode || 200,
    postCode: options.postCode || 201,
    afterUploadListCode: 200,
    postGate: null,
  };
  await page.route('**/assets/config.json', (route) =>
    route.fulfill({ json: { apiBaseUrl: '/v1' } }),
  );
  await page.route('**/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    state.requests.push(path);
    const respond = (data, status = 200) => route.fulfill({ status, json: { data } });
    const error = (status) => route.fulfill({ status, json: { message: 'Fixture response' } });
    if (path === '/v1/rental-contracts') return respond([contract(101), contract(202)]);
    if (path === '/v1/rental-contracts/404') return error(404);
    const match = /^\/v1\/rental-contracts\/(\d+)(\/documents)?$/.exec(path);
    if (match && !match[2]) return respond(contract(Number(match[1])));
    if (match && request.method() === 'GET') {
      state.listReads++;
      return state.listCode === 200 ? respond(state.docs) : error(state.listCode);
    }
    if (match && request.method() === 'POST') {
      state.posts.push(request);
      if (state.postGate) await state.postGate;
      if (state.postCode !== 201) return error(state.postCode);
      const multipart = request.postDataBuffer().toString('utf8');
      const filename = /filename="([^"]+)"/.exec(multipart)[1];
      const type = /name="type"\r\n\r\n([A-Z_]+)/.exec(multipart)[1];
      const uploaded = documentRecord(filename, type);
      state.docs = [
        uploaded,
        ...state.docs.filter((item) => type !== 'RENT_CONTRACT' || item.type !== type),
      ];
      state.listCode = state.afterUploadListCode;
      return respond(uploaded, 201);
    }
    if (path === '/v1/contract-catalogs/statuses') {
      return respond([{ id: 1, code: 'ACTIVE', name: 'Activo' }]);
    }
    return respond([]);
  });
  return { page, state };
}

async function view(page, id = 202) {
  await page.goto(baseUrl + routeFor(id));
  await loaded(page);
}

async function screenshot(page, name) {
  const directory = process.env.RM_SCREENSHOTS;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  const fontPath = process.env.RM_MATERIAL_ICONS_FONT;
  if (fontPath) {
    // Capture-only fallback for environments where the browser cannot reach Google Fonts.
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

test('opens documents for the clicked contract row; loads real route ID and preserves view/edit', async (t) => {
  const { page, state } = await fixture(t, { documents: [documentRecord()] });
  await page.goto(baseUrl + '/app/rent-contracts');
  const row = page.getByRole('row').filter({ hasText: 'Property 202' });
  await row.getByRole('button', { name: 'Documentos', exact: true }).click();
  await page.waitForURL((url) => url.pathname === routeFor(202));
  await loaded(page);
  await page.getByText('Property 202', { exact: true }).waitFor();
  await page.getByText('Tenant 202', { exact: true }).waitFor();
  await page.getByText('Activo', { exact: true }).waitFor();
  await page.getByText('previous.pdf', { exact: true }).waitFor();
  assert(state.requests.includes(apiFor(202)));
  assert(!state.requests.includes(apiFor(101)));
  await screenshot(page, 'contract-documents-desktop');
  await page.reload();
  await page.getByText('previous.pdf', { exact: true }).waitFor();
  await page.getByRole('link', { name: /volver/i }).click();
  await row.getByRole('button', { name: /^(ver|detalle)/i }).waitFor();
  await row.getByRole('button', { name: /editar/i }).waitFor();
});

test('missing contract stops upload and does not request documents', async (t) => {
  const { page, state } = await fixture(t);
  await view(page, 404);
  await page
    .getByText(/no (se pudo|se encontró|encontramos).*contrato/i)
    .first()
    .waitFor();
  assert(!state.requests.includes(apiFor(404)));
  assert.equal(await fileInput(page).count(), 0);
});

test('list error can be retried into an empty state; mobile layout fits viewport', async (t) => {
  const { page, state } = await fixture(t, { listCode: 503, mobile: true });
  await view(page);
  await listRetry(page).waitFor();
  state.listCode = 200;
  await listRetry(page).click();
  await page
    .getByText(/no (hay|tiene).*documentos|todavía no.*documentos/i)
    .first()
    .waitFor();
  assert.equal(state.listReads, 2);
  await assertNoHorizontalOverflow(page);
  if (process.env.RM_SCREENSHOTS) {
    state.docs = [documentRecord()];
    await page.reload();
    await page.getByText('previous.pdf', { exact: true }).waitFor();
    await assertNoHorizontalOverflow(page);
  }
  await screenshot(page, 'contract-documents-mobile');
});

test('requires a type and valid non-empty PDF/DOCX within 20 MiB', async (t) => {
  const { page } = await fixture(t);
  await view(page);
  await isDisabled(uploadButton(page));
  await fileInput(page).setInputFiles(file('image.png', 'image/png'));
  await choose(page, /anexo/i);
  await isDisabled(uploadButton(page));
  await fileInput(page).setInputFiles(file('oversized.pdf', pdfMime, maxBytes + 1));
  await isDisabled(uploadButton(page));
  await fileInput(page).setInputFiles(file('empty.pdf', pdfMime, 0));
  await isDisabled(uploadButton(page));
  await fileInput(page).setInputFiles(file('wrong-type.pdf', 'text/plain'));
  await isDisabled(uploadButton(page));
  await fileInput(page).setInputFiles(file('valid.pdf', pdfMime));
  assert.equal(await uploadButton(page).isEnabled(), true);
  await fileInput(page).setInputFiles([]);
  await isDisabled(uploadButton(page));
  await fileInput(page).setInputFiles(file());
  await page.getByText('agreement.docx', { exact: false }).first().waitFor();
  assert.equal(await uploadButton(page).isEnabled(), true);
});

test('cancels replacement; confirms, submits only once, refreshes and clears afterward', async (t) => {
  const { page, state } = await fixture(t, {
    documents: [documentRecord(), documentRecord('annex.pdf', 'ANNEX')],
  });
  await view(page);
  await page.getByText('previous.pdf', { exact: true }).waitFor();
  await choose(page, /contrato/i);
  await fileInput(page).setInputFiles(file());
  const confirm = (accept) =>
    page.once('dialog', async (dialog) => {
      assert.match(dialog.message(), /reemplaz/i);
      assert.match(dialog.message(), /procesad/i);
      await (accept ? dialog.accept() : dialog.dismiss());
    });
  confirm(false);
  await uploadButton(page).click();
  assert.equal(state.posts.length, 0);
  assert.equal(await selectedFileName(page), 'agreement.docx');

  let release;
  state.postGate = new Promise((resolve) => (release = resolve));
  try {
    confirm(true);
    await uploadButton(page).click();
    await until(() => state.posts.length === 1, 'Expected one POST');
    await page
      .getByRole('status')
      .filter({ hasText: /procesando el documento/i })
      .waitFor();
    const submit = uploadButton(page);
    await isDisabled(submit);
    await submit.evaluate((button) =>
      button.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
    );
    assert.equal(state.posts.length, 1);
    const request = state.posts[0];
    assert.equal(new URL(request.url()).pathname, apiFor(202));
    assert.equal(request.headers().authorization, 'Bearer browser-test-token');
    assert.match(request.headers()['content-type'], /^multipart\/form-data; boundary=/);
    const body = request.postDataBuffer().toString('utf8');
    assert.match(body, /name="type"\r\n\r\nRENT_CONTRACT/);
    assert.match(body, /name="file"; filename="agreement.docx"/);
    assert.doesNotMatch(body, /name="property(?:Id|_id)"/);
  } finally {
    release();
  }
  await page.getByText('agreement.docx', { exact: true }).waitFor();
  await page.getByText('previous.pdf', { exact: true }).waitFor({ state: 'hidden' });
  assert.equal(await selectedFileName(page), undefined);
  assert.equal(state.listReads, 2);
  await isDisabled(uploadButton(page));
});

test('keeps selection after a failed POST; timeout requires refreshing before retry', async (t) => {
  const { page, state } = await fixture(t, { postCode: 422 });
  await view(page);
  await choose(page, /anexo/i);
  await fileInput(page).setInputFiles(file('retry.pdf', pdfMime));
  await uploadButton(page).click();
  await until(() => state.posts.length === 1, 'Expected failed POST');
  await page.waitForFunction(() => {
    const button = [...document.querySelectorAll('button')].find((item) =>
      item.textContent.includes('Subir documento'),
    );
    return button && !button.disabled;
  });
  assert.equal(await selectedFileName(page), 'retry.pdf');
  assert.equal(state.posts.length, 1);

  state.postCode = 504;
  await uploadButton(page).click();
  await refresh(page).waitFor();
  assert.equal(await selectedFileName(page), 'retry.pdf');
  await isDisabled(uploadButton(page));
  assert.equal(state.posts.length, 2);
  await refresh(page).click();
  await until(() => state.listReads === 2, 'Expected a manual list refresh');
  assert.equal(state.posts.length, 2);
});

test('reports successful upload and separate list error after refresh failure', async (t) => {
  const { page, state } = await fixture(t);
  state.afterUploadListCode = 503;
  await view(page);
  await choose(page, /anexo/i);
  await fileInput(page).setInputFiles(file('uploaded.pdf', pdfMime));
  await uploadButton(page).click();
  await listRetry(page).waitFor();
  await page
    .getByText(/documento (subido|cargado)|se subió.*documento/i)
    .first()
    .waitFor();
  assert.equal(await selectedFileName(page), undefined);
  assert.equal(state.posts.length, 1);
  state.listCode = 200;
  await listRetry(page).click();
  await page.getByText('uploaded.pdf', { exact: true }).waitFor();
  assert.equal(state.posts.length, 1);
});
