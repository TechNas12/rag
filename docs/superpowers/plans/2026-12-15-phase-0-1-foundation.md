# Phase 0 and 1: Server Check and Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prove the design runs on the home server, then ship accounts and sign-in, reachable from a phone over Tailscale.

**Architecture:** Next.js serves the interface and FastAPI serves everything under `/api`. `tailscale serve` joins both under one HTTPS address, so the browser sees one origin. Postgres holds users, sessions, invites and login attempts. Images are built in GitHub Actions and pulled by the server.

**Tech Stack:** Python 3.13, FastAPI, SQLAlchemy 2 (async, psycopg 3), Alembic, argon2-cffi, uv; Next.js 16, TypeScript, Tailwind 4, pnpm, Vitest, Playwright; Postgres 18 + pgvector 1.0.0; Docker Compose.

**Spec:** [docs/superpowers/specs/2026-12-15-rag-workspace-design.md](../specs/2026-12-15-rag-workspace-design.md)

## Global Constraints

- Memory caps: `web` 256 MB, `api` 448 MB, `db` 512 MB. (`worker`, 1 GB, arrives in Phase 3.)
- Published ports bind to `127.0.0.1` only: web `3010`, api `8010`. `db` publishes no port.
- Public address is Tailscale HTTPS on port `8444`: `/` → web, `/api` → api.
- Database image: `pgvector/pgvector:1.0.0-pg18-trixie`. From Postgres 18 the volume mounts at `/var/lib/postgresql`.
- No IP address, hostname, email address or secret in the repo. Real values live in `deploy/.env` and `deploy/secrets/`, both git-ignored.
- Dependencies come from lock files, and no package version younger than 7 days is accepted (uv `exclude-newer`, pnpm `minimumReleaseAge`). `litellm` is never installed in the app in this phase. It is used only in Task 1's throwaway PageIndex container.
- Passwords: Argon2id. Session, invite and reset tokens are stored only as SHA-256 hashes.
- Every error response is `{"error": {"code": str, "message": str}}`, with a message a person can act on.
- Ask Sanket before: the first SSH connection, each change on the server, creating the GitHub repo, installing Docker in WSL.
- Interface copy is sentence case and plain.

## Review Focus

1. **Phone keyboards capitalise and add spaces.** `" Sanket "` must sign in the same account as `sanket`. (Task 4)
2. **Two first sign-ups at the same moment.** Exactly one becomes admin, and the other is refused. (Task 3)
3. **The server reboots and the API starts before Postgres.** The API stays up, reports 503, and recovers without a manual restart. (Task 2)
4. **A session expires while a page is open.** The person lands on sign-in and returns to the same page afterwards, never to an outside address. (Task 6)
5. **An invite link is opened twice or after it expires.** The second use gets a clear message, and a failed sign-up doesn't use up the invite. (Task 5)

## File structure

```text
apps/api/
  pyproject.toml  uv.lock  Dockerfile  alembic.ini
  migrations/versions/
  app/main.py            app factory, error format, routers
  app/config.py          Settings from environment and secret files
  app/db.py              engine, session dependency, Base
  app/origin.py          origin check for state-changing requests
  app/auth/models.py     User, Session, Invite, PasswordReset, LoginAttempt
  app/auth/secrets.py    password hashing, token creation
  app/auth/service.py    sign-up, sign-in, invites, resets
  app/auth/ratelimit.py  failed sign-in limits
  app/auth/deps.py       current_user, require_admin
  app/auth/routes.py     /api/auth/*
  app/auth/admin.py      /api/admin/*
  app/cli.py             server-side reset link
  tests/
apps/web/
  app/(auth)/login|signup|reset/page.tsx   app/(app)/page.tsx
  app/(app)/account/page.tsx               app/(app)/admin/page.tsx
  lib/api.ts  lib/returnTo.ts  e2e/auth.spec.ts
deploy/
  compose.yaml  compose.dev.yaml  .env.example  check/
.github/workflows/ci.yaml
docs/phase-0-results.md
```

---

### Task 1: Server check (Phase 0)

**Files:**
- Create: `.gitattributes` (`* text=auto eol=lf`, so scripts written on Windows run on Linux), `deploy/check/check.sh`, `deploy/check/compose.yaml`, `deploy/check/bench.sql`, `docs/phase-0-results.md`

**Interfaces:**
- Produces: a go or no-go result for each design assumption. Later tasks use the port, path-routing and memory results.

- [ ] **Step 1: Write `check.sh`.** It runs under the compose project name `ragcheck`, applies the memory caps above, and prints one `PASS`/`FAIL`/`INFO` line per check:

| Check | Method | Pass |
|---|---|---|
| CPU flags | `/proc/cpuinfo` | INFO: avx, avx2, f16c |
| Free memory with other services running | `free -m`, available column | ≥ 2,500 MB |
| Free disk | `df` on `/` | ≥ 100 GB |
| pgvector runs | 20,000 random `vector(1024)` rows, HNSW cosine index, capped at 512 MB | No crash, not OOM-killed |
| Vector search speed | 50 warm queries filtered to one of 10 spaces, top 30 | p95 < 300 ms |
| Filtered results complete | Same queries | Always 30 rows |
| Node and Python images start | `node:24-trixie-slim -v`, `python:3.13-slim-trixie -V` | Exit 0 |
| Argon2id cost | 19,456 KiB, t=2, p=1 | < 1 s |
| OCR speed | OCRmyPDF on a generated 3-page, 300 dpi scan, 1 job | INFO: seconds per page |
| Ports free | `ss -ltn` for 3010, 8010, 8444 | Unused |

- [ ] **Step 2: Check the script locally.** Run `bash -n deploy/check/check.sh` and `shellcheck` if available. Expected: no output.
- [ ] **Step 3: Ask Sanket** to approve connecting over SSH, creating `~/projects/rag-check`, and pulling about 2 GB of images.
- [ ] **Step 4: Run it on the server.** Expected: no `FAIL`. While it runs, confirm the server's other services still respond.
- [ ] **Step 5: Ask, then test path routing** with two `python -m http.server` processes on 3010 and 8010:

```bash
tailscale serve --bg --https=8444 http://127.0.0.1:3010
tailscale serve --bg --https=8444 --set-path=/api http://127.0.0.1:8010/api
```

Expected: `/x` reaches 3010 as `/x`, and `/api/x` reaches 8010 as `/api/x`. Every existing `tailscale serve` entry is unchanged and still works. Then remove only the 8444 entries.
- [ ] **Step 6: PageIndex with the chosen provider.** Sanket puts the key in a file on the server himself. Index one 30-page text PDF in a 1 GB container, with a `pageindex` release at least 7 days old and a locked `litellm` that isn't 1.82.7, 1.82.8 or 1.107.0. Record peak memory, time, cost and whether the tree matches the contents page. If there's no key yet, mark it "pending, required before Phase 4" and continue.
- [ ] **Step 7: Clean up and record.** Run `docker compose -p ragcheck down -v`, which removes only this check's volume. Write the numbers to `docs/phase-0-results.md` without host details. If anything failed, stop and revise the design before Task 2.
- [ ] **Step 8: Commit** `chore: record server compatibility check`.

---

### Task 2: API skeleton with database and tests

**Files:**
- Create: `apps/api/pyproject.toml`, `apps/api/Dockerfile`, `apps/api/app/{main,config,db}.py`, `apps/api/alembic.ini`, `apps/api/migrations/env.py`, `deploy/compose.dev.yaml`, `.gitignore`, `.dockerignore`
- Test: `apps/api/tests/conftest.py`, `apps/api/tests/test_health.py`

**Interfaces:**
- Produces:
  - `create_app(settings: Settings | None = None) -> FastAPI`
  - `Settings`: `database_url: str`, `public_origin: str`, `session_days: int = 30`
  - `get_db() -> AsyncIterator[AsyncSession]` and `Base`
  - `AppError(code: str, message: str, status: int, headers: dict | None = None)`
  - pytest fixtures `client` (httpx, base URL `https://testserver`, `Origin` preset to `public_origin`) and `db`. Each test starts with empty tables.

- [ ] **Step 1: Ask Sanket** to approve installing Docker Engine in the existing Ubuntu WSL distro. All backend tests run in containers, so Windows needs nothing else.
- [ ] **Step 2: Create the project and dev compose file.** `compose.dev.yaml` has `db` with a health check and `api`. Set uv's `exclude-newer` to 7 days and confirm `uv lock` honours it. If this uv version rejects a relative value, use a fixed date.
- [ ] **Step 3: Write the failing tests**

```python
async def test_health_ok(client):
    r = await client.get("/api/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "database": "ok"}

async def test_health_recovers_when_database_returns(app_with_unreachable_db):
    client, restore_db = app_with_unreachable_db
    r = await client.get("/api/health")
    assert r.status_code == 503
    assert r.json() == {"status": "degraded", "database": "unreachable"}
    restore_db()
    assert (await client.get("/api/health")).status_code == 200

async def test_unknown_route_uses_error_format(client):
    r = await client.get("/api/nope")
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "not_found"
```

- [ ] **Step 4: Run them.** `docker compose -f deploy/compose.dev.yaml run --rm api pytest -q`. Expected: FAIL, `create_app` missing.
- [ ] **Step 5: Implement.** Engine with `pool_pre_ping=True` and a 3-second connect timeout. No database access at startup. The first migration creates the `vector` extension.
- [ ] **Step 6: Run the tests.** Expected: 3 passed.
- [ ] **Step 7: Commit** `feat(api): add service skeleton with database health`.

---

### Task 3: First account, sessions and origin check

**Files:**
- Create: `apps/api/app/auth/{models,secrets,service,deps,routes}.py`, `apps/api/app/origin.py`, a migration
- Test: `apps/api/tests/test_signup.py`, `apps/api/tests/test_session.py`, `apps/api/tests/test_origin.py`

**Interfaces:**
- Consumes: `get_db`, `AppError`, fixtures from Task 2.
- Produces:
  - `hash_password(password: str) -> str`, `verify_password(password: str, hashed: str) -> bool` (both async, run in a thread, at most 1 at a time to bound memory)
  - `new_token() -> tuple[str, bytes]`: the raw URL-safe token from 32 random bytes, and its SHA-256
  - `normalise_username(value: str) -> str`, `normalise_email(value: str) -> str`
  - `create_session(db, user: User) -> str`
  - `current_user` and `require_admin` dependencies, returning `User`
  - Routes: `GET /api/auth/signup-status` → `{"open": bool}`; `POST /api/auth/signup`; `GET /api/auth/me`; `POST /api/auth/logout`
  - User JSON: `{"id", "username", "email", "is_admin"}`

**Rules:** trim and lowercase both names. Username matches `^[a-z0-9_-]{3,32}$`, so it can never look like an email. Password is 8–128 characters, with no rules about which ones. Cookie is `__Host-rag_session` with HttpOnly, Secure, SameSite=Lax and Path=/. Sessions last 30 days and extend at most once a day.

- [ ] **Step 1: Write the failing tests.** Helpers in `conftest.py`: `count_users()` returns the number of rows in `users`; `raw_post(client, path, json, headers)` sends a POST without the preset `Origin`.

```python
VALID = {"username": "Sanket", "email": "Me@Example.com", "password": "correct horse 1"}

async def test_first_account_is_admin_and_signed_in(client):
    r = await client.post("/api/auth/signup", json=VALID)
    assert r.status_code == 201
    assert r.json()["username"] == "sanket"
    assert r.json()["email"] == "me@example.com"
    assert r.json()["is_admin"] is True
    cookie = r.headers["set-cookie"].lower()
    assert cookie.startswith("__host-rag_session=")
    assert all(flag in cookie for flag in ("httponly", "secure", "samesite=lax", "path=/"))
    assert (await client.get("/api/auth/me")).status_code == 200

async def test_signup_closes_after_first_account(client):
    await client.post("/api/auth/signup", json=VALID)
    assert (await client.get("/api/auth/signup-status")).json() == {"open": False}
    r = await client.post("/api/auth/signup", json={**VALID, "username": "other", "email": "o@example.com"})
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "invite_required"

async def test_simultaneous_first_signups_create_one_admin(client, count_users):
    a = client.post("/api/auth/signup", json=VALID)
    b = client.post("/api/auth/signup", json={**VALID, "username": "other", "email": "o@example.com"})
    codes = sorted(r.status_code for r in await asyncio.gather(a, b))
    assert codes == [201, 403]
    assert await count_users() == 1

async def test_session_token_is_stored_only_as_hash(client, db):
    r = await client.post("/api/auth/signup", json=VALID)
    raw = r.cookies["__Host-rag_session"]
    stored = (await db.execute(text("select token_hash from sessions"))).scalar_one()
    assert bytes(stored) == hashlib.sha256(raw.encode()).digest()

async def test_logout_ends_the_session_on_the_server(client):
    r = await client.post("/api/auth/signup", json=VALID)
    raw = r.cookies["__Host-rag_session"]
    assert (await client.post("/api/auth/logout")).status_code == 204
    client.cookies.set("__Host-rag_session", raw)
    assert (await client.get("/api/auth/me")).status_code == 401

@pytest.mark.parametrize("origin", [None, "https://evil.example", "https://testserver:444"])
async def test_changes_need_our_origin(client, origin):
    headers = {"Origin": origin} if origin else {}
    r = await raw_post(client, "/api/auth/signup", json=VALID, headers=headers)
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "bad_origin"
```

Also add parametrised tests: an expired session returns 401; the passwords `"short"` and 129 characters, and the usernames `"ab"`, `"a@b.com"` and `"has space"`, each return 422 with `invalid_input`.

- [ ] **Step 2: Run them.** Expected: FAIL with 404.
- [ ] **Step 3: Implement.** Take a Postgres advisory transaction lock before counting users, so simultaneous first sign-ups run one after the other. The origin check compares scheme, host and port exactly. The port matters because other apps on the same hostname share cookies.
- [ ] **Step 4: Run the tests.** Expected: all pass.
- [ ] **Step 5: Commit** `feat(api): add first account, sessions and origin check`.

---

### Task 4: Sign-in and rate limiting

**Files:**
- Create: `apps/api/app/auth/ratelimit.py`, a migration for `login_attempts`
- Modify: `apps/api/app/auth/{service,routes}.py`
- Test: `apps/api/tests/test_login.py`

**Interfaces:**
- Consumes: Task 3's service functions.
- Produces: `POST /api/auth/login` with `{"identifier", "password"}`; `check_allowed(db, identifier: str, ip: str) -> None`, which raises `AppError("too_many_attempts", …, 429)`; `record_failure(db, identifier, ip)`.

**Rules:** within 15 minutes, allow 5 failures per identifier and 20 per IP address. A successful sign-in clears that identifier's failures. Rows older than a day are deleted on write.

- [ ] **Step 1: Write the failing tests** (the `account` fixture creates `sanket` / `me@example.com` and signs out; `age_attempts(minutes)` moves all `login_attempts` timestamps back)

```python
@pytest.mark.parametrize("identifier", ["sanket", " Sanket ", "me@example.com", "ME@Example.com "])
async def test_signs_in_with_username_or_email(client, account, identifier):
    r = await client.post("/api/auth/login", json={"identifier": identifier, "password": account.password})
    assert r.status_code == 200
    assert r.json()["username"] == "sanket"

async def test_unknown_user_and_wrong_password_look_identical(client, account):
    a = await client.post("/api/auth/login", json={"identifier": "nobody", "password": "wrong password"})
    b = await client.post("/api/auth/login", json={"identifier": "sanket", "password": "wrong password"})
    assert a.status_code == b.status_code == 401
    assert a.json() == b.json()
    assert a.json()["error"]["code"] == "bad_credentials"

async def test_sixth_attempt_is_blocked_even_with_right_password(client, account):
    for _ in range(5):
        await client.post("/api/auth/login", json={"identifier": "sanket", "password": "wrong password"})
    r = await client.post("/api/auth/login", json={"identifier": "sanket", "password": account.password})
    assert r.status_code == 429
    assert 0 < int(r.headers["retry-after"]) <= 900

async def test_block_lifts_after_fifteen_minutes(client, account, age_attempts):
    for _ in range(5):
        await client.post("/api/auth/login", json={"identifier": "sanket", "password": "wrong password"})
    await age_attempts(minutes=16)
    r = await client.post("/api/auth/login", json={"identifier": "sanket", "password": account.password})
    assert r.status_code == 200
```

Also test that an unknown user still triggers one `verify_password` call (against a fixed dummy hash), so response time doesn't reveal which accounts exist.

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Read the client address from `X-Forwarded-For`. This is safe only because the API port is on loopback behind `tailscale serve`; say so in a comment.
- [ ] **Step 4: Run the tests.** Expected: all pass.
- [ ] **Step 5: Commit** `feat(api): add sign-in with rate limiting`.

---

### Task 5: Invites, password reset and admin

**Files:**
- Create: `apps/api/app/auth/admin.py`, `apps/api/app/cli.py`, a migration
- Modify: `apps/api/app/auth/{service,routes}.py`
- Test: `apps/api/tests/test_invites.py`, `apps/api/tests/test_reset.py`, `apps/api/tests/test_admin.py`

**Interfaces:**
- Produces:
  - `POST /api/admin/invites` → 201 `{"id", "url", "expires_at"}` (the URL is shown once); `GET /api/admin/invites`; `DELETE /api/admin/invites/{id}`
  - `GET /api/admin/users`; `POST /api/admin/users/{id}/reset-link` → 201 `{"url", "expires_at"}`
  - `signup` accepts an optional `invite_token`
  - `POST /api/auth/reset` with `{"token", "password"}` → 204
  - `POST /api/auth/password` with `{"current_password", "new_password"}` → 204
  - `python -m app.cli reset-link <username-or-email>` prints the URL
  - URLs are `{public_origin}/signup#invite=…` and `{public_origin}/reset#token=…`. The token sits after `#`, so it never reaches server logs.

**Rules:** invites last 7 days and reset links 1 hour, each usable once. Creating a new reset link cancels the previous one. A reset ends all of that user's sessions. Changing a password ends all sessions except the current one.

- [ ] **Step 1: Write the failing tests.** Fixtures: `admin` and `member` are signed-in clients, `new_client` and `third_client` are signed-out ones, `invite_token` and `member_reset_token` are fresh tokens taken from the URLs the admin routes return. `OTHER` and `THIRD` are valid sign-up bodies with different names.

```python
async def test_invited_person_joins_as_non_admin(admin, new_client, invite_token):
    r = await new_client.post("/api/auth/signup", json={**OTHER, "invite_token": invite_token})
    assert r.status_code == 201
    assert r.json()["is_admin"] is False

async def test_invite_works_once(new_client, third_client, invite_token):
    await new_client.post("/api/auth/signup", json={**OTHER, "invite_token": invite_token})
    r = await third_client.post("/api/auth/signup", json={**THIRD, "invite_token": invite_token})
    assert r.status_code == 410
    assert r.json()["error"] == {"code": "invite_invalid",
        "message": "This invite link has expired or was already used. Ask for a new one."}

async def test_failed_signup_does_not_use_up_the_invite(new_client, invite_token):
    taken = {**OTHER, "username": "sanket", "invite_token": invite_token}
    assert (await new_client.post("/api/auth/signup", json=taken)).status_code == 409
    r = await new_client.post("/api/auth/signup", json={**OTHER, "invite_token": invite_token})
    assert r.status_code == 201

async def test_reset_replaces_password_and_ends_every_session(member, member_reset_token, new_client):
    body = {"token": member_reset_token, "password": "brand new pass 2"}
    assert (await new_client.post("/api/auth/reset", json=body)).status_code == 204
    assert (await member.get("/api/auth/me")).status_code == 401
    assert (await new_client.post("/api/auth/reset", json=body)).status_code == 410

@pytest.mark.parametrize("method,path", ADMIN_ROUTES)
async def test_members_cannot_use_admin_routes(member, method, path):
    assert (await member.request(method, path)).status_code == 403
```

Also test: an expired invite returns 410; an invite can't be used by two simultaneous sign-ups; the CLI link works end to end; changing a password with the wrong current one returns 403. `ADMIN_ROUTES` must be built from the app's registered `/api/admin` routes, so new ones are covered automatically.

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Use the invite and create the user in one transaction, locking the invite row.
- [ ] **Step 4: Run the full suite.** Expected: all pass.
- [ ] **Step 5: Commit** `feat(api): add invites, password reset and admin routes`.

---

### Task 6: Web interface for accounts

**Files:**
- Create: `apps/web/` as listed under File structure, `apps/web/Dockerfile`
- Test: `apps/web/lib/returnTo.test.ts`, `apps/web/lib/api.test.ts`, `apps/web/e2e/auth.spec.ts`

**Interfaces:**
- Consumes: every route from Tasks 3–5, with types generated by `openapi-typescript` from the API schema.
- Produces:
  - `api<T>(path: string, init?: RequestInit): Promise<T>`, which throws `ApiError {code, message, status}`. A 401 outside the auth pages redirects to `/login?next=<current path>`.
  - `safeReturnTo(value: string | null): string`
  - The signed-in app shell that Phase 2 adds spaces to.

**Screens:** sign up, sign in, reset password, home ("No spaces yet", with a note that spaces come next), account (change password, sign out), admin (people, invites, reset links). Before styling, use the `frontend-design` skill and show Sanket one mockup of sign-in and the app shell for approval.

- [ ] **Step 1: Scaffold** with pnpm, `minimumReleaseAge: 10080`, `output: "standalone"`, and a development-only rewrite from `/api` to the API container.
- [ ] **Step 2: Write the failing unit tests**

```ts
test.each([
  ["/admin", "/admin"], ["/account?x=1", "/account?x=1"],
  [null, "/"], ["", "/"], ["https://evil.example", "/"], ["//evil.example", "/"],
  ["/\\evil.example", "/"], ["javascript:alert(1)", "/"], ["/login", "/"],
])("safeReturnTo(%s) is %s", (input, expected) => {
  expect(safeReturnTo(input)).toBe(expected);
});

test("api turns an error body into ApiError", async () => {
  mockFetch(403, { error: { code: "invite_required", message: "Ask for an invite." } });
  await expect(api("/auth/signup")).rejects.toMatchObject({ code: "invite_required", status: 403 });
});

test("api gives a readable message when the server is unreachable", async () => {
  mockFetchNetworkError();
  await expect(api("/auth/me")).rejects.toMatchObject({ code: "unreachable" });
});
```

- [ ] **Step 3: Run, implement, run again.** `pnpm test`. Expected: FAIL, then all pass.
- [ ] **Step 4: Build the screens** after mockup approval. Forms use real labels, `autocomplete` values (`username`, `current-password`, `new-password`), `autocapitalize="none"` on names, errors beside their field, and a disabled button while sending.
- [ ] **Step 5: Write the Playwright journey**, run at 390 px and 1280 px wide: first sign-up → home; sign out; sign in by email; create an invite; second person joins in a separate browser context and sees no admin link; delete the session row, open `/account`, land on sign-in, and return to `/account` after signing in.
- [ ] **Step 6: Run** `pnpm e2e` against the dev stack. Expected: all pass, with no console errors.
- [ ] **Step 7: Commit** `feat(web): add account screens`.

---

### Task 7: Automated checks and images

**Files:**
- Create: `.github/workflows/ci.yaml`, `README.md`
- Modify: both Dockerfiles

**Interfaces:**
- Produces: images `ghcr.io/<owner>/rag-api` and `ghcr.io/<owner>/rag-web`, tagged with the commit SHA. Deployment uses SHAs, never `latest`.

- [ ] **Step 1: Finish the Dockerfiles.** Multi-stage, non-root user, health checks, and `uvicorn` with one worker.
- [ ] **Step 2: Check them under the caps.** Run the production images locally with 448 MB and 256 MB limits and repeat the Playwright journey. Expected: passes, no OOM kill.
- [ ] **Step 3: Write the workflow.** On every push: ruff, API tests, web type check, unit tests and Playwright. On `main`, when all pass: build and push both images for `linux/amd64`. Pin actions to commit SHAs, with read-only permissions by default and `packages: write` only on the push job.
- [ ] **Step 4: Scan for private values.** `git grep -nE '100\.[0-9]+\.[0-9]+\.[0-9]+|\.ts\.net'` returns nothing outside this plan's own command, and a secret scan is clean.
- [ ] **Step 5: Ask Sanket** to approve creating a private GitHub repo (confirm the name) and pushing. Expected: the workflow is green and both images exist.
- [ ] **Step 6: Commit** `ci: test and publish images`.

---

### Task 8: Deploy and verify

**Files:**
- Create: `deploy/compose.yaml`, `deploy/.env.example`, `docs/deploy.md`

**Interfaces:**
- Consumes: images from Task 7, results from Task 1.
- Produces: the running app, and a documented update and rollback command.

- [ ] **Step 1: Write `compose.yaml`.** Services `db`, `migrate` (runs once, before `api`), `api`, `web`. Every service has a memory cap, `restart: unless-stopped` (except `migrate`), log rotation (10 MB × 3) and a health check. The database password comes from a secret file.
- [ ] **Step 2: Validate it.** `docker compose -f deploy/compose.yaml --env-file deploy/.env.example config -q`. Expected: exit 0. Confirm every published port starts with `127.0.0.1:`.
- [ ] **Step 3: Ask Sanket** to approve adding `~/stacks/rag`, committing it to the stacks repo without secrets, and the two `tailscale serve` entries. Sanket signs the server in to the image registry himself, using a read-only token.
- [ ] **Step 4: Deploy.** Expected: all services healthy within 3 minutes, and `/api/health` returns `ok` through the Tailscale address.
- [ ] **Step 5: Check exposure.** From another device on the home Wi-Fi without Tailscale, ports 3010, 8010 and 8444 don't respond. The server's other services still work.
- [ ] **Step 6: Sanket creates the admin account and signs in from his phone.** This is the Phase 1 "done" test.
- [ ] **Step 7: Check recovery.** Stop `db` for 30 seconds and start it again. Expected: the API reports 503, then recovers by itself. Ask before a full reboot test.
- [ ] **Step 8: Record idle memory** per service in `docs/phase-0-results.md`, write `docs/deploy.md`, and commit `docs: add deployment guide`.

---

## Left for later phases

Provider connections, the master key file, spaces, settings and API keys (Phase 2). The worker, job queue, documents and chat (Phase 3). Each gets its own plan, using the Phase 0 numbers.
