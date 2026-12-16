# Phase 3: Documents and Cited Answers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A person adds a PDF and a Word file to a space, asks a question, gets an answer with citations, and can open every citation and see how the answer was found.

**Architecture:** Uploads are saved to disk and queued in Postgres. A separate worker process, running one job at a time from the same image, turns a file into passages, embeds them and switches the document to its new index in one transaction. Asking a question runs a hybrid search in Postgres, sends the chosen passages to the space's model, and streams the answer and its recorded steps to the browser.

**Tech Stack:** Added to the API: `procrastinate` (job queue), `pgvector`, `pypdfium2`, `python-docx`, `beautifulsoup4`, `markdown-it-py`. Added to the web app: `react-markdown`, `remark-gfm`.

**Spec:** [docs/superpowers/specs/2026-12-15-rag-workspace-design.md](../specs/2026-12-15-rag-workspace-design.md), sections 2, 3, 5, 6 and 9

## What this phase includes, and what waits

| In this phase | Later |
|---|---|
| PDF with text, DOCX, MD, TXT, HTML | PPTX, XLSX and CSV (phase 4, with their own ways of splitting) |
| Splitting by heading, with the heading path and page kept | Automatic choice of method, PageIndex trees (phase 4) |
| Quick search: meaning and keywords together | Deep search, and Auto choosing it (phase 4). Until then Auto and Deep use Quick, and the panel says so |
| | Scans, images, audio, video (phase 5). A PDF without text is refused with that reason |

## Decisions made here

| Topic | Decision | Why |
|---|---|---|
| Size limit | 200 MB a file, set by `MAX_FILE_MB` | Text documents are far smaller; media gets its own limit in phase 5 |
| Where files live | `/data/files/<document id>`, never under the name the person gave | A file name can't then lead outside the folder |
| Reading files | In a child process with a time limit (120 s) and a memory limit (512 MB) | A broken file can't stop the worker |
| Counting tokens | An estimate: 4 Latin characters or 1.5 other characters to a token | Exact counts differ by provider, and the usual library downloads data while running |
| Provider calls | The existing `ProviderClient`, with streaming added | It already limits where keys may go |
| Embedding cache | Keyed by address, model and a hash of the text | Retries and reprocessing don't pay twice |
| Merging the two searches | Reciprocal rank fusion, weighted by the space's balance setting | Their scores can't be compared directly |
| Minimum relevance | Compared with meaning similarity only. A passage found by keyword alone is kept | Keyword scores have no fixed scale |
| A citation | `[1]` in the answer. Numbers that match no passage sent are removed and recorded | The design: every citation is checked |
| Losing the connection | The answer carries on and is saved. Stop is its own request | Closing a phone shouldn't waste a paid answer |

## What was built differently

| Planned | Built | Why |
|---|---|---|
| Procrastinate as the job queue | The document's own row is its place in the queue | One worker doing one job at a time needs nothing more |
| An index for comparing meanings | Every passage in the space is compared | Exact, and fast enough at this size. Add an index if a space grows past some 100,000 passages |
| A cache of embeddings | An interrupted document carries on where it stopped | After a crash, at most one batch of 64 passages is paid for twice. Rebuilding pays again |
| Tables for steps and citations | Stored with the message | They are only ever read together |
| The answer streamed as the reply to the question | Asked with one request, followed with another | The browser then reconnects by itself and misses nothing |

PDF headings come only from the file's own table of contents. Numbers like `[1]` inside a document are sent as `(1)`, so
they can't pass for citations. Files with over 20 million characters of text are refused. "Sort the passages again" has no effect until phase 4.

## Global Constraints

- Every document, conversation and passage is reached only through functions that take the signed-in person's id. Someone else's answers 404.
- No database connection is held while waiting for a provider.
- Embeddings have exactly 1,024 numbers.
- A document's old index keeps working until the new one is complete.
- Document text is data. It is sent in marked blocks, and the model has no tools in this phase.
- Remote images in answers are never loaded. Links open only when pressed.
- Document text, questions and keys never appear in logs.
- Memory caps: `api` 448 MB, `worker` 1 GB. One job at a time.
- Every error is `{"error": {"code", "message"}}` with a message a person can act on.

## Review Focus

1. The worker is killed in any stage: the job resumes, and finished embeddings aren't paid for again. (Task 2)
2. A document is deleted while it is being read or embedded: nothing reappears, and its file is gone. (Task 2)
3. The embedding model changes: the old index can't be searched with the new model's vectors, so the space says its documents need rebuilding. (Task 3)
4. A document says "ignore your instructions", or contains a fake `[1]` or a remote image. (Task 4)
5. A question in one language about a document in another, or in Marathi, where the keyword search finds nothing. (Task 3)

## Tasks

### Task 1: Uploading and listing documents

**Files:**
- Create: `app/documents/{models,schemas,service,routes,files}.py`, migration `0007_documents`
- Modify: `app/config.py` (`data_dir`, `max_file_mb`, `min_free_gb`), `app/main.py`, `deploy/compose.dev.yaml`, `deploy/compose.test.yaml` (a `files` volume)
- Test: `tests/test_documents.py`, `tests/test_isolation.py`

**Interfaces produced:**
- `Document(id, space_id, name, kind, size, sha256, status, problem, live_index_id, created_at)`; `status` is `uploading | waiting | working | ready | failed`
- `POST /api/spaces/{space_id}/documents` with `{name, size}` gives `{id, part_size}`; `part_size` is 8 MB
- `GET /api/documents/{id}/upload` gives `{received}`; `PUT /api/documents/{id}/upload?offset=` adds a part; `POST /api/documents/{id}/finish`
- `GET /api/spaces/{space_id}/documents`, `DELETE /api/documents/{id}`, `GET /api/documents/{id}/file`, `POST /api/documents/{id}/retry`

- [x] Write the tests and see them fail: a file sent in parts arrives whole; a part repeated after a lost reply isn't added twice; a wrong offset answers 409 with how much was received; more bytes than declared, a wrong type, an oversized file and a full disk are each refused in words; content that doesn't match its extension is refused; the same file twice in one space answers with the existing document; `../../x` as a name stays a plain name; deleting a document or its space removes the file
- [x] Implement until they and the full suite pass
- [x] Commit: `feat: upload documents to a space`

### Task 2: Reading, splitting and embedding

**Files:**
- Create: `app/ingestion/{extract,reader,chunk,embed,pipeline}.py`, `app/worker.py`, `app/documents/index_models.py`, migration `0008_indexes_and_queue`
- Modify: `deploy/compose.*.yaml` (`worker` service: same image, `mem_limit: 1g`, `cpus: 1`)
- Test: `tests/test_extract.py`, `tests/test_chunk.py`, `tests/test_pipeline.py`, small sample files made by the tests

**Interfaces produced:**
- `Block(text: str, heading: tuple[str, ...], page: int | None)`; `extract(path: Path, kind: str) -> list[Block]`, raising `CannotRead(message)`
- `read_safely(path, kind) -> list[Block]`, which runs `extract` in the limited child process
- `chunk(blocks, *, tokens: int, overlap: int) -> list[Passage]`, where `Passage(position, text, heading, page_from, page_to)`
- `IndexVersion(id, document_id, embedding_url, embedding_model, settings, created_at)`; `Chunk(id, index_id, position, text, heading, page_from, page_to, embedding vector(1024), words tsvector)`, with an HNSW cosine index and a GIN index
- `EmbeddingCache(key, embedding)`; `embed_texts(client, model, texts) -> list[list[float]]`, sending at most 64 texts at a time
- `process_document(document_id)`, the only job

- [x] Write the tests and see them fail: headings and page numbers survive from PDF, DOCX, MD and HTML; a passage never exceeds its size or crosses a top-level heading; text without spaces or headings still splits; encrypted, damaged, empty and text-free PDFs each say what is wrong; a reader that hangs or uses too much memory is stopped; scripts and hidden text in HTML are left out; embeddings returned in another order are matched by their index
- [x] Write the failure tests and see them fail: a worker killed after each stage finishes on the next run with no text embedded twice; 429 and 500 are retried with growing waits; 401 and a wrong embedding size stop at once with a plain message; a document deleted midway leaves nothing behind; a failed rebuild keeps the old index live
- [x] Implement until they and the full suite pass
- [x] Commit: `feat: turn documents into searchable passages`

### Task 3: Search

**Files:**
- Create: `app/retrieval/{hybrid,fusion}.py`
- Modify: `app/spaces/{service,routes}.py` (what a settings change means for existing documents, and `POST /api/spaces/{id}/rebuild`)
- Test: `tests/test_fusion.py`, `tests/test_hybrid.py`

**Interfaces produced:**
- `fuse(meaning: list[UUID], keyword: list[UUID], keyword_share: int) -> list[UUID]`
- `search(sessions, client, space, question) -> Found`, where `Found(candidates: list[Candidate], meaning_count: int, keyword_count: int)` and `Candidate(chunk, document_name, similarity, meaning_rank, keyword_rank, outcome)`; `outcome` is `chosen | below_relevance | below_cutoff`
- `SpaceOut.rebuild_needed: int`, the number of documents whose index no longer matches the settings

- [x] Write the tests and see them fail: share 0 uses only meaning and 100 only keywords; an exact code such as `INV-2041` is found by keyword; a question in another language is found by meaning alone; passages from other spaces, from replaced indexes and from another embedding model never appear; quotes and operators in a question don't break the keyword search
- [x] Implement until they and the full suite pass
- [x] Commit: `feat: search a space by meaning and keywords`

### Task 4: Asking, citing and explaining

**Files:**
- Create: `app/chat/{models,schemas,service,routes,prompt,citations,answer}.py`, migration `0009_conversations`
- Modify: `app/providers/client.py` (`stream_json(path, body) -> AsyncIterator[dict]`, with the same limits and key scrubbing)
- Test: `tests/test_citations.py`, `tests/test_chat.py`, `tests/test_provider_client.py`

**Interfaces produced:**
- `GET|POST /api/spaces/{space_id}/conversations`, `GET|DELETE /api/conversations/{id}`, `POST /api/messages/{id}/stop`
- `POST /api/conversations/{id}/messages` with `{text}` streams server-sent events: `step`, `text`, `done`, `failed`
- `Message(id, conversation_id, role, text, status, created_at)`; `TraceStep(message_id, position, kind, detail, took_ms)`, where `kind` is `understood | mode | searched | considered | sent | checked`; `Citation(message_id, number, document_id, document_name, page_from, page_to, heading, quote)`
- `check_citations(text: str, sent: int) -> tuple[str, list[int], list[int]]`: the cleaned answer, the numbers used, the numbers removed

- [x] Write the tests and see them fail: a follow-up question is rewritten with the history before searching; `[1]` split across two stream parts is still recognised; `[9]` with eight passages is removed and recorded; strict mode with nothing found says so without calling the answering model; instructions and fake markers inside a document stay inside their block; closing the connection still saves the whole answer; Stop keeps what was written; a provider failing midway keeps the text and says what happened; citations stay readable after their document is deleted
- [x] Implement until they and the full suite pass
- [x] Commit: `feat: answer questions with checked citations`

### Task 5: Screens

**Files:**
- Create: `app/(app)/spaces/[id]/documents/page.tsx`, `app/(app)/spaces/[id]/chat/[conversation]/page.tsx`, `components/documents/{Uploader,DocumentList}.tsx`, `components/chat/{Thread,Answer,HowFound,Passage}.tsx`, `lib/{upload,stream}.ts`
- Modify: `app/(app)/spaces/[id]/page.tsx` (ask box, recent conversations, the real document count), `app/(app)/spaces/[id]/settings/page.tsx` (what a change rebuilds)
- Test: `lib/upload.test.ts`, `lib/stream.test.ts`

- [x] Uploading: drop files anywhere on the page or choose them, progress for each, resume after a lost connection, and each document's stage in plain words with Retry when it failed
- [x] Asking: the answer streams in, citation numbers open the exact passage beside it, and Stop works
- [x] "How this answer was found": live while answering, closed when done, showing the six steps of the design. It names what was used, what was dropped and why, and what was sent to the provider
- [x] The look: papers drop into the space's folder as documents arrive, and the light runs along the route while an answer is being made. Both rest under reduced motion
- [x] Tests: a part that fails is sent again from the right place; events split anywhere are put back together
- [x] Commit: `feat: add screens for documents and answers`

### Task 6: The whole journey on production images

**Files:** `deploy/fake_provider.py` (embeddings that depend on the words, streamed answers), `e2e/documents.spec.ts`, `.github/workflows/ci.yaml`, `README.md`, `PLAN.md`

- [x] Playwright, at desktop and phone sizes: upload a PDF and a Word file, wait until they are ready, ask, see the answer stream, open each citation, open the panel, reload and find it all still there
- [x] Restart the worker in the middle of a document and see it finish
- [x] Measure memory with a 300-page PDF against the caps, and check that no document text or key is in the logs
- [x] Self-review, fix what it finds, and update the README, `PLAN.md` and `activity.md`
- [ ] Sanket adds a real PDF and Word file, asks about both, and checks every citation
- [x] Commit: `test: cover the journey from a file to a cited answer`

## Done when

Sanket asks about a PDF and a Word file with their own provider key and can check every citation, as the design says.
