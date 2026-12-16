# Rent Manager AI

A Java 21 service with PostgreSQL/pgvector, Ollama, a PDF document registry,
filesystem storage, transactional indexing, and scoped RAG chat. It can run with
Compose or as part of the platform Kubernetes application. The Go backend,
MySQL, and Angular remain separate services.

## Kubernetes deployment

Documents may be up to 60 MiB (62,914,560 bytes). Multipart requests allow 61 MiB
to include form fields and headers. Flyway V6 updates the database size constraint
without changing existing records. Deploy AI, backend, and frontend images and
sync the Ingress configuration together when increasing this limit.

Flyway migration V5 makes chunk `page` metadata optional for DOCX sections while
preserving all required document and scope fields. PDF chunks still include page
numbers. Deploy a new AI image to run this migration automatically; restarting an
older image does not include the fix. Existing documents and vectors are preserved.

See [AI Kubernetes deployment](../platform/kubernetes/ai/README.md) for the
PostgreSQL/pgvector and Ollama StatefulSets, persistent documents/models/data,
Secret preparation, GHCR image workflow, probes, and smoke checks. The API is
available through authenticated backend routes under `/v1/rental-contracts/:id`; service/ai port 8081 is internal only.

## Versions and scope

- Java 21; Spring Boot 4.0.8; Maven 3.9.11 in the Docker build.
- Spring AI BOM 2.0.1 pins future AI modules. A BOM manages dependency versions; it does not
  enable models, download models, create vectors or execute RAG.
- PostgreSQL 17 with pgvector 0.8.2; Ollama 0.12.3, running on CPU by default.
- Flyway manages the document schema; Apache PDFBox 3.0.8 validates PDF structure without
  extracting text or generating embeddings. Plain JDBC handles registry queries.
- Model configuration reserves `qwen3:4b` for generation and `nomic-embed-text` for embeddings.
  These settings take effect when the Spring AI model starters are added in later phases.

[Spring AI compatibility](https://docs.spring.io/spring-ai/reference/getting-started.html)
lists Boot 4.0.x and 4.1.x for AI 2.0.x.
[Boot requirements](https://docs.spring.io/spring-boot/4.0/system-requirements.html)
support Java 21. No preview dependencies or paid model providers are used.

## Start locally with Docker

Run these commands from `rent-manager-ai`. Docker Desktop must be running in Linux container mode.
The image build runs `mvn verify`, including tests, so local Maven and Java are optional.

1. Copy `.env.example` to `.env` (`Copy-Item .env.example .env` in PowerShell).
2. Set `POSTGRES_PASSWORD` to a local password. `.env` is ignored by Git and Docker builds.
3. Run:

```sh
docker compose up -d --build
curl http://localhost:8081/actuator/health
curl http://localhost:8081/actuator/health/readiness
curl http://localhost:8081/actuator/health/liveness
```

In PowerShell, use `Invoke-RestMethod http://localhost:8081/actuator/health/readiness`.
The application may take several seconds to start after Compose returns.
Readiness must return HTTP 200 and `UP` for `db`, `pgvector`, `ollama` and `readinessState`.
`db` checks JDBC connectivity; `pgvector` checks the installed extension; `ollama` calls
`GET /api/tags` with bounded connection/read timeouts. Readiness returns HTTP 503 on dependency failure.
Liveness checks only the application so a dependency outage does not mean the JVM must restart.
Only health endpoints are exposed through Actuator, with component status but no connection/error details.

Additional checks:

```sh
docker compose exec ollama ollama list
docker compose logs rent-manager-ai
```

For a simpler SQL check in any shell, run `docker compose exec postgres psql -U rent_manager_ai -d rent_manager_ai`
(substitute your configured user/database), then execute:

```sql
SELECT extname, extversion FROM pg_extension WHERE extname = 'vector';
```

All published ports bind to localhost. Default host ports are 8081 (AI), 5433 (PostgreSQL),
and 11434 (Ollama); change `AI_PORT`, `POSTGRES_PORT`, or `OLLAMA_PORT` in `.env` if occupied.
The containers use their internal service names/ports regardless of host port mappings.
This is a local learning environment; authentication and authorization are not implemented.

## Download the models

```sh
docker compose exec ollama ollama pull qwen2.5:3b-instruct
docker compose exec ollama ollama pull nomic-embed-text
docker compose exec ollama ollama list
```

Model downloads require internet access and several GB of disk space. Once downloaded,
inference can run locally without cloud APIs. Phase 1 health checks verify the Ollama server,
not model availability or inference quality; model pulls are deliberately explicit.
Allow several GB of available RAM for Qwen and additional memory for the other containers.
The initial CPU setup requires no GPU; inference performance depends on the host.

## Run Java on the host instead

Install Java 21 and Maven 3.9.x, then start dependencies:

```sh
docker compose up -d postgres ollama
```

Set environment variables in the shell/IDE running Java. Compose reads `.env`; Spring Boot
does **not** automatically read that file. Export its database values yourself.

| Variable | Host default / requirement |
| --- | --- |
| `POSTGRES_HOST` | `localhost` |
| `POSTGRES_PORT` | `5433` |
| `POSTGRES_DB` | `rent_manager_ai` |
| `POSTGRES_USER` | Required; match `.env` |
| `POSTGRES_PASSWORD` | Required; match `.env` |
| `OLLAMA_BASE_URL` | `http://localhost:11434` |
| `DOCUMENT_STORAGE_PATH` | `./storage` |
| `SERVER_PORT` | `8081` |

```sh
mvn verify
mvn spring-boot:run
```

Stop the Compose application container first if it occupies the same port:
`docker compose stop rent-manager-ai`.
No JPA, MySQL access or business-domain replication is introduced. JDBC is sufficient for
connectivity and the document registry.

## Persistence and shutdown

Named volumes preserve PostgreSQL data, downloaded models and `/app/storage` across container
restarts/recreation. The document volume is mounted and writable by the non-root application user;
PDFs are stored there. Set `DOCUMENT_STORAGE_PATH` for host execution. Compose
intentionally fixes it to the mounted `/app/storage` directory.

```sh
docker compose down
```

This keeps volumes. `docker compose down -v` permanently deletes this stack's database, models
and documents. PostgreSQL initialization SQL runs only for a new database volume; changing
`.env` credentials does not change users/passwords already stored in that volume.
For an existing database missing pgvector, connect with an administrative user and execute
`CREATE EXTENSION IF NOT EXISTS vector;`. Flyway applies versioned registry migrations from
`src/main/resources/db/migration` at startup, including to an existing Phase 1 volume.
Do not edit an already-applied migration; add a new version for later schema changes.

## Phase 2 document API

All routes use `/properties/{propertyId}/contracts/{contractId}/documents`.
References are opaque external IDs (1–64 ASCII letters, digits, underscores or hyphens).
The AI service does not check whether they exist in Go/MySQL. Every registry query, including
download and deletion, is scoped by both references. This is data scoping, not user authorization.

| Method | Suffix | Result |
| --- | --- | --- |
| POST | none | Multipart `file` and `type`; HTTP 201, metadata and Location header |
| GET | none | HTTP 200, array of registered documents |
| GET | `/{documentId}` | HTTP 200, original file and media type; append `?download=true` for attachment |
| DELETE | `/{documentId}` | HTTP 204 after registry and file deletion |

Types: `RENT_CONTRACT`, `GUARANTEE`, `ANNEX`, `INVENTORY`, `HANDOVER`, `OTHER`.
Uploads accept PDF (`.pdf`, `application/pdf`) and Word DOCX (`.docx`,
`application/vnd.openxmlformats-officedocument.wordprocessingml.document`). PDFs must have at least one page.
Both formats require valid, unencrypted files with readable text and a maximum size of 60 MiB.
DOCX indexing reads paragraphs and tables in order, splits on Word headings and uppercase clause
labels, then applies the same token splitter used for PDF. DOCX source metadata uses section
headings when available. PDF source metadata uses page numbers.
The total multipart request limit is 21 MiB. Filename directories are stripped; filenames
with control characters or more than 255 characters are rejected.

```sh
curl -F "file=@contract.pdf;type=application/pdf" -F "type=RENT_CONTRACT" http://localhost:8081/properties/123/contracts/456/documents
curl http://localhost:8081/properties/123/contracts/456/documents
curl -o downloaded.pdf http://localhost:8081/properties/123/contracts/456/documents/DOCUMENT_ID
curl -X DELETE http://localhost:8081/properties/123/contracts/456/documents/DOCUMENT_ID
```

Use `curl.exe` in Windows PowerShell if `curl` is aliased. Replace `DOCUMENT_ID` with the upload response ID.
Upload and list metadata use this shape:

```json
{
  "id": "123_456_RENT_CONTRACT",
  "type": "RENT_CONTRACT",
  "filename": "contract.pdf",
  "contentType": "application/pdf",
  "size": 245812,
  "createdAt": "2026-09-26T12:00:00Z"
}
```

List responses wrap these records in an array. Internal paths and stored filenames are not
returned. Downloads preserve the original filename and use `no-store` and `nosniff` headers.
Invalid documents, invalid scope references or unknown types return 400; unsupported file types return 415;
oversized uploads return 413; documents without readable text return 422; missing or out-of-scope documents return 404. Registry/storage
outages return 503. Errors use Spring's `application/problem+json` format without SQL or
physical paths in the response.

Original files live at `properties/{propertyId}/contracts/{contractId}/{fileVersionUuid}.{pdf|docx}` beneath the
storage root. Duplicate original filenames never overwrite one another. PostgreSQL's
`documents` table records the business document ID, references, type, original/stored filenames, relative path,
MIME type, byte size and UTC creation/update timestamps; it does not store the original file bytes. Relative
paths allow moving the storage volume without rewriting registry paths.

### Transaction and filesystem cleanup

The service uses an explicit `TransactionTemplate`, so the orchestration remains visible
and service classes can be `final` without transaction proxies.

- Upload validates first, begins a database transaction, writes a temporary file and renames
  it to its UUID filename, then inserts metadata. A confirmed rollback removes the new file.
  A write failure cleans up the partial temporary file before any registry insert.
- Delete locks the scoped registry row, renames the file with a `.deleting` suffix, deletes the
  row and commits. After commit it unlinks the staged file; rollback restores the original.
  A missing physical file does not prevent deleting a stale registry row.
- If the commit outcome is unknown, retain the physical file and log the document ID.
  Removing it could discard a file whose registry insert actually committed. A post-commit
  unlink failure returns 503 and logs the document ID; the registry row is already deleted.
- A process crash or a second filesystem failure during compensation can require manual
  reconciliation. There is no distributed transaction, background cleanup job or automatic
  crash recovery in Phase 2. Registry rows and vectors share the same transaction.

For reconciliation, stop the AI application while leaving PostgreSQL available. Use the
logged document ID and registry `storage_path` to inspect the exact file. A `.deleting` file with a
remaining registry row should be restored to its original name (provided no original exists);
one without a row can be removed. An uploaded file without a registry row can be removed after
confirming no upload is active. Remove stale `.upload-*.tmp` files only while the service is
stopped. Preserve anything ambiguous and investigate before deleting. A missing registered
file requires restoring a backup or explicitly deleting its stale registry entry via the API.

### Verification

`mvn verify` (also run during the Docker build) covers DOCX chunking, PDF validation, filesystem safety,
duplicate filenames, scoped access and transaction compensation/uncertain outcomes.
The symlink test runs on Linux/macOS; Docker runs it on Windows hosts too.

With the stack running, this PowerShell 7 script exercises real HTTP APIs and PostgreSQL:

```powershell
./scripts/smoke-documents.ps1
# Also restart the local Compose service between upload and download to verify persistence:
./scripts/smoke-documents.ps1 -RestartService
```

It generates its own valid PDF, uses unique external references and deletes its test documents.
It checks duplicate uploads, byte-identical download, isolated listing, foreign-scope reads
and deletes, invalid PDF/type, multipart size limits and successful deletion.

Phase 2 validation: all 17 tests passed in the Java 21 Docker build. The live smoke test
passed against PostgreSQL, including document persistence across a service restart.
Readiness returned `UP` after verification.

## Next increments

Phase 1 validation: the Docker build completed `mvn verify` with five passing tests.
The full Compose stack started successfully, readiness reported all four components `UP`,
SQL confirmed pgvector 0.8.2, and the non-root service user could write to the document volume.
Stopping Ollama produced readiness HTTP 503 while liveness remained HTTP 200; restarting
Ollama restored readiness. Model downloads and inference are not part of this bootstrap check.

1. **Phase 2 complete:** document registry migration, filesystem storage and scoped
   upload/list/download/delete APIs. No PDF content is extracted or indexed yet.
2. **Phase 3:** explicitly show `PagePdfDocumentReader -> TokenTextSplitter -> embedding model ->
   PgVectorStore.add()`. Embeddings represent text numerically for similarity search; Qwen is
   not needed to index documents. Keep a dedicated registry and metadata on every vector chunk.
3. **Phase 4:** test retrieval scoped by both property and contract, including cross-contract
   isolation, before adding generation.
4. **Phase 5:** retrieve context and ask Qwen to answer only from that context, including an
   explicit not-found response. This is the generation step of RAG.
5. **Phases 6–9:** Angular documents, stateless assistant, error cleanup and source citations.
6. **Kubernetes manifests available:** see the deployment guide above; validate
   the live rollout and smoke checks in the target cluster.

Frontend inspection on `master` found standalone Angular 21 Material components, signals,
Tailwind styling, translations, `core` API/read services and feature write services. Future UI
belongs under `feature/rent-contract/view` with document/assistant components and service-owned
HTTP calls. Extend `core/config/AppConfig` and `/assets/config.json` with an independent
`aiApiBaseUrl`, following the existing `apiBaseUrl` naming. No Angular files change in Phases 1–2.

## Commands
```sh
docker compose logs rent-manager-ai --tail=100
docker compose up -d --build rent-manager-ai
docker compose exec ollama ollama list
docker compose exec ollama ollama pull nomic-embed-text
docker compose exec ollama ollama pull qwen2.5:3b-instruct
```

### Business IDs and contract replacement

Document IDs are strings: `{propertyId}_{contractId}_RENT_CONTRACT` for the
single rental contract, and `{propertyId}_{contractId}_{type}_{uuid}` for other
types. Underscores inside references are escaped as `~` to prevent collisions
between different property/contract pairs. Use the returned ID in API URLs.
Chunk IDs remain UUIDs. Physical PDFs keep independent UUID filenames so a
replacement never overwrites the previous file before its database commit.

Uploading RENT_CONTRACT again replaces its registry row and all vector chunks
in one transaction, preserves its logical ID and createdAt, and updates updatedAt.
The old PDF is removed only after commit. On rollback the new PDF is removed
and the old registry/vectors/file remain available. Post-commit cleanup failures
are logged for reconciliation; they do not undo a successful replacement.
POST still returns 201 and Location for both creation and replacement.
Other document types remain independently uploadable, including duplicate filenames.

PostgreSQL transaction advisory locks serialize uploads, downloads and deletions
within each scope, including concurrent first uploads. A partial unique index
also enforces one RENT_CONTRACT per scope. Long indexing requests can delay other
operations in that scope; transaction timeout still applies.

Migration V3 converts existing registry IDs and vector metadata/FKs without
renaming PDFs or recalculating embeddings. Existing API document URLs change;
clients must refresh document lists. If duplicate RENT_CONTRACT rows exist, V3
fails explicitly without deleting them: back up PostgreSQL and PDFs and resolve
those duplicates before retrying. Stop old API instances before the migration;
they expect UUID document IDs. Rolling back the image alone is not supported
after V3; restore a consistent pre-migration database/files backup if needed.

## Backend gateway

The browser now accesses AI through authenticated Go endpoints under
`/v1/rental-contracts/:rentalContractId/documents` and `/chat`. The backend derives
the property ID from MySQL. AI has no public `/ai` Ingress; it remains an internal
ClusterIP service. See `../platform/kubernetes/ai/README.md` for API envelopes,
authorization boundaries, timeouts and deployment verification. Direct API paths
below are intended for internal service calls and administrator smoke checks.

### Contract chat smoke check

On an isolated local AI instance with PostgreSQL and Ollama ready, run:

```powershell
pwsh ./scripts/smoke-documents.ps1 -CheckChat
```

This optional check uploads synthetic PDFs in a unique scope, asks the actual
model to cite the replacement contract's expiration date, checks that the same
question returns no information in a different contract scope, and asks about
an unsupported detail. The script removes its synthetic documents. It tests
the AI service directly, not the Angular → Go request path.

### Guided contract chat

The existing text chat endpoint is unchanged. The system-defined questions are delivered by Go
through authenticated `GET /v1/rental-contracts/chat/questions`. Angular sends only a question ID
to `POST /v1/rental-contracts/{id}/chat/guided`. Go resolves the property from the rental contract
before calling the private AI endpoint
`POST /properties/{propertyId}/contracts/{contractId}/chat/guided`.

The public response is wrapped in `data`. Example with fictional evidence:

```json
{
  "data": {
    "schemaVersion": 1,
    "questionId": "expiration",
    "status": "partial",
    "details": { "endDate": "30/11/2029" },
    "sources": [
      {
        "field": "endDate",
        "filename": "sample.docx",
        "clause": "TÉRMINO",
        "quote": "El contrato vence el 30/11/2029."
      }
    ]
  }
}
```

| Question ID | Detail keys |
|---|---|
| `expiration` | `endDate`, `notice` |
| `late_payment` | `paymentWindow`, `penaltyRate`, `penaltyStart`, `penaltyBasis` |
| `handover` | `vacancy`, `condition`, `painting`, `keys`, `clearance`, `handoverNotice` |

Values remain literal strings, not parsed dates, percentages or computed charges. Each value
must occur inside a verified contiguous quotation in a retrieved excerpt of the main
`RENT_CONTRACT`; location metadata is taken from the excerpt, not generated by the model.
Missing fields are omitted. Status is `answered` when all fields are supported, `partial`
when some are supported, and `not_found` when none are supported. Transport failures are
errors, not missing evidence. An exact quotation does not guarantee a correct interpretation.
No new index, migration, or document re-upload is required.
