# Java AI service

Java 21, Spring Boot 4.0, Spring AI 2.0, PostgreSQL 17/pgvector, Flyway and
Ollama. Stores original files, indexes document chunks and answers contract
questions. See [README.md](README.md) for local environment and contracts.

## Boundaries

- Under `src/main/java/com/rentmanager/ai/`, keep HTTP DTOs, controllers and
  exception mapping in `adapter/in/web`; document/chat orchestration in
  `application/{document,rag}`; business types in `domain`;
  outbound interfaces in `port/out`; storage, SQL/vector and model adapters
  in `adapter/out`. Use constructor injection and `config/` for wiring.
- The service is internal. Keep the Go API as the user-facing authorization
  boundary. Java scopes operations by both property and contract; retrieval
  additionally requires `RENT_CONTRACT`, excluding annexes and other types.
  Filtering is not caller authentication. Never log document text, prompts
  containing private data or credentials.
- Preserve PDF/DOCX validation, optional page metadata, file/registry/vector
  consistency and the single `RENT_CONTRACT` replacement rule. Preserve
  transaction and filesystem compensation paths; if the outcome is unknown,
  reconcile rather than blindly deleting or retrying.
- Preserve document ID, property ID, contract ID, type, filename and available
  page/section evidence. Use the existing `nomic-embed-text`/768-dimensional
  setup; embedding changes require a reindex plan. Check the effective model
  in `config/AiConfiguration.java`, not just `application.yml`. Add new
  Flyway migrations in `src/main/resources/db/migration/`.
- Keep free-text and guided response shapes distinct. Preserve guided
  question IDs, schema version, partial/no-evidence states and validated
  quotes. A verbatim quote is not proof of correct interpretation.
  Use the existing web exception mapper; Go translates upstream errors into
  its own public contract.

## Run and verify

- Use local settings from `.env.example` and `docker compose up -d --build`.
  For a host JVM, follow the README's PostgreSQL/Ollama setup and run
  `mvn spring-boot:run`. Run `mvn verify` for compilation, JUnit and
  Spotless checks; use `mvn spotless:apply` to format changed Java files.
- Test file validation/chunking, replacement and rollback, cross-contract
  isolation, missing evidence and dependency failures. The README's
  `pwsh ./scripts/smoke-documents.ps1 -CheckChat` uses synthetic data
  against a running Java service, not the Angular → Go boundary.
