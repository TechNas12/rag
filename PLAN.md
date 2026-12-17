# Plan: self-hosted RAG workspace

A private app for asking questions about your own documents. You group documents into spaces, choose how each space
searches, and can open any answer to see how it was found. It runs on the home server and is reached over Tailscale.

- Full design, with diagrams: [docs/superpowers/specs/2026-12-15-rag-workspace-design.md](docs/superpowers/specs/2026-12-15-rag-workspace-design.md)
- Detailed tasks for phases 0 and 1: [docs/superpowers/plans/2026-12-15-phase-0-1-foundation.md](docs/superpowers/plans/2026-12-15-phase-0-1-foundation.md)
- Detailed tasks for phase 2: [docs/superpowers/plans/2026-12-16-phase-2-spaces-and-keys.md](docs/superpowers/plans/2026-12-16-phase-2-spaces-and-keys.md)
- Detailed tasks for phase 3: [docs/superpowers/plans/2026-12-16-phase-3-documents-and-answers.md](docs/superpowers/plans/2026-12-16-phase-3-documents-and-answers.md)
- Server check results: [docs/phase-0-results.md](docs/phase-0-results.md)
- Everything done so far, with times: [activity.md](activity.md)

## Decisions

| Topic | Decision |
|---|---|
| Stack | Next.js, FastAPI, one Postgres with pgvector, Docker Compose |
| Models | External, through any OpenAI-compatible provider |
| Access | Tailscale only, HTTPS port 8444 (8443 was already in use) |
| Pictures sent to the provider | Chosen per space, off by default |
| Development | On Sanket's PC; the server only runs finished images |
| Laya | Skipped for now |
| Style | Black stone, paper and soft green light, shared by the landing page and the app. Each space is a coloured folder of papers |
| Name | "Sourcebook" is a placeholder |
| Addresses | `/` is a public landing page, `/spaces` is the signed-in home. Signing in leads to `/spaces` |
| 3D model | The landing page is one scroll-driven 3D story, drawn with three.js: scattered documents gather, are cut into passages, become points, go to the AI and end as an answer, with the sentences standing inside the scene. Its timing is in `apps/web/lib/model/timeline.ts`. On branch `landing-page`, to be merged to `main` later |
| Provider addresses | Anyone can use `https` on the public internet. Only the admin can use `http` or the home network |
| Default models | Each provider starts with low-cost defaults, kept in `apps/web/lib/providers.ts`; other names are typed, with a prompt to copy for finding them. Names go out of date, so check them now and then |
| Master key | Locks provider keys. 64 hex characters in `MASTER_KEY`, kept outside the database and the repo |
| A space's page | Three panels: conversations, the chat, and documents with the synopsis. Below 1,100 pixels the side panels slide in from buttons |
| A space's settings | One topic at a time beside a list that shows what each is set to, with Save next to the topic's title |
| Synopsis of a space | Written by the answering model when the space page is opened, saved in the database, and written again only when the documents change |
| Deleted conversations | Hidden in the app, but kept in the database with their messages. Deleting the whole space does remove them |
| Passwords | At least 8 characters (128 at most), with no rules about which ones |

## Phases

| Phase | Delivers | Status |
|---|---|---|
| 0. Server check | Proof that the server can run this | Done, except two checks listed below |
| 1. Foundation | Accounts, sign-in, deployment | In progress |
| 2. Spaces and keys | Provider connections, spaces, all settings | Built on branch `phase-2-spaces`; tried with a real OpenAI key |
| 3. First usable version | Add text documents, ask questions, cited answers, "How this answer was found" | Built on branch `phase-3-documents`; waiting for Sanket to try it with real files |
| 4. Smart search | Method chosen per document, PageIndex trees, Deep mode | Not started |
| 5. Media | Scans, images, audio, video, timestamps | Not started |
| 6. Finish | App API keys, evaluation report, README | Not started |

## Phase 1 tasks

- [x] API skeleton and database
- [x] First account, sessions and origin check
- [x] Sign-in with rate limiting
- [x] Invites, password reset and admin routes
- [x] Account screens in the Charcoal style
- [x] Production images, automated checks and README
- [x] Independent review, then merge to `main`, which publishes the images
- [ ] Deploy to the server. Postponed by Sanket on 2026-12-16; the app runs on their PC until then. Ask first

## Phase 2 tasks

- [x] Provider connections: encrypted keys, and a check for each ability
- [x] Spaces, their settings and their models
- [x] Screens for both, tested on production images with a fake provider
- [x] Sanket saved a real key and ran the checks: everything passed except the embedding model, which was the wrong kind
- [ ] Sanket switches to an embedding model that works, in the provider and in the space

## Phase 3 tasks

- [x] Uploading in parts, and listing documents
- [x] Reading, splitting and embedding, in a separate worker
- [x] Search by meaning and keywords
- [x] Answers with checked citations and recorded steps
- [x] Screens for documents, conversations and "How this answer was found"
- [x] The whole journey on production images with a fake provider, a worker killed midway, and memory measured with a 300-page PDF (API 125 MB; worker 94 MB, read partway through)
- [ ] Sanket adds a real PDF and Word file, asks about both, and checks every citation

## Still to check

- Search quality. The fake provider proves the path, not how good real answers are

- The default models with real keys. They come from the providers' documentation and haven't been called yet
- Phase 3: GPT-6 Luna accepts tools through `/chat/completions` only with `reasoning_effort: "none"`. The check handles this; Deep search must too
- Tailscale port 8444 sending `/` to the web app and `/api` to the API. Needs Sanket's OK, before deploying
- On deployment: the server needs its own `master_key` secret
- PageIndex with the chosen provider. Needs a provider key, before phase 4

## Small fixes left from the phase 1 review

- [x] Limit wrong guesses of the current password on the account page
- [x] Return a clear error, not a server error, when a sign-in name contains a NUL character
- [x] Say "the database isn't ready" (503) on every API address during an outage, not only the health check
- [x] Turn off `/api/docs` in production, and send the web app's protective headers from the API too
- [x] Stop storing unknown sign-in names as typed
- [x] Pin the base images by digest
