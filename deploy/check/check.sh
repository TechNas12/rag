#!/usr/bin/env bash
# Checks that this machine can run the app. Prints PASS, FAIL or INFO per check.
# Creates only the "ragcheck" compose project. Remove it with:
#   docker compose -p ragcheck down -v
set -uo pipefail
cd "$(dirname "$0")" || exit 1

failures=0
pass() { echo "PASS  $1"; }
info() { echo "INFO  $1"; }
fail() { echo "FAIL  $1"; failures=$((failures + 1)); }
# at_most / at_least LABEL VALUE LIMIT: an empty or non-numeric value fails.
at_most() { if [[ $2 =~ ^[0-9]+$ ]] && (($2 <= $3)); then pass "$1: $2 (limit $3)"; else fail "$1: ${2:-no result} (limit $3)"; fi; }
at_least() { if [[ $2 =~ ^[0-9]+$ ]] && (($2 >= $3)); then pass "$1: $2 (minimum $3)"; else fail "$1: ${2:-no result} (minimum $3)"; fi; }
value() { sed -n "s/^$1=//p" <<<"$2" | head -n 1; }

for flag in avx avx2 f16c; do
  if grep -qw "$flag" /proc/cpuinfo; then info "CPU has $flag"; else info "CPU lacks $flag"; fi
done
at_least "Available memory MB" "$(free -m | awk '/^Mem:/ {print $7}')" 2500
at_least "Free disk GB" "$(df -BG --output=avail / | tail -n 1 | tr -dc '0-9')" 100
for port in 3010 8010 8444; do
  if ss -ltnH | awk '{print $4}' | grep -q ":$port$"; then fail "Port $port is in use"; else pass "Port $port is free"; fi
done

if docker run --rm node:24-trixie-slim node -e 'console.log(1)' >/dev/null; then pass "Node image runs"; else fail "Node image runs"; fi
if docker run --rm python:3.13-slim-trixie python -c 'import ssl'; then pass "Python image runs"; else fail "Python image runs"; fi

docker compose up -d db || fail "Database container starts"
for _ in $(seq 60); do
  # TCP, because the image's first-run setup server answers only on the socket.
  docker compose exec -T db pg_isready -q -h 127.0.0.1 -U postgres && break
  sleep 2
done
if bench=$(docker compose exec -T db psql -U postgres -q -f /bench.sql 2>&1); then
  pass "pgvector benchmark completed"
else
  fail "pgvector benchmark: $(tail -n 3 <<<"$bench")"
fi
info "Index build seconds: $(value INDEX_SECONDS "$bench")"
at_most "Vector search p95 ms" "$(value P95_MS "$bench")" 300
at_least "Rows returned by filtered search" "$(value MIN_ROWS "$bench")" 30
at_least "Test vectors are distinct" "$(value DISTINCT_FIRST_VALUES "$bench")" 90
if [[ $(docker inspect -f '{{.State.OOMKilled}}' "$(docker compose ps -aq db)") == false ]]; then
  pass "Database stayed within 512 MB"
else
  fail "Database ran out of memory"
fi

if docker compose build -q tools; then
  at_most "Argon2id ms" "$(value ARGON2_MS "$(docker compose run --rm -T tools argon2)")" 1000
  ocr=$(docker compose run --rm -T tools ocr)
  info "OCR seconds per page: $(value OCR_SECONDS_PER_PAGE "$ocr")"
  at_least "OCR lines read of 135" "$(value OCR_LINES_FOUND "$ocr")" 120
else
  fail "OCR tools image builds"
fi

echo
echo "$failures check(s) failed"
exit $((failures > 0))
