-- Additive family preferences. No watching, ratings, history or trophy data is updated.
create table if not exists public.mv_route_preferences (
 family_id uuid not null references public.mv_families on delete cascade,
 project_id text not null references public.mv_projects,
 postponed boolean not null default false,
 season_overrides jsonb not null default '{}' check(jsonb_typeof(season_overrides)='object'),
 main_included boolean not null default false,
 version bigint not null default 1 check(version>0),
 updated_by uuid not null references public.mv_profiles,
 updated_at timestamptz not null default now(),
 primary key(family_id,project_id)
);
alter table public.mv_route_preferences enable row level security;
revoke all on public.mv_route_preferences from public,anon,authenticated;
grant select on public.mv_route_preferences to authenticated;
do $$begin
 if not exists(select 1 from pg_policies where schemaname='public' and tablename='mv_route_preferences' and policyname='route_family_read') then
  create policy route_family_read on public.mv_route_preferences for select to authenticated using (family_id=(select mv_private.family()));
 end if;
end$$;
create or replace function public.mv_route_apply(p_id uuid,p_kind text,p_target text,p_payload jsonb,p_expected bigint default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();f uuid:=mv_private.family();r public.mv_route_preferences;pr public.mv_projects;result jsonb;v bigint;later boolean;inc boolean;ov jsonb;s integer;key text;value jsonb;same boolean;merged boolean:=false;request_hash text;
begin
 if u is null or f is null then raise exception 'FORBIDDEN' using errcode='42501';end if;
 if p_kind is distinct from 'route' or p_id is null or p_expected is null or p_expected<0 then raise exception 'INVALID_ROUTE_OPERATION';end if;
 if p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>16000 or p_payload='{}'::jsonb then raise exception 'INVALID_ROUTE_PAYLOAD';end if;
 if exists(select 1 from jsonb_object_keys(p_payload) k where k not in('later','season','seasons','included','base_later','base_parent','base_included')) then raise exception 'INVALID_ROUTE_PAYLOAD';end if;
 request_hash:=md5(p_target||':'||p_payload::text);
 -- Same lock namespace as mv_apply prevents operation UUID reuse across APIs.
 perform pg_advisory_xact_lock(hashtextextended(u::text||p_id::text,0));
 select o.result into result from public.mv_operations o where o.user_id=u and o.id=p_id;
 if found then
  if result->>'route_request' is distinct from request_hash then raise exception 'OPERATION_ID_REUSED';end if;
  return result;
 end if;
 select * into pr from public.mv_projects where id=p_target;
 if not found then raise exception 'UNKNOWN_PROJECT';end if;
 perform pg_advisory_xact_lock(hashtextextended('route:'||f::text||':'||p_target,0));
 select * into r from public.mv_route_preferences where family_id=f and project_id=p_target for update;
 v:=coalesce(r.version,0);later:=coalesce(r.postponed,false);inc:=coalesce(r.main_included,false);ov:=coalesce(r.season_overrides,'{}');
 if p_payload ? 'included' then
  if jsonb_typeof(p_payload->'included')<>'boolean' or exists(select 1 from jsonb_object_keys(p_payload) k where k not in('included','base_included')) then raise exception 'INVALID_ROUTE_PAYLOAD';end if;
  if p_payload ? 'base_included' and jsonb_typeof(p_payload->'base_included')<>'boolean' then raise exception 'INVALID_ROUTE_PAYLOAD';end if;
  same:=inc=(p_payload->>'included')::boolean;
  merged:=p_payload ? 'base_included' and inc=(p_payload->>'base_included')::boolean;
  inc:=(p_payload->>'included')::boolean;
 else
  if jsonb_typeof(p_payload->'later') is distinct from 'boolean' then raise exception 'INVALID_ROUTE_PAYLOAD';end if;
  if p_payload ? 'season' and (jsonb_typeof(p_payload->'season')<>'number' or (p_payload->>'season') !~ '^[1-9][0-9]{0,3}$') then raise exception 'INVALID_SEASON';end if;
  s:=coalesce((p_payload->>'season')::integer,0);
  if s>0 then
   if pr.kind<>'series' or not exists(select 1 from jsonb_array_elements(pr.seasons) j where (j->>'number')::int=s) or p_payload ? 'seasons' then raise exception 'INVALID_SEASON';end if;
   if (p_payload ? 'base_later' and jsonb_typeof(p_payload->'base_later')<>'boolean') or (p_payload ? 'base_parent' and jsonb_typeof(p_payload->'base_parent')<>'boolean') then raise exception 'INVALID_ROUTE_PAYLOAD';end if;
   same:=coalesce((ov->>s::text)::boolean,later)=(p_payload->>'later')::boolean;
   merged:=p_payload ? 'base_later' and p_payload ? 'base_parent' and coalesce((ov->>s::text)::boolean,later)=(p_payload->>'base_later')::boolean and later=(p_payload->>'base_parent')::boolean;
   ov:=jsonb_set(ov,array[s::text],p_payload->'later',true);
  else
   if p_payload ? 'base_later' or p_payload ? 'base_parent' or p_payload ? 'base_included' then raise exception 'INVALID_ROUTE_PAYLOAD';end if;
   if p_payload ? 'seasons' then
    if pr.kind<>'series' or jsonb_typeof(p_payload->'seasons')<>'object' then raise exception 'INVALID_SEASON_OVERRIDES';end if;
    for key,value in select * from jsonb_each(p_payload->'seasons') loop
     if key !~ '^[1-9][0-9]{0,3}$' or jsonb_typeof(value)<>'boolean' or not exists(select 1 from jsonb_array_elements(pr.seasons) j where (j->>'number')::text=key) then raise exception 'INVALID_SEASON_OVERRIDES';end if;
    end loop;
   end if;
   same:=later=(p_payload->>'later')::boolean and ov=coalesce(p_payload->'seasons','{}');
   later:=(p_payload->>'later')::boolean;ov:=coalesce(p_payload->'seasons','{}');
  end if;
 end if;
 -- Already fulfilled intents do not increment the version. Disjoint fields merge;
 -- conflicting edits to the same field or a whole series require explicit review.
 if not same then
  if v<>p_expected and not merged then raise exception 'VERSION_CONFLICT' using errcode='40001';end if;
  insert into public.mv_route_preferences(family_id,project_id,postponed,season_overrides,main_included,version,updated_by)
  values(f,p_target,later,ov,inc,v+1,u)
  on conflict(family_id,project_id) do update set postponed=excluded.postponed,season_overrides=excluded.season_overrides,main_included=excluded.main_included,version=excluded.version,updated_by=u,updated_at=now();
  v:=v+1;
 end if;
 result:=jsonb_build_object('ok',true,'id',p_target,'version',v,'route_request',request_hash);
 insert into public.mv_operations(id,user_id,family_id,result) values(p_id,u,f,result);
 return result;
end$$;
revoke all on function public.mv_route_apply(uuid,text,text,jsonb,bigint) from public,anon;
grant execute on function public.mv_route_apply(uuid,text,text,jsonb,bigint) to authenticated;
do $$begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='mv_route_preferences') then
  alter publication supabase_realtime add table public.mv_route_preferences;
 end if;
end$$;
