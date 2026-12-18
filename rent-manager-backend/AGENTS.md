# Go backend

Go 1.25.4, Gin, MySQL via `database/sql` and Squirrel, golang-migrate,
JWT and bcrypt. The backend owns contracts, payment schedules, IPC/interest
calculations and the browser-facing API; Java owns document processing.

## Boundaries and conventions

- [cmd/api/main.go](cmd/api/main.go) is the composition root. Wire settings,
  repositories, policies, use cases, handlers and the router there.
- Under `internal/core/`, `domain` owns business types/errors, `port` defines
  dependency interfaces, and `service` contains reusable calculations.
  `usecase/<feature>` orchestrates each operation via `Execute(ctx, ...)`.
  Use `New…UseCase` constructors and propagate the caller's context.
- Put normalization and business validation in feature policies under
  `internal/core/policy/`, invoked by the use case. Keep transport binding
  and conversion in `internal/adapter/http/`; keep SQL in
  `internal/adapter/store/mysql/` and upstream calls in `internal/adapter/ai/`.
  The core must not import these adapters. Format Go files with `gofmt`.
- Startup checks MySQL and runs embedded migrations. Add paired up/down
  migrations under `internal/adapter/store/mysql/migrations/`; do not edit
  applied migrations. Policy checks do not replace database constraints.

## HTTP and security

- Check [router.go](internal/adapter/http/router.go) and the handler/DTO before
  changing a route. Use the existing JSON `{data: ...}` success envelope and
  map typed `domain.AppError` through [error.go](internal/adapter/http/error.go)
  to HTTP status and `{code,message}`. Preserve existing endpoint-specific
  exceptions, including binary responses; do not leak internal errors.
- Check JWT middleware and resource query scope explicitly. A valid JWT alone
  does not imply per-record authorization. For documents/chat, resolve the
  property from the requested rental contract; never accept property scope
  from the browser. Call Java through `port.DocumentGateway`.
- Preserve the document multipart limits and AI timeout/error mapping across
  adapters. Do not automatically retry uploads with an uncertain outcome.

## Run and verify

- For local API work, configure a private `.env` from `.env.example`.
  Use `docker compose up -d mysql` for local MySQL if needed, then
  `go run ./cmd/api`. Document/chat flows also need the AI service.
- Run `go build ./cmd/api` and `go test ./...`. Follow adjacent `_test.go`
  tests for policies, calculations, HTTP contracts and fake AI clients.
  Verify authentication, scope, invalid input, missing data and upstream
  failures for affected routes; use real MySQL for persistence changes.
