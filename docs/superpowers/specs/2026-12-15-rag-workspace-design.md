# Self-hosted RAG workspace: design and build plan

## Context

You want a full-stack RAG app (Next.js + FastAPI) where you create **spaces** of documents, tune how each space searches, add documents, images, audio and video reliably, and see in a collapsible panel how each answer was reached. It must run on your home server, with accounts and API key management. You'll use it for study, work documents and media, and as a portfolio project. The project folder is empty, so everything here is new.

### Decisions you made

| Topic | Decision |
|---|---|
| Server | Home server with an older CPU (no AVX2), 8 GB RAM, no GPU |
| Access | Tailscale only, separate private accounts |
| Models | External, through any OpenAI-compatible endpoint. Chat, embedding and transcription may use it |
| Images and video | Sending pictures to the provider is a per-space choice, off by default |
| API keys | Both provider keys and keys issued by this app |
| Laya | Skipped for now, with a clean place to add it later |
| Build | Custom pipeline, one Postgres for everything |

### Facts checked that shaped the design

- **Laya and Jev are not autoregressive.** They are one-pass decision models. Laya needs PyTorch and training on your own labels ([repo](https://github.com/NandhaKishorM/laya)). Jev is a closed cloud API.
- **Local PageIndex (MIT, alpha) accepts only PDFs that contain text.** It has no OCR and makes its model calls through LiteLLM ([repo](https://github.com/VectifyAI/PageIndex)).
- **LiteLLM's PyPI package was compromised twice in 2026** (March, and [21 October](https://docs.litellm.ai/blog/security-incident-oct-21-2026)). So the app calls providers with the plain `openai` client. LiteLLM is installed only in the worker, because PageIndex requires it, with exact hash-locked versions.
- **The official pgvector image is built without CPU-specific flags**, so it should run on your CPU. Phase 0 proves it.
- **`tailscale serve` only proxies to `127.0.0.1`.** The app listens there and is reachable only through Tailscale HTTPS. This replaces your "bind to the Tailscale IP" rule for this app and is stricter than it.

---

## 1. System overview

```mermaid
flowchart LR
  subgraph tailnet[Your Tailscale network]
    B[Browser or phone]
    S[Your scripts]
  end
  subgraph server[Home server - Docker Compose]
    TS[tailscale serve<br/>HTTPS :8444]
    W[web<br/>Next.js]
    A[api<br/>FastAPI]
    K[worker<br/>one job at a time]
    P[(Postgres + pgvector<br/>accounts, vectors, keywords,<br/>trees, job queue, traces)]
    F[(Files on disk)]
  end
  M[External provider<br/>any OpenAI-compatible API]
  B --> TS
  S -->|app API key| TS
  TS -->|/| W
  TS -->|/api| A
  A <--> P
  A --> F
  K <--> P
  K <--> F
  A -->|question + chosen passages| M
  K -->|text, audio, optional images| M
```

| Service | Job | Memory cap |
|---|---|---|
| `web` | Next.js standalone build, UI only | 256 MB |
| `api` | Auth, spaces, uploads, search, chat streaming | 448 MB |
| `worker` | Ingestion, concurrency 1, 1 CPU core | 1 GB |
| `db` | Postgres + pgvector, small buffers | 512 MB |

The caps total about 2.2 GB, inside your 3–4 GB free. There is no Redis, MinIO or separate vector database, to save RAM and disk writes. Phase 0 measures whether the caps hold.

**What leaves your server:** document text (embedding, PageIndex summaries, ambiguous-document classification), audio (transcription), each question, and the passages chosen for it. Images and video frames leave only if the space allows it. Originals, vectors, chats and accounts stay on the server. Every answer's panel lists what was sent.

---

## 2. Adding documents

```mermaid
flowchart TD
  U[Upload in 8 MB parts, resumable] --> V{Type, size and<br/>free-disk check}
  V -->|bad| X[Clear error shown]
  V -->|ok| H{Same file already<br/>in this space?}
  H -->|yes| D[Point to existing document]
  H -->|no| Q[Save file + queue job]
  Q --> E[Extract]
  E --> E1[PDF, Word, slides, sheets, HTML, text]
  E --> E2[Scan or image: Tesseract OCR]
  E --> E3[Audio or video: ffmpeg, then transcription]
  E1 & E2 & E3 --> R{Strategy router}
  R --> C[Chunk] --> N[Embed, cached] --> I[Write new index version]
  I --> OK[Switch over in one transaction: Ready]
```

**What makes it reliable**
- Each stage saves its result. A retry or reboot resumes from the last finished stage and doesn't pay for embeddings twice (cache key: model + text hash).
- A document's new index goes live only when complete. Reprocessing never leaves it half-searchable.
- Temporary provider errors retry with backoff. Permanent ones stop with a plain message and a Retry button.
- Parsers run in a child process with time and memory limits, so a broken file can't take down the worker.
- Uploads are refused when free disk falls below a set floor (starting value 20 GB).

### Strategy router (replaces Laya for now)

```mermaid
flowchart TD
  D[Extracted document + measured features] --> A{You picked a strategy?}
  A -->|yes| Z[Use it]
  A -->|no| B{File rules decide?}
  B -->|yes| Z
  B -->|unclear| C[Small cloud model returns<br/>strategy, confidence, reason]
  C -->|confident| Z
  C -->|unsure or failed| F[Section chunks: safe default]
  F --> Z
  Z --> L[(Decision, features and your corrections saved)]
```

| Strategy | Chosen for | How it is split |
|---|---|---|
| **Tree (PageIndex)** | Long, structured PDFs (starting rule: 20+ pages with an outline or clear headings) | Contents tree with summaries, **plus** page chunks with embeddings |
| **Section** | Word, Markdown, HTML, shorter PDFs | By heading, about 500 tokens, with the heading path kept |
| **Slide** | PowerPoint | One chunk per slide, with notes |
| **Table** | Excel, CSV | Row groups with the header repeated, plus a sheet summary |
| **Transcript** | Audio, video | Time windows with start and end timestamps |
| **Visual** | Images, video key frames | OCR text, plus a description if the space allows it |

- Tree documents also get vectors because PageIndex navigates *within* a document. Vectors find *which* document to open.
- Scans get a text layer from OCRmyPDF first, so they can use PageIndex too.
- PageIndex runs in a short-lived child process with a temporary folder. Its tree is then copied into Postgres. If it fails, the document falls back to Section.
- `StrategyClassifier` is an interface. Your saved corrections become the labelled examples Laya needs if you add it later.

**Formats:** PDF, DOCX, PPTX, XLSX, CSV, MD, TXT, HTML; JPG, PNG, WebP, HEIC; MP3, M4A, WAV, OGG; MP4, MOV, MKV, WebM. Videos aren't re-encoded because the CPU is too slow, so a format your browser can't play offers a download and the transcript.

---

## 3. Answering a question

```mermaid
flowchart TD
  Q[Question] --> R[Rewrite using chat history]
  R --> M{Space search mode}
  M -->|Quick| H[Hybrid search]
  M -->|Auto| J{Simple lookup?}
  J -->|yes| H
  J -->|no| G
  M -->|Deep| G[Agent loop]
  H --> H1[Meaning search: pgvector]
  H --> H2[Keyword search: Postgres full text]
  H1 & H2 --> RF[Merge rankings] --> RR[Optional rerank]
  G --> T[Tools: search space, list documents,<br/>open contents tree, read pages,<br/>read transcript]
  T --> EN{Enough evidence<br/>or limit reached?}
  EN -->|no| G
  RR --> CTX[Select passages within token budget]
  EN -->|yes| CTX
  CTX --> ANS[Stream answer with citations]
  ANS --> CK[Check every citation points<br/>to a passage that was sent]
  CK --> TR[(Save answer + trace)]
```

- The agent loop is our own small loop over the provider's tool-calling API, with no framework. Starting limits: 6 steps, 60 seconds and a token cap, all editable per space.
- Tools are read-only and locked to the current space. Document text is treated as data, so instructions hidden in a file can't reach other spaces or the internet.
- If the evidence is weak, the app says it couldn't find the answer in the space. A "strict" setting forbids answering from general knowledge.

### The "How this answer was found" panel

```text
▾ How this answer was found          7.2 s · 3 documents used
  1 Understood as   "notice period in the 2025 lease"
  2 Search mode     Deep (chosen automatically: needs several documents)
  3 Searched        meaning: 30 found · keyword: 12 found · merged: 34
  4 Opened          Lease-2025.pdf › 4 Termination › 4.2 Notice (p. 11–12)
  5 Considered
      ● Lease-2025.pdf      p. 11    used, cited [1]
      ● Amendment.docx      § 2      used, cited [2]
      ○ Call-recording.m4a  12:40    read, not cited
      ○ Lease-2022.pdf      p. 9     dropped: ranked below cutoff
  6 Sent to provider  8 passages, 4,120 tokens · model · cost if reported
```

It streams live and collapses when the answer is done. Each row opens the exact passage, page or timestamp. The panel is built from **recorded events**, not from a model describing itself afterwards, so it shows what really happened. If the provider returns a reasoning summary, it appears separately and is labelled as the model's own.

---

## 4. Space settings

| Group | Settings (default) |
|---|---|
| Search | Mode: Auto / Quick / Deep (Auto); meaning–keyword balance (even); passages sent (8); rerank (off); minimum relevance |
| Deep search | Max steps (6), time limit (60 s), token limit |
| Answers | Strict to documents (on); style: short, balanced, detailed; language; custom instructions; chat history length |
| Models | Connection and model for chat, helper tasks, embedding, transcription, vision |
| Documents | Strategy: Auto or fixed; chunk size and overlap; OCR language; keyword language |
| Media and privacy | Send images to provider (off); max video frames (60); keep originals (on) |

Changing the embedding model or chunking shows the effect ("re-embeds 42 documents") and rebuilds in the background while the old index keeps working. Search and answer settings apply at once.

---

## 5. Accounts, keys and security

- **Accounts:** sign up with username, email and password, then sign in with either username or email. Argon2id password hashes, server-side sessions in an HttpOnly, Secure cookie, an origin check on changes, and login rate limiting.
- **First account is the admin.** Sign-ups then close, and the admin creates invite links.
- **Forgotten password:** the admin creates a reset link, with a server command as fallback. There is no mail server, so emails are stored but not verified.
- **Provider connections:** name, base URL, key and models. Presets for OpenRouter, OpenAI, Anthropic, Gemini and Custom (including a LiteLLM proxy). Keys are encrypted with AES-256-GCM using a master key file outside the database. The browser only ever sees the last 4 characters. A Test button checks chat, tool calling, embedding size, transcription and vision separately.
- **App API keys:** shown once and stored hashed, with a choice of spaces, permissions (ask, add documents), expiry, last-used time and revoke.
- **Isolation:** every data access goes through an owner-scoped layer. Tests try to read user B's data as user A on every endpoint.
- **Rendering:** model output is sanitised, and remote images in answers are blocked so a malicious document can't leak data.

---

## 6. Data model

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : has
  USERS ||--o{ CONNECTIONS : owns
  USERS ||--o{ API_KEYS : owns
  USERS ||--o{ SPACES : owns
  SPACES ||--o{ DOCUMENTS : holds
  SPACES ||--o{ CONVERSATIONS : has
  DOCUMENTS ||--o{ INGESTION_RUNS : processed_by
  DOCUMENTS ||--o{ INDEX_VERSIONS : has
  INDEX_VERSIONS ||--o{ CHUNKS : contains
  INDEX_VERSIONS ||--o{ TREE_NODES : contains
  CONVERSATIONS ||--o{ MESSAGES : contains
  MESSAGES ||--o{ TRACE_STEPS : explained_by
  MESSAGES ||--o{ CITATIONS : cites
  CHUNKS ||--o{ CITATIONS : cited_in
```

- `chunks`: text, `vector(1024)`, full-text column, and a locator (page, slide, sheet rows or time range). One fixed size keeps one index, so a chosen embedding model must be able to output 1,024 dimensions. The Test button checks this.
- Full-precision `vector` rather than `halfvec`, because this CPU generation lacks the instructions that make `halfvec` fast.
- Citations keep a copy of the quoted passage, so old answers stay readable after a document is reprocessed.

---

## 7. Project layout and tools

```text
rag/
  apps/web/            Next.js (App Router, TypeScript)
  apps/api/app/
    auth/  spaces/  connections/  documents/  chat/  api_keys/
    ingestion/         stages, extractors, router.py, strategies/
    retrieval/         hybrid.py, agent.py, tools.py, trace.py
    providers/         openai_compatible.py, transcription.py
    worker.py          same image as the API, different command
  apps/api/migrations/
  evals/               question set and scoring
  deploy/compose.yaml  copied to ~/stacks/rag on the server
  docs/
```

- **Backend:** FastAPI, SQLAlchemy + Alembic, Procrastinate (job queue inside Postgres), `openai` client, `uv` with a locked file and a 7-day minimum package age.
- **Extraction:** pypdfium2, OCRmyPDF/Tesseract, python-docx, python-pptx, openpyxl, pillow-heif, ffmpeg.
- **Frontend:** Next.js, Tailwind, API types generated from FastAPI's schema. Streaming uses server-sent events.
- **Builds run in GitHub Actions**, and the server only pulls finished images. Building Next.js on 8 GB of RAM beside other services would be risky.
- The repo holds no IP addresses, hostnames or secrets, so it can be made public for your portfolio.

---

## 8. Build order

Each phase ends with something working on the server.

| Phase | Delivers | Done when |
|---|---|---|
| **0. Server check** | Throwaway test of pgvector, memory, Tailscale path routing, OCR speed, and PageIndex with your provider | Numbers recorded; any failed assumption changed here first |
| **1. Foundation** | Repo, builds, database, accounts, sign-in, deployment | You sign in from your phone over Tailscale |
| **2. Spaces and keys** | Connections with Test, spaces, all settings | A saved key passes its checks and is never shown again |
| **3. First usable version** | Text documents in, hybrid search, cited chat, explanation panel | You ask about a PDF and Word file and can check every citation |
| **4. Smart search** | Strategy router, PageIndex trees, Deep mode | A 300-page PDF answers with the right section shown |
| **5. Media** | Scans, images, audio, video, timestamps | A question about a recording jumps to the right moment |
| **6. Finish** | App API keys, evaluation report, accessibility, README with diagrams | A script queries a space, and results are published in the repo |

**Not in this version:** sharing spaces between users, calculations over spreadsheets, web search, Google Drive sync, a mobile app, Laya, backups.

---

## 9. Testing

- **Automated:** unit tests for chunkers, router and rank merging. Integration tests against real Postgres with a fake provider. Playwright for sign-up → space → upload → cited answer.
- **Failure tests:** kill the worker at every stage and confirm it resumes; cut an upload midway; return 429 and 500 from the provider; upload corrupt, encrypted and oversized files.
- **Security tests:** cross-user access on every endpoint, revoked and expired keys, a document containing hidden instructions, and a check that no key appears in logs.
- **Answer quality:** about 50 questions over a public sample set. Report whether the right passage was found, whether citations support the answer, time and cost, comparing Quick, Deep and tree search.
- **On the server:** memory under load with other services running, and recovery after `docker compose restart`.

## 10. Risks

| Risk | Handling |
|---|---|
| **Disk failure** | A failure loses accounts, chats and documents. Keep your own copies of originals, and store the master key file elsewhere |
| PageIndex is alpha and changes often | Exact version pinned, isolated, with Section as fallback |
| Providers differ despite "OpenAI-compatible" | Per-capability Test button and small adapters (OpenRouter transcription takes base64 JSON, for example) |
| Slow OCR on 2 cores | Progress shown per page, and other documents stay searchable |
| Memory pressure from other services | Hard caps, one job at a time, measured in Phase 0 |

## 11. What happens after approval

1. Save this design as `docs/superpowers/specs/2026-12-15-rag-workspace-design.md` in a new git repo in this folder.
2. Write the detailed, test-first task plan for Phases 0 and 1. Later phases get theirs when they start, using what was learned.
3. Ask you before each outside step: connecting to the server over SSH, creating the GitHub repo, installing Docker in WSL on this PC (it isn't installed), and changing `tailscale serve` or the stacks repo.

**Needed from you by Phase 2:** an account with your chosen provider. You'll enter its key in the app yourself, never in this chat.
