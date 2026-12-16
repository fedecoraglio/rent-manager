---
name: rent-manager-rag
description: Work on PDF extraction and chunking, embeddings, scoped vector retrieval, and RAG chat responses about Rent Manager contracts.
---

# Indexing and RAG chat

Read [coverage](references/coverage.md) and `../rent-manager-ai/SKILL.md` for effective model configuration.

## Indexing

Document upload calls PdfChunker: read one page per document, skip empty pages, normalize whitespace, split uppercase clause headings, then use TokenTextSplitter (500 tokens, minChunkSizeChars 100, minChunkLengthToEmbed 5, keepSeparator true). Preserve documentId/propertyId/contractId/documentType/filename/page on each chunk. No usable text: 422, without OCR.

SpringAiDocumentIndexer requires an active transaction and adds batches of 16 through VectorStore. Each add invokes nomic-embed-text and stores 768-dimensional vectors; all batches share the registry transaction. Add failures are wrapped as 503 and roll back the set. Deletion requires the same transaction and a three-ID filter.

## Business query

POST `/properties/{propertyId}/contracts/{contractId}/chat` with `{ "question": "..." }` asks about documents in the scope. RagController passes strings directly to RagService without constructing DocumentScope or applying Bean Validation to the question; do not claim it applies the document controller's validations.

PgVectorDocumentRetriever searches the original question with targeted Spanish synonyms only for matching clause topics. It retrieves up to 14 chunks, filtered by propertyId, contractId, and the main RENT_CONTRACT document type. This scope deliberately excludes annexes and other document types. No vector rebuild is needed.

RagService sends a bounded set of numbered excerpts to the local model. It accepts a direct answer only with verbatim excerpts, checks the cited excerpt numbers and numeric values, and renders file/page or section from stored metadata. If evidence is absent or invalid, it returns an explicit no-evidence answer. The response is still `{answer: ...}`, with plain-text quotes and no conversation history. Do not log contract contents.

## Limitations and verification

Verifying an excerpt is not proof that the model interpreted it correctly. Preserve scope, metadata, and the no-evidence path. Do not confuse vector filtering with authorization. Test different contracts with similar text, out-of-context questions, missing documents, embedding errors, missing models, and timeouts. Changing embeddings/dimensions requires a reindexing plan; do not mix incompatible model vectors.
