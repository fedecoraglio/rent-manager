# Angular frontend

Angular 21, TypeScript, RxJS, Angular Material/CDK and ngx-translate.
The application lives in `projects/rent-manager-frontend/src/app/`.

## Layout and conventions

- `feature/<domain>` owns routes, screens, feature state, forms and writes;
  `core/` owns shared domain models/read services plus API, runtime config,
  auth, error/loading interceptors and i18n. `layout/` owns the shells;
  `ui/` owns reusable presentation. Avoid imports between sibling features
  and from shared layers into features.
- Keep HTTP in API services, using the existing URL builder and JWT
  interceptor; keep screen orchestration out of presentational components.
  Load configuration from `public/assets/config.json` (overridable at
  runtime). Do not hardcode a deployment host, token or property ID.
  Preserve backend DTO field names and envelopes.
- Follow the adjacent standalone component, OnPush, signals, RxJS and
  reactive-form patterns. Use existing teardown patterns. Reuse Material
  components, table/form patterns, notifications and accessible controls.
  Tailwind is already configured: preserve existing usages, but do not
  introduce Tailwind into new work or add dependencies without authorization.
- Put UI copy in `public/assets/i18n/` and update ES and EN together.
  Preserve loading, empty and error states, focus, keyboard access,
  responsive layout and direct navigation to lazy routes.
- Use the existing error/loading interceptors and distinguish recoverable
  screen errors from global session errors. For uploads, use `FormData`
  without manually setting Content-Type; allow for backend processing and
  distinguish a failed refresh from a failed upload.

## Run and verify

- Run `npm ci`, `npm start` (port 4200), `npm run build` and `npm run lint`.
  Use `npm run format:check` for formatting and the checked-in Prettier config
  for style. Node 22 is the container baseline. Check `angular.json` before
  relying on `npm test`: the Karma target is not the browser regression suite.
- Use [tests/README.md](tests/README.md) for standalone Playwright/Chromium
  commands (no app dependency added). Those tests mock Go responses.
  Exercise direct routes, validation, errors and desktop/mobile behavior;
  use a real backend when verifying an integration.
