#!/usr/bin/env bash
set -euo pipefail

# Use a disposable database on the local Supabase cluster.
export PGHOST=${PGHOST:-127.0.0.1} PGPORT=${PGPORT:-54322}
export PGUSER=${PGUSER:-postgres} PGPASSWORD=${PGPASSWORD:-postgres}
case "$PGHOST" in 127.0.0.1|localhost|/*) ;; *) exit 1 ;; esac
export PGDATABASE="quota_test_$$"
createdb "$PGDATABASE"
trap 'dropdb "$PGDATABASE"' EXIT
sql() { psql -XqAt -v ON_ERROR_STOP=1 "$@"; }

sql <<'SQL'
alter default privileges grant execute on functions to anon, authenticated;
alter default privileges grant all on tables to anon, authenticated, service_role;
SQL
sql --single-transaction -f supabase/migrations/20261224000000_voice_quota.sql

echo quota_rpc_denied_to_client_roles
sql <<'SQL'
do $$
declare
  client text;
begin
  foreach client in array array['anon', 'authenticated', 'service_role'] loop
    if has_table_privilege(client, 'private.voice_usage', 'select,insert,update,delete,truncate,references,trigger')
      or has_function_privilege(client, 'public.reserve_voice_quota(text,integer)', 'execute') <> (client = 'service_role')
    then
      raise exception 'unexpected access for %', client;
    end if;
  end loop;
end $$;
SQL

echo quota_parallel_limit
reserve() {
  sql -c "set role service_role; select public.reserve_voice_quota('$1',$2)"
}
race() {
  local bucket=$1 limit=$2 daily=$3 rejected=$4
  # Leave two slots and race independent connections for both.
  sql -c "update private.voice_usage set minute_start=date_trunc('minute',now()),
    day_start=(now() at time zone 'UTC')::date, minute_used=$limit-2, day_used=$limit-2
    where bucket='$bucket'"
  results=$(for i in {1..10}; do reserve "$bucket" "$daily" & done; wait)
  test "$(grep -cx ok <<<"$results")" = 2
  test "$(grep -cx "$rejected" <<<"$results")" = 8
}
# Keep the concurrent probes within one fixed minute.
if (( 10#$(date +%S) >= 55 )); then sleep 5; fi
race command 10 2000 rate_limit
race speak 20 2000 rate_limit
race provider 60 2000 rate_limit
race provider 5 5 budget_exhausted
sql -c "update private.voice_usage set minute_start=now()-interval '1 hour',day_used=2000"
test "$(reserve provider 9999)" = budget_exhausted
sql -c "update private.voice_usage set day_start=current_date-2"
test "$(reserve provider 2000)" = ok
test "$(reserve command 2000)" = ok
test "$(reserve speak 2000)" = ok
