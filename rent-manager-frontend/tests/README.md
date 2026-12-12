# Contract documents browser regression tests

This suite exercises the Angular app in Chromium with mocked Go responses. It
does not exercise the real backend or index files. Playwright is a standalone
test tool; it does not change the app's package dependencies or lockfile.

From the frontend directory, run `npm ci` and `npm start`. In a second POSIX
shell, also from the frontend directory:

```sh
tool_dir="$(mktemp -d)"
npm install --prefix "$tool_dir" playwright@1.65.2
"$tool_dir/node_modules/.bin/playwright" install chromium
NODE_PATH="$tool_dir/node_modules" node --test tests/contract-documents.browser.test.cjs
```

With a compatible system Chromium installed, set
`RM_CHROMIUM_PATH=/path/to/chromium` on the test invocation and skip the
browser download. Set `RM_BASE_URL` to test an app served at a different
address and `RM_SCREENSHOTS` to save desktop and mobile screenshots.

If `npm ci` reports a lockfile mismatch from optional peer dependencies, retry
with `npm ci --legacy-peer-deps` without regenerating the lockfile. In
environments where Chromium cannot retrieve Google Fonts,
`RM_MATERIAL_ICONS_FONT=/path/to/MaterialIcons.ttf` can load a local copy for
screenshots only.

## Contract AI chat

The chat suite uses the same Chromium setup and mocks all Go endpoints. Run it
with:

```sh
NODE_PATH="$tool_dir/node_modules" node --test tests/contract-chat.browser.test.cjs
```

Set `RM_CHAT_SCREENSHOTS` to capture the contract list and desktop/mobile chat.
The screenshots and test questions use synthetic fixtures; these tests do not
call the AI service or use a real contract.

## Main navigation

Use the same Chromium setup to verify the authenticated menu on desktop and
mobile. With mocked API responses it checks space recovery, grouped links,
active deep routes, focus, backdrop, logout, and breakpoint changes.

```sh
NODE_PATH="$tool_dir/node_modules" node --test tests/main-navigation.browser.test.cjs
```

Set `RM_NAV_SCREENSHOTS` to capture desktop and mobile layouts.

## Dashboard collections

Use the same Chromium setup to test collections against synthetic API payloads.

```sh
NODE_PATH="$tool_dir/node_modules" node --test tests/dashboard-collections.browser.test.cjs
```

Set `RM_DASH_SCREENSHOTS` for desktop and mobile captures. The tests cover
currency separation, payment dates, projected installments, date boundaries,
navigation, pagination, missing currency, unavailable schedules, and retries.

The dashboard covers active contracts. It reads the paginated property
summaries for the contract identity and currency, then reuses the contract
payment schedules. The collected indicator uses recorded, paid installments
dated in the current local month through today. The 30-day projection includes
unpaid installments due from today through day 29; it excludes overdue
installments. Amounts without a currency are not assigned a default currency.

## CPI calculation details

```sh
NODE_PATH="$tool_dir/node_modules" node --test tests/ipc-adjustment.browser.test.cjs
```

The browser tests mock Go responses for exact/fallback/missing index windows
and non-adjustment periods. Set `RM_IPC_SCREENSHOTS` for a mobile capture.
