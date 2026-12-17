# Run the app on your PC

For Windows, with everything already set up. For a new computer, start with the [README](../README.md#run-it-on-your-computer).

The app has two halves, and each needs its own PowerShell window:

| Window | Runs | Address |
|---|---|---|
| 1 | Database, API and document worker, in containers | http://localhost:8010 |
| 2 | The web app you open in the browser | http://localhost:3010 |

Run every command from the project folder. Open it in File Explorer, right-click an empty spot and choose
**Open in Terminal**.

## Start

**Window 1.** Start the database, API and worker, and leave the window open:

```powershell
wsl -d rag-dev -u root --cd "$PWD" -- docker compose -f deploy/compose.dev.yaml up
```

It's ready when http://localhost:8010/api/health shows `"status":"ok"`, usually within a minute.

**Window 2.** Start the web app, and leave this window open too:

```powershell
cd apps/web
npx -y pnpm@12.28.0 dev
```

It's ready when you see `Ready`. Open http://localhost:3010 in Chrome, Edge or Firefox.

Don't click the `127.0.0.1` link this window prints. Signing in and saving only work at `localhost`.

## Stop

Press `Ctrl+C` in each window. Your accounts, documents and conversations are kept.

After restarting the PC, start both windows again. Nothing starts by itself.

## After getting new code

Do this before starting, or when a page shows an error right after an update.

With window 1 stopped, rebuild and update the database:

```powershell
wsl -d rag-dev -u root --cd "$PWD" -- docker compose -f deploy/compose.dev.yaml build
wsl -d rag-dev -u root --cd "$PWD" -- docker compose -f deploy/compose.dev.yaml run --rm api alembic upgrade head
```

Then update the web app's packages:

```powershell
cd apps/web
npx -y pnpm@12.28.0 install
```

## If something is wrong

| What you see | What to do |
|---|---|
| The page doesn't open | Window 2 isn't running. Start it. |
| The page opens, but signing in or loading fails | Window 1 isn't running. Start it, and open http://localhost:8010/api/health to check. |
| Documents stay waiting | The worker has stopped. Run the restart command below. |
| `Port 3010 is in use` | The web app is already running in another window. Use that one, or close it first. |

Restart the API and worker while window 1 is running:

```powershell
wsl -d rag-dev -u root --cd "$PWD" -- docker compose -f deploy/compose.dev.yaml restart api worker
```

See the worker's latest messages:

```powershell
wsl -d rag-dev -u root --cd "$PWD" -- docker compose -f deploy/compose.dev.yaml logs --tail 50 worker
```

Forgot your password? This prints a reset link that works for one hour:

```powershell
wsl -d rag-dev -u root --cd "$PWD" -- docker compose -f deploy/compose.dev.yaml exec api python -m app.cli reset-link YOUR_USERNAME
```

## Don't lose your data

- **Never add `-v` to a `docker compose down` command.** It deletes every account, document and conversation.
- **Keep a copy of `deploy/.env` somewhere safe.** It holds the master key. Without it, you must enter your provider keys again.
- **Nothing is backed up.** Keep your own copies of the documents you add.
