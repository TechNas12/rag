#!/usr/bin/env bash
# Runs docker compose for local development inside the rag-dev WSL distro.
# Example: ./dev.sh run --rm api pytest -q
cd "$(dirname "$0")" || exit 1
MSYS_NO_PATHCONV=1 exec wsl -d rag-dev -u root --cd "$(pwd -W)" -- docker compose -f deploy/compose.dev.yaml "$@"
