# RAG workspace

A private, self-hosted app for asking questions about your own documents. You group documents into spaces, choose how
each space searches, and can open any answer to see how it was found.

**Status:** in development. Accounts, AI providers, spaces, text documents and cited answers work today. Deep search and media come next; see
[the plan](PLAN.md).

## What works now

- A landing page that plays as one 3D story while you scroll, from your files to a checked answer.
- Accounts with a username and email. The first account is the admin, and everyone after it needs an invite link.
- Sign in with either name, with a limit on repeated wrong passwords.
- One-time password reset links, made by the admin. There is no mail server to run.
- AI providers: save a key for OpenRouter, OpenAI, Anthropic, Gemini or any OpenAI-compatible address, and check what
  each model can do. Keys are stored encrypted, and only the last 4 characters are ever shown again.
- Spaces, each with its own models and settings for search, answers, documents and privacy.
- PDF, Word, Markdown, text and HTML files, split by heading and searched by meaning and keywords together.
- Answers that cite the exact passages they came from. Citations that point to nothing are removed.
- "How this answer was found": the recorded steps of each answer, down to what was sent and where.
- Every change must come from the app's own address, and sessions live on the server, so they can be ended at any time.

## How it fits together

```mermaid
flowchart LR
  B[Browser or phone] -->|HTTPS, private network only| T[Tailscale]
  T -->|/| W[web: Next.js]
  T -->|/api| A[api: FastAPI]
  A --> P[(Postgres with pgvector)]
```

A worker prepares documents one at a time, and an external AI provider writes the answers. One Postgres holds accounts,
vectors, keyword search and the job queue, because the whole app has to fit beside other services on a small home server.

| Folder | Contents |
|---|---|
| `apps/api` | FastAPI app, database migrations and tests |
| `apps/web` | Next.js interface, unit tests and browser tests |
| `deploy` | Docker Compose files and the server compatibility check |
| `docs` | Design, task plans and measured results |

## Run it on your computer

You need Docker, Node 22 or newer, and nothing else listening on ports 3010 and 8010.

Before saving a real provider key, put your own master key in `deploy/.env`, as a line like `MASTER_KEY=...` with 64 hex
characters from `openssl rand -hex 32`. Keep a copy: if it is lost, the saved provider keys must be entered again.

```sh
docker compose -f deploy/compose.dev.yaml up --build -d
docker compose -f deploy/compose.dev.yaml run --rm api alembic upgrade head
cd apps/web
npx pnpm@12.28.0 install
npx pnpm@12.28.0 dev
```

Open http://localhost:3010 in Chrome or Firefox and create the first account. Use `localhost`, not `127.0.0.1`, because
the app only accepts changes from its own address. Safari refuses the app's secure sign-in cookie without HTTPS.

If the admin forgets their password, make a reset link on the machine that runs the API:

```sh
docker compose -f deploy/compose.dev.yaml exec api python -m app.cli reset-link <username or email>
```

The password in `compose.dev.yaml` is a throwaway one for a
database that no other computer can reach.

On Windows, `dev.sh` runs the same Docker commands inside a WSL distribution named `rag-dev`.
For daily use there, see [Run the app on your PC](docs/run-on-this-pc.md).

## Test it

```sh
# API
docker compose -f deploy/compose.dev.yaml run --rm api pytest -q

# Web: types and unit tests
cd apps/web
npx pnpm@12.28.0 check
npx pnpm@12.28.0 test

# Browser journey, against the production images and their real memory limits
docker compose -f ../../deploy/compose.test.yaml build
docker compose -f ../../deploy/compose.test.yaml up -d --wait
E2E_CHANNEL=chrome npx pnpm@12.28.0 e2e
docker compose -f ../../deploy/compose.test.yaml down
```

The browser journey starts from an empty database, so run `down` before repeating it.

GitHub Actions runs all of this on `main` only, then publishes both images, tagged with the commit. Pull requests and other
branches run nothing, so test before merging.

## Read more

- [Design, with diagrams](docs/superpowers/specs/2026-12-15-rag-workspace-design.md)
- [What the server check measured](docs/phase-0-results.md)
- [Plan and status](PLAN.md)
