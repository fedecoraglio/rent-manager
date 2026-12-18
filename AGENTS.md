# Rent Manager agent guide

Rent Manager manages rental properties, contracts, payments and inflation
adjustments. Angular calls the Go API under `/v1`; Go owns the business
records in MySQL and calls the internal Java service for contract documents and
AI answers. Java owns the document files, registry and vectors, and uses Ollama.
The browser must not call Java, databases, or Ollama directly.

## Where to work

| Scope | Additional instructions |
| --- | --- |
| Go API, domain rules, MySQL | [rent-manager-backend/AGENTS.md](rent-manager-backend/AGENTS.md) |
| Angular UI and browser tests | [rent-manager-frontend/AGENTS.md](rent-manager-frontend/AGENTS.md) |
| Java document and AI service | [rent-manager-ai/AGENTS.md](rent-manager-ai/AGENTS.md) |
| Kubernetes, Argo CD and image workflows | [platform/AGENTS.md](platform/AGENTS.md) (also consult for workflows in `.github/workflows/`) |

Read this guide and the guide closest to each file you touch. Before editing,
trace the actual entry point, interfaces, persistence, tests and runtime config.
The [topic skills](.claude/skills/) are useful for discovery but may describe
older behavior; source, migrations and manifests take precedence for facts.

## Working rules

- Keep changes scoped; reuse existing patterns. Ask before adding or upgrading
  dependencies. Write code and technical documentation in English.
- Preserve API compatibility across services. Verify JSON fields, dates, money,
  errors, permissions and timeouts at each affected boundary; do not assume all
  endpoints have the same auth or response shape.
- Use synthetic fixtures; never commit production credentials, tokens, private
  contracts, real data or backups. Do not include them in logs or PRs.
- Run the relevant checks from each component directory. Report what was mocked
  versus tested end to end and what was not run. Do not apply cluster changes,
  deploy, or merge a PR unless explicitly requested.
