#!/usr/bin/env bash
# Runs the friends-only RLS tests against a throwaway database on a plain Postgres.
# Usage: PGHOST=/tmp PGPORT=5432 PGUSER=postgres supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
psql -q -c 'drop database if exists openmedia_test' -c 'create database openmedia_test'
psql -q -d openmedia_test -v ON_ERROR_STOP=1 -f tests/local_stub.sql
for f in migrations/*.sql; do psql -q -d openmedia_test -v ON_ERROR_STOP=1 -f "$f"; done
psql -q -d openmedia_test -v ON_ERROR_STOP=1 -f tests/rls_test.sql 2>&1 | grep -E 'ok:|FAIL|PASSED' | sed 's/.*NOTICE: *//'
