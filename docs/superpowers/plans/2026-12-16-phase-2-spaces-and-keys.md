# Phase 2: Spaces and Provider Keys Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A person saves a provider key, checks what it can do, and creates spaces with all their settings.

**Architecture:** Two new API modules, `connections` and `spaces`, each reading only through functions that take the signed-in person's id. Provider calls go through one small `httpx` client that limits where it may connect. Settings are one validated object stored as JSON, so a setting added later gets its default in older spaces.

**Spec:** [docs/superpowers/specs/2026-12-15-rag-workspace-design.md](../specs/2026-12-15-rag-workspace-design.md), sections 4, 5 and 6

## Decisions made here

| Topic | Decision | Why |
|---|---|---|
| Provider client | `httpx`, not the `openai` package | Transcription differs between providers, and the app must control which addresses are reached |
| Where a connection may point | Anyone: `https` on a public address. Admin only: `http` or a private address | Otherwise an invited person could reach other services on the home network through the API |
| Changing a connection's address | The key must be typed again | A stolen session could otherwise send the saved key elsewhere |
| Master key | `MASTER_KEY`, 64 hex characters, from `/run/secrets/master_key` or the environment | Outside the database, as the design says |
| Encryption | AES-256-GCM, tied to the connection's id | A stored key copied to another row can't be read |
| Deleting a connection in use | Refused, naming the spaces | A space never silently loses its models |
| Models in a new space | Taken from the person's connections when they have them | A new space works without visiting its settings |

## Global constraints

- A provider key is never returned, logged or put in an error. Only its last 4 characters are shown.
- Another person's connection or space answers 404, the same as one that doesn't exist.
- No database connection is held while waiting for a provider.
- Embeddings must have exactly 1,024 numbers.
- Every error is `{"error": {"code", "message"}}` with a message a person can act on.

## Review focus

1. A provider that hangs, redirects, or sends a huge or non-JSON reply gives a plain message in time.
2. A public name that resolves to a private address is refused for everyone but the admin.
3. A provider that repeats the key in its error text doesn't get it shown or stored.
4. The master key changed: the app says to enter the key again, rather than failing.
5. A connection is deleted while a space starts using it.

## Tasks

### Task 1: Provider connections

**Files:** `app/crypto.py`, `app/providers/client.py`, `app/providers/checks.py`, `app/connections/{models,schemas,service,routes}.py`, migration `0005`, `tests/test_crypto.py`, `tests/test_connections.py`, `tests/test_provider_client.py`

**Produces:**
- `KeyBox(master_key: str)` with `seal(text: str, context: bytes) -> bytes` and `open(sealed: bytes, context: bytes) -> str`, raising `CannotOpen`
- `ProviderClient(base_url, key, *, allow_private, transport=None)` with `get_json(path)`, `post_json(path, body)`, `post_file(path, fields, file)`, raising `ProviderError(message, status)`
- `run_check(name, client, model, ...) -> str`, for `chat`, `tools`, `embedding`, `transcription`, `vision`
- `GET|POST /api/connections`, `PATCH|DELETE /api/connections/{id}`, `POST /api/connections/{id}/checks/{check}`, `GET /api/connections/{id}/models`

- [ ] Write the tests and see them fail
- [ ] Implement until they and the full suite pass
- [ ] Commit

### Task 2: Spaces and settings

**Files:** `app/spaces/{models,schemas,service,routes}.py`, migration `0006`, `tests/test_spaces.py`, `tests/test_isolation.py`

**Produces:** `GET|POST /api/spaces`, `GET|PATCH|DELETE /api/spaces/{id}`, and `SpaceSettings` with the groups `search`, `deep`, `answers`, `documents`, `media`

- [ ] Write the tests and see them fail, including one that tries every address with an id as another person
- [ ] Implement until they and the full suite pass
- [ ] Commit

### Task 3: Screens

**Files:** `app/(app)/connections/page.tsx`, `app/(app)/spaces/page.tsx`, `app/(app)/spaces/new/page.tsx`, `app/(app)/spaces/[id]/page.tsx`, `app/(app)/spaces/[id]/settings/page.tsx`, `components/ui.tsx`, generated `lib/schema.ts`

- [ ] Connections: add, edit, delete, and a check for each ability with its result
- [ ] Spaces: list, create, overview with what is still missing, settings, delete
- [ ] Commit

### Task 4: The whole journey on production images

**Files:** `deploy/compose.test.yaml` (a fake provider), `deploy/fake_provider.py`, `e2e/spaces.spec.ts`

- [ ] Playwright: save a key, run the checks, make a space, change settings, reload and see them kept, at desktop and phone sizes
- [ ] Independent review, fixes, `PLAN.md`, `README.md`, `activity.md`
- [ ] Commit
