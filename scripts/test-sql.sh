#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Only the dedicated disposable integration container/database is touched.
docker_args=(--host=unix:///var/run/docker.sock)
export DOCKER_HOST=unix:///var/run/docker.sock
unset DOCKER_CONTEXT DOCKER_TLS DOCKER_TLS_VERIFY DOCKER_CERT_PATH
if ! docker "${docker_args[@]}" inspect our-marvel-sql-test >/dev/null 2>&1; then
 docker "${docker_args[@]}" run -d --name our-marvel-sql-test -e POSTGRES_PASSWORD=local-integration-only postgres:17-alpine
fi
docker "${docker_args[@]}" start our-marvel-sql-test >/dev/null
for attempt in {1..30}; do docker "${docker_args[@]}" exec our-marvel-sql-test pg_isready -U postgres >/dev/null && break; sleep 1; done
docker "${docker_args[@]}" exec our-marvel-sql-test dropdb -U postgres --if-exists marvel_test
docker "${docker_args[@]}" exec our-marvel-sql-test createdb -U postgres marvel_test
# Roles are cluster-wide, so bootstrap roles conditionally on repeated runs.
python - <<'PY' | docker "${docker_args[@]}" exec -i our-marvel-sql-test psql -v ON_ERROR_STOP=1 -U postgres -d marvel_test
from pathlib import Path
s=Path('supabase/tests/bootstrap.sql').read_text()
import re
s=re.sub(r'create role (\w+) ([^;]+);',lambda m:"do $$begin if not exists(select 1 from pg_roles where rolname='"+m[1]+"') then create role "+m[1]+" "+m[2]+";end if;end$$;",s)
print(s)
PY
for file in supabase/migrations/*.sql;do
 if [[ "$file" == *_fair_xp.sql ]];then
  docker "${docker_args[@]}" exec our-marvel-sql-test dropdb -U postgres --if-exists marvel_xp_upgrade
  docker "${docker_args[@]}" exec our-marvel-sql-test createdb -U postgres -T marvel_test marvel_xp_upgrade
 fi
 docker "${docker_args[@]}" exec -i our-marvel-sql-test psql -v ON_ERROR_STOP=1 -U postgres -d marvel_test < "$file"
done
node scripts/catalog-sql.mjs | docker "${docker_args[@]}" exec -i our-marvel-sql-test psql -v ON_ERROR_STOP=1 -U postgres -d marvel_test
docker "${docker_args[@]}" exec -i our-marvel-sql-test psql -v ON_ERROR_STOP=1 -U postgres -d marvel_test < supabase/tests/security.sql
docker "${docker_args[@]}" exec -i our-marvel-sql-test psql -v ON_ERROR_STOP=1 -U postgres -d marvel_test < supabase/tests/ux21.sql
docker "${docker_args[@]}" exec -i our-marvel-sql-test psql -v ON_ERROR_STOP=1 -U postgres -d marvel_test < supabase/tests/legend23.sql
docker "${docker_args[@]}" exec -i our-marvel-sql-test psql -v ON_ERROR_STOP=1 -U postgres -d marvel_test < supabase/tests/after24.sql
docker "${docker_args[@]}" exec -i our-marvel-sql-test psql -v ON_ERROR_STOP=1 -U postgres -d marvel_test < supabase/tests/trophy252.sql
trophy_pids=()
# Concurrent independent scores use separate database sessions and existing per-family locks.
for actor in 11111111-1111-4111-8111-111111111111 22222222-2222-4222-8222-222222222222; do
 docker "${docker_args[@]}" exec -i our-marvel-sql-test psql -v ON_ERROR_STOP=1 -U postgres -d marvel_test -c "begin;set local role authenticated;select set_config('request.jwt.claim.sub','$actor',true);select public.mv_apply(gen_random_uuid(),'rating','eternals','{\"score\":10}',0);commit;" > "/tmp/marvel-trophy-$actor.log" 2>&1 &
 trophy_pids+=("$!")
done
for trophy_pid in "${trophy_pids[@]}";do wait "$trophy_pid";done
docker "${docker_args[@]}" exec -i our-marvel-sql-test psql -v ON_ERROR_STOP=1 -U postgres -d marvel_test -c "select public.test_assert((select count(*)=2 from public.mv_notifications where route='/legend/couple-double101'),'concurrent scores produce one shared event per recipient');select public.test_assert((select count(*)=1 from public.mv_achievements where achievement_id='couple-double101'),'concurrent writes award shared XP only once');"

bash scripts/test-xp-upgrade.sh

docker "${docker_args[@]}" exec -i our-marvel-sql-test psql -v ON_ERROR_STOP=1 -U postgres -d marvel_test < supabase/tests/route260.sql
route_pids=()
for spec in '11111111-1111-4111-8111-111111111111 1' '22222222-2222-4222-8222-222222222222 2';do
 read -r route_user route_season <<< "$spec"
 docker "${docker_args[@]}" exec -i our-marvel-sql-test psql -v ON_ERROR_STOP=1 -U postgres -d marvel_test -c "begin;set local role authenticated;select set_config('request.jwt.claim.sub','$route_user',true);select public.mv_route_apply(gen_random_uuid(),'route','shield',jsonb_build_object('later',true,'season',$route_season,'base_later',false,'base_parent',false),0);commit;" > "/tmp/marvel-route-$route_season.log" 2>&1 &
 route_pids+=("$!")
done
for route_pid in "${route_pids[@]}";do wait "$route_pid";done
docker "${docker_args[@]}" exec -i our-marvel-sql-test psql -v ON_ERROR_STOP=1 -U postgres -d marvel_test -c "select public.test_assert((select version=2 and season_overrides='{\"1\":true,\"2\":true}' from public.mv_route_preferences where project_id='shield'),'concurrent users preserve both season choices');"
docker "${docker_args[@]}" exec -i our-marvel-sql-test psql -v ON_ERROR_STOP=1 -U postgres -d marvel_test < supabase/migrations/20261208202504_family_route.sql
docker "${docker_args[@]}" exec -i our-marvel-sql-test psql -v ON_ERROR_STOP=1 -U postgres -d marvel_test -c "select public.test_assert((select version=2 and season_overrides='{\"1\":true,\"2\":true}' from public.mv_route_preferences where project_id='shield'),'reapplying route migration preserves saved preferences');"
