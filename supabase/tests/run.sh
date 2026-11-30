#!/usr/bin/env bash
# Applies migrations to a throwaway database on a local Postgres and runs the
# behavioural tests. Usage: PGHOST=... PGPORT=... PGUSER=postgres supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB=tafseer_test_$$
psql -q -c "create database $DB"
trap 'psql -q -c "drop database $DB" >/dev/null' EXIT
psql -q -d $DB -f tests/stubs.sql >/dev/null 2>&1
for f in migrations/*.sql; do
  sed -e 's/^create extension.*pg_net;//; s/^create extension.*pg_cron;//' "$f" | psql -q -d $DB -v ON_ERROR_STOP=1 >/dev/null
done
psql -q -d $DB -v ON_ERROR_STOP=1 -f tests/flows.sql 2>&1 | grep -E "ok [0-9]|PASSED|ERROR|FAIL"
