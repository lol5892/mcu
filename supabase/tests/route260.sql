-- Disposable local fixtures only. No live family records or real accounts.
begin;
insert into auth.users values
 ('61000000-0000-4000-8000-000000000001','route-a@example.test',now()),('61000000-0000-4000-8000-000000000002','route-b@example.test',now()),
 ('61000000-0000-4000-8000-000000000003','foreign-a@example.test',now()),('61000000-0000-4000-8000-000000000004','foreign-b@example.test',now());
insert into public.mv_profiles(id) select id from auth.users where id::text like '61000000%';
insert into public.mv_families(id) values('62000000-0000-4000-8000-000000000001'),('62000000-0000-4000-8000-000000000002');
insert into public.mv_members(family_id,user_id,role) values
 ('62000000-0000-4000-8000-000000000001','61000000-0000-4000-8000-000000000001','anton'),('62000000-0000-4000-8000-000000000001','61000000-0000-4000-8000-000000000002','tanya'),
 ('62000000-0000-4000-8000-000000000002','61000000-0000-4000-8000-000000000003','anton'),('62000000-0000-4000-8000-000000000002','61000000-0000-4000-8000-000000000004','tanya');
create temp table route_protected_before as select
 (select md5(coalesce(jsonb_agg(to_jsonb(t) order by family_id,project_id)::text,'')) from public.mv_entries t) entries,
 (select md5(coalesce(jsonb_agg(to_jsonb(t) order by family_id,project_id,season,episode)::text,'')) from public.mv_episodes t) episodes,
 (select md5(coalesce(jsonb_agg(to_jsonb(t) order by user_id,project_id,season)::text,'')) from public.mv_ratings t) ratings,
 (select md5(coalesce(jsonb_agg(to_jsonb(t) order by family_id,project_id,user_id)::text,'')) from public.mv_impressions t) impressions,
 (select md5(coalesce(jsonb_agg(to_jsonb(t) order by family_id,owner,achievement_id)::text,'')) from public.mv_achievements t) awards,
 (select count(*) from public.mv_notifications) notifications,
 (select count(*) from mv_private.push_jobs) push_jobs;
set local role authenticated;
select set_config('request.jwt.claim.sub','61000000-0000-4000-8000-000000000001',true);
select public.test_denied($q$insert into public.mv_route_preferences(family_id,project_id,updated_by) values('62000000-0000-4000-8000-000000000002','iron-man','61000000-0000-4000-8000-000000000001')$q$,'route direct insert/foreign family denied');
select public.test_denied($q$select public.mv_route_apply(gen_random_uuid(),'route','unknown','{"later":true}',0)$q$,'unknown project denied');
select public.test_denied($q$select public.mv_route_apply(gen_random_uuid(),'rating','iron-man','{"later":true}',0)$q$,'route RPC cannot alter ratings');
select public.test_denied($q$select public.mv_route_apply(gen_random_uuid(),'route','iron-man','{"later":true,"family_id":"62000000-0000-4000-8000-000000000002"}',0)$q$,'route payload cannot forge family');
select public.test_denied($q$select public.mv_route_apply(gen_random_uuid(),'route','iron-man','{"later":true,"season":1}',0)$q$,'film cannot have a season override');
select public.test_denied($q$select public.mv_route_apply(gen_random_uuid(),'route','shield','{"later":true,"season":99}',0)$q$,'unknown season denied');
select public.test_denied($q$select public.mv_route_apply(gen_random_uuid(),'route','shield','{"later":false,"seasons":{"1":"true"}}',0)$q$,'overrides require booleans');
select public.mv_route_apply('63000000-0000-4000-8000-000000000001','route','shield','{"later":true,"season":1,"base_later":false,"base_parent":false}',0);
select public.test_assert((select season_overrides='{"1":true}' and not postponed and version=1 from public.mv_route_preferences where project_id='shield'),'only first season postponed');
select public.mv_route_apply('63000000-0000-4000-8000-000000000001','route','shield','{"later":true,"season":1,"base_later":false,"base_parent":false}',0);
select public.test_assert((select count(*)=1 and max(version)=1 from public.mv_route_preferences),'route retry is idempotent');
select public.test_denied($q$select public.mv_route_apply('63000000-0000-4000-8000-000000000001','route','shield','{"later":false}',1)$q$,'operation UUID cannot be reused with another payload');
select set_config('request.jwt.claim.sub','61000000-0000-4000-8000-000000000002',true);
select public.test_assert((select count(*)=1 from public.mv_route_preferences),'partner reads shared route');
select public.mv_route_apply(gen_random_uuid(),'route','shield','{"later":true,"season":2,"base_later":false,"base_parent":false}',0);
select public.test_assert((select season_overrides='{"1":true,"2":true}' and version=2 from public.mv_route_preferences where project_id='shield'),'stale disjoint season intent merges without losing first season');
select public.test_denied($q$select public.mv_route_apply(gen_random_uuid(),'route','shield','{"later":true}',1)$q$,'stale whole-series replacement conflicts instead of wiping season choices');
select public.mv_route_apply(gen_random_uuid(),'route','shield','{"later":true}',2);
select public.test_assert((select postponed and season_overrides='{}' and version=3 from public.mv_route_preferences where project_id='shield'),'whole-series postponement resets overrides');
select public.mv_route_apply(gen_random_uuid(),'route','shield','{"later":false,"season":1,"base_later":true,"base_parent":true}',3);
select public.test_assert((select postponed and season_overrides='{"1":false}' from public.mv_route_preferences where project_id='shield'),'one restored season does not restore its siblings');
select public.test_denied($q$select public.mv_route_apply(gen_random_uuid(),'route','shield','{"later":true,"season":1,"base_later":true,"base_parent":true}',3)$q$,'opposite stale intent conflicts on the same field');
select public.mv_route_apply(gen_random_uuid(),'route','shield','{"later":false}',4);
select public.test_assert((select not postponed and season_overrides='{}' from public.mv_route_preferences where project_id='shield'),'whole-series restore clears default and exceptions');
select public.mv_route_apply(gen_random_uuid(),'route','what-if','{"included":true,"base_included":false}',0);
select public.mv_route_apply(gen_random_uuid(),'route','what-if','{"later":true,"season":2,"base_later":false,"base_parent":false}',0);
select public.test_assert((select main_included and season_overrides='{"2":true}' from public.mv_route_preferences where project_id='what-if'),'manual inclusion and a season postponement coexist');
select public.mv_route_apply(gen_random_uuid(),'route','carter','{"later":true}',0);
select public.test_assert((select count(*)=0 from public.mv_route_preferences where project_id='carter-short'),'Agent Carter series never changes the One-Shot');
select public.mv_route_apply(gen_random_uuid(),'route','consultant','{"later":true}',0);
select public.mv_route_apply(gen_random_uuid(),'route','werewolf','{"later":true}',0);
select public.mv_route_apply(gen_random_uuid(),'route','doomsday','{"later":true}',0);
select public.test_assert((select count(*)=6 from public.mv_route_preferences),'films, One-Shots, specials, future projects and series use one registry');
select public.test_denied($q$update public.mv_route_preferences set postponed=false$q$,'client cannot bypass route RPC validation');
select public.test_denied($q$delete from public.mv_route_preferences$q$,'client cannot delete route history or CAS versions');
select set_config('request.jwt.claim.sub','61000000-0000-4000-8000-000000000003',true);
select public.test_assert((select count(*)=0 from public.mv_route_preferences),'another family cannot read route preferences');
select public.mv_route_apply(gen_random_uuid(),'route','iron-man','{"later":true}',0);
select public.test_assert((select count(*)=1 and bool_and(project_id='iron-man') from public.mv_route_preferences),'another family changes only its own route');
set local role anon;
select public.test_denied($q$select * from public.mv_route_preferences$q$,'anonymous route read denied');
select public.test_denied($q$select public.mv_route_apply(gen_random_uuid(),'route','iron-man','{"later":true}',0)$q$,'anonymous route write denied');
reset role;
select public.test_assert((select entries=(select md5(coalesce(jsonb_agg(to_jsonb(t) order by family_id,project_id)::text,'')) from public.mv_entries t) from route_protected_before),'watching dates and notes unchanged');
select public.test_assert((select episodes=(select md5(coalesce(jsonb_agg(to_jsonb(t) order by family_id,project_id,season,episode)::text,'')) from public.mv_episodes t) from route_protected_before),'episodes unchanged');
select public.test_assert((select ratings=(select md5(coalesce(jsonb_agg(to_jsonb(t) order by user_id,project_id,season)::text,'')) from public.mv_ratings t) from route_protected_before),'personal and season ratings unchanged');
select public.test_assert((select impressions=(select md5(coalesce(jsonb_agg(to_jsonb(t) order by family_id,project_id,user_id)::text,'')) from public.mv_impressions t) from route_protected_before),'impressions unchanged');
select public.test_assert((select awards=(select md5(coalesce(jsonb_agg(to_jsonb(t) order by family_id,owner,achievement_id)::text,'')) from public.mv_achievements t) from route_protected_before),'earned XP, dates and trophies unchanged');
select public.test_assert((select notifications=(select count(*) from public.mv_notifications) and push_jobs=(select count(*) from mv_private.push_jobs) from route_protected_before),'route changes create no notifications or push jobs');
rollback;
