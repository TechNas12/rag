# Activity log

Entries before 2026-12-16 07:53 were filled in later from the commit history, so they only cover commits.

- 2026-12-15 23:31:53 IST: committed e9c1ea7, docs: add RAG workspace design
- 2026-12-15 23:32:08 IST: committed ef77b7a, docs: add phase 0 and 1 task plan
- 2026-12-15 23:37:55 IST: committed 6c7efcf, chore: add server compatibility check
- 2026-12-15 23:49:43 IST: committed e534268, chore: record server compatibility check
- 2026-12-16 00:27:49 IST: committed 79fff67, feat(api): add service skeleton with database health
- 2026-12-16 00:29:35 IST: committed 15117ab, feat(api): add first account, sessions and origin check
- 2026-12-16 00:31:11 IST: committed 5dee3c8, feat(api): add sign-in with rate limiting
- 2026-12-16 00:32:45 IST: committed 12e3dbe, feat(api): add invites, password reset and admin routes
- 2026-12-16 07:53:41 IST: Sanket chose the Charcoal style; created CLAUDE.md, activity.md and PLAN.md
- 2026-12-16 07:56:29 IST: scaffolded apps/web (pnpm run through npx, corepack is too old) and ran the new unit tests, which fail because the code isn't written yet
- 2026-12-16 07:56:36 IST: restored the line above dated 2026-12-16 07:53:41, which I had deleted by mistake, and removed a stray apps/web/activity.md
- 2026-12-16 07:57:24 IST: added the web config, lib/api.ts, lib/returnTo.ts and a separate API and database for browser tests
- 2026-12-16 07:58:48 IST: wrote the sign-in, sign-up, reset, home, account and people screens in the Charcoal style
- 2026-12-16 08:00:04 IST: fixed alembic.ini (the migration command couldn't find the app) and wrote the browser test for accounts
- 2026-12-16 08:01:43 IST: ran all web checks: unit tests, type check and the browser journey
- 2026-12-16 08:02:05 IST: committed the plan files (90329b2) and the account screens (f078f5e); the 63 API tests were run again
- 2026-12-16 08:02:26 IST: started the app on this PC at localhost:3010 and sent Sanket screenshots
- 2026-12-16 08:06:05 IST: scanned the project history and found no real keys, server addresses or hostnames; gh isn't installed; git is signed in to GitHub; checked for an existing rag repository
- 2026-12-16 08:07:34 IST: tried to push, but GitHub reports no TechNas12/rag repository; nothing was pushed
- 2026-12-16 08:15:10 IST: found the project already on GitHub, pushed by Sanket at 08:14, but the repository is public; pushed nothing myself
- 2026-12-16 08:18:55 IST: with Sanket's approval, removed the email address and private server details from the whole history, updated the commit numbers in this log to match, and force-pushed both branches
- 2026-12-16 08:20:02 IST: looked into a GitGuardian alert about the development database password; it is a throwaway value for this PC only, so nothing was changed
- 2026-12-16 08:21:30 IST: wrote production Dockerfiles for the API and web app, and a test setup that runs them under their memory limits
- 2026-12-16 08:38:17 IST: wrote the GitHub checks (.github/workflows/ci.yaml) and README.md while the web image downloaded its packages
- 2026-12-16 08:44:56 IST: both production images built and started healthy; the browser journey, memory check and secret scan have not run yet
- 2026-12-16 08:54:49 IST: production images passed the browser journey, the memory check (each under a fifth of its limit), the database restart check and a secret scan with no findings; pushing the branch so GitHub runs the same checks
- 2026-12-16 08:57:13 IST: pushed a17ac86, GitHub's checks passed; updated PLAN.md and stopped the test containers
- 2026-12-16 09:24:05 IST: Sanket approved an independent review, fixes and merging to main; started the review
- 2026-12-16 09:28:44 IST: the independent review finished: nothing critical, 4 important and 9 minor findings; started fixing the important ones
- 2026-12-16 09:33:39 IST: fixed the 4 important review findings and 4 minor ones, each code fix with a test that failed first; 74 API tests, 21 web tests and the browser journey pass; pushing the branch
- 2026-12-16 09:36:04 IST: GitHub's checks passed on the fixes; listed the postponed findings in PLAN.md and merging to main
- 2026-12-16 09:39:12 IST: merged to main (0c937ac); GitHub's checks passed and both images were published, publicly downloadable
- 2026-12-16 09:41:43 IST: Sanket asked for the six small review fixes before deployment; started on branch phase-1-small-fixes
- 2026-12-16 09:46:13 IST: made the six small review fixes; 89 API tests, 21 web tests and the browser journey on rebuilt production images pass; pushing branch phase-1-small-fixes
