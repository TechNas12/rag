#!/usr/bin/env bash
# Runs docker compose for local development inside the rag-dev WSL distro.
# Example: ./dev.sh run --rm api pytest -q
# Set COMPOSE to use another file, such as COMPOSE=deploy/compose.test.yaml
cd "$(dirname "$0")" || exit 1
MSYS_NO_PATHCONV=1 exec wsl -d rag-dev -u root --cd "$(pwd -W)" -- docker compose -f "${COMPOSE:-deploy/compose.dev.yaml}" "$@"
