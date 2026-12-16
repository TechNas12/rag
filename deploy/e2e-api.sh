#!/bin/sh
# Starts an API on an empty database of its own for the browser tests. Wipes rag_e2e each time.
set -e
python - <<'PY'
import os
import psycopg

url = os.environ["DATABASE_URL"].replace("+psycopg", "").replace("/rag_e2e", "/rag")
with psycopg.connect(url, autocommit=True) as connection:
    connection.execute("DROP DATABASE IF EXISTS rag_e2e WITH (FORCE)")
    connection.execute("CREATE DATABASE rag_e2e")
PY
alembic upgrade head
exec uvicorn app.main:create_app --factory --host 0.0.0.0 --port 8010
