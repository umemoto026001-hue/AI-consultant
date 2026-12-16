#!/usr/bin/env bash
# DB（マイグレーション + RLS 分離テスト）をローカルの一時 PostgreSQL で検証する。
# 必要: PostgreSQL 16 のサーバーと pgTAP（pg_prove）。
# Supabase CLI が使える環境では `npx supabase test db` でも同じテストを実行できる。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"
WORK="$(mktemp -d)"
PORT="${PGPORT_TEST:-54329}"
SOCK="$WORK"

cleanup() { "$PGBIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT

RUN_AS=()
if [ "$(id -u)" = "0" ]; then
  chown -R postgres "$WORK"
  RUN_AS=(runuser -u postgres --)
fi

"${RUN_AS[@]}" "$PGBIN/initdb" -D "$WORK/data" -U postgres --auth=trust -E UTF8 --locale=C.UTF-8 >/dev/null
"${RUN_AS[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $SOCK -c listen_addresses=''" -w start >/dev/null

PSQL=(psql -h "$SOCK" -p "$PORT" -U postgres -v ON_ERROR_STOP=1 -q -X)
"${PSQL[@]}" -c "create database test" >/dev/null
"${PSQL[@]}" -d test -f "$ROOT/supabase/local-test/supabase_stub.sql" >/dev/null
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "apply: $(basename "$f")"
  "${PSQL[@]}" -d test -f "$f" >/dev/null
done

PGOPTIONS="-c search_path=public,extensions" pg_prove -h "$SOCK" -p "$PORT" -U postgres -d test "$ROOT"/supabase/tests/*.sql
