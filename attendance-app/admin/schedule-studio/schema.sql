-- 우봉라이프 일정 스튜디오 v1
-- 전제: public.users, workplaces, is_active_admin(), require_active_employee_session(text)
-- 기존 실제 attendance 기록은 수정하지 않습니다.
begin;

create table if not exists public.schedule_studio_profiles (
  employee_id uuid primary key references public.users(id) on delete cascade,
  revision bigint not null default 1 check (revision > 0),
  profile jsonb not null,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
create table if not exists public.schedule_studio_history (
  id bigint generated always as identity primary key,
  employee_id uuid not null,
  revision bigint not null,
  before_profile jsonb,
  after_profile jsonb not null,
  changed_by uuid,
  changed_at timestamptz not null default now()
);
alter table public.schedule_studio_profiles enable row level security;
alter table public.schedule_studio_history enable row level security;
revoke all on public.schedule_studio_profiles, public.schedule_studio_history from anon, authenticated;
grant select on public.schedule_studio_profiles, public.schedule_studio_history to authenticated;
drop policy if exists schedule_studio_admin_read on public.schedule_studio_profiles;
create policy schedule_studio_admin_read on public.schedule_studio_profiles for select to authenticated using (public.is_active_admin() is true);
drop policy if exists schedule_studio_history_admin_read on public.schedule_studio_history;
create policy schedule_studio_history_admin_read on public.schedule_studio_history for select to authenticated using (public.is_active_admin() is true);

-- 날짜에 대응하는 유효 일정. 개별 일정 > 반복 규칙.
create or replace function public.schedule_studio_effective_day(p_profile jsonb, p_date date)
returns jsonb language plpgsql immutable set search_path = public, pg_temp as $$
declare r jsonb; s jsonb; shift_id text; n integer; key text := to_char(p_date,'YYYY-MM-DD');
begin
  if (p_profile->'days') ? key then return p_profile->'days'->key; end if;
  r := p_profile->'rule';
  if r is null or r = 'null'::jsonb then return null; end if;
  if p_date < (r->>'from')::date or (r->>'to' is not null and p_date > (r->>'to')::date) then return null; end if;
  if r->>'mode' = 'weekly' then
    if (r->'weekdays') @> jsonb_build_array(extract(dow from p_date)::integer) then shift_id := r->>'shift';
    elsif r->>'other' = 'off' then shift_id := 'off'; else return null; end if;
  elsif r->>'mode' = 'cycle' then
    n := jsonb_array_length(r->'sequence');
    if n = 0 or p_date < (r->>'anchor')::date then return null; end if;
    shift_id := r->'sequence'->>((p_date-(r->>'anchor')::date)%n);
  else return null; end if;
  select value into s from jsonb_array_elements(p_profile->'shifts') where value->>'id'=shift_id limit 1;
  if s is null then return null; end if;
  if s->>'kind'='off' then return jsonb_build_object('date',key,'kind','off','label','휴무','place','','start','','end','','nextDay',false,'memo',''); end if;
  return jsonb_build_object('date',key,'kind','work','label',s->>'name','place',r->>'place','start',s->>'start','end',s->>'end','nextDay',coalesce((s->>'nextDay')::boolean,false),'memo','');
end $$;
revoke all on function public.schedule_studio_effective_day(jsonb,date) from public,anon,authenticated;

create or replace function public.schedule_studio_assert_day(p_row jsonb)
returns void language plpgsql set search_path=public,pg_temp as $$
declare duration integer;
begin
  if p_row is null then return; end if;
  if coalesce(p_row->>'date','') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'SCHEDULE_DATE_REQUIRED'; end if;
  perform (p_row->>'date')::date;
  if p_row->>'kind'='off' then return; end if;
  if (p_row->>'kind') is distinct from 'work' then raise exception 'SCHEDULE_KIND_REQUIRED'; end if;
  if nullif(trim(p_row->>'label'),'') is null or length(p_row->>'label')>100 then raise exception 'SCHEDULE_LABEL_REQUIRED'; end if;
  if not exists(select 1 from public.workplaces w where w.id::text=p_row->>'place' and w.is_active is true) then raise exception 'SCHEDULE_WORKPLACE_NOT_ACTIVE'; end if;
  if coalesce(p_row->>'start','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(p_row->>'end','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'SCHEDULE_TIME_INVALID'; end if;
  if jsonb_typeof(p_row->'nextDay') is distinct from 'boolean' then raise exception 'SCHEDULE_NEXT_DAY_INVALID'; end if;
  duration:=extract(epoch from ((p_row->>'end')::time-(p_row->>'start')::time))/60 + case when (p_row->>'nextDay')::boolean then 1440 else 0 end;
  if duration<=0 or duration>1440 then raise exception 'SCHEDULE_DURATION_INVALID'; end if;
  if length(coalesce(p_row->>'memo',''))>500 then raise exception 'SCHEDULE_MEMO_TOO_LONG'; end if;
end $$;
revoke all on function public.schedule_studio_assert_day(jsonb) from public,anon,authenticated;

create or replace function public.admin_schedule_studio_load(p_employee_id uuid)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare result jsonb;
begin
  if public.is_active_admin() is not true then raise exception 'ADMIN_ONLY'; end if;
  select jsonb_build_object('revision',revision,'profile',profile) into result from public.schedule_studio_profiles where employee_id=p_employee_id;
  return coalesce(result,jsonb_build_object('revision',0,'profile',null));
end $$;

create or replace function public.admin_schedule_studio_save(p_employee_id uuid,p_expected_revision bigint,p_profile jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare old_row public.schedule_studio_profiles%rowtype; next_revision bigint; r jsonb; s jsonb; rule_only jsonb; entry record; day date; a jsonb; b jsonb; duration_end timestamptz; duration_start timestamptz; check_dates date[] := array[]::date[];
begin
  if public.is_active_admin() is not true then raise exception 'ADMIN_ONLY'; end if;
  if p_expected_revision is null or p_expected_revision<0 then raise exception 'REVISION_REQUIRED'; end if;
  -- 같은 직원의 저장 요청을 직렬화합니다.
  perform 1 from public.users where id=p_employee_id and status='active' for update;
  if not found then raise exception 'EMPLOYEE_NOT_ACTIVE'; end if;
  select * into old_row from public.schedule_studio_profiles where employee_id=p_employee_id for update;
  if coalesce(old_row.revision,0)<>p_expected_revision then raise exception 'SCHEDULE_STUDIO_CONFLICT'; end if;
  if p_profile is null or octet_length(p_profile::text)>2000000 or p_profile->>'schemaVersion' is distinct from '1' or jsonb_typeof(p_profile->'days') is distinct from 'object' or jsonb_typeof(p_profile->'shifts') is distinct from 'array' then raise exception 'SCHEDULE_PROFILE_INVALID'; end if;
  if p_profile - array['schemaVersion','shifts','rule','days','revision'] <> '{}'::jsonb then raise exception 'SCHEDULE_UNKNOWN_FIELDS'; end if;
  if jsonb_array_length(p_profile->'shifts') not between 1 and 40 or (select count(*) from jsonb_object_keys(p_profile->'days'))>10000 then raise exception 'SCHEDULE_PROFILE_TOO_LARGE'; end if;
  if exists(select 1 from jsonb_array_elements(p_profile->'shifts') group by value->>'id' having count(*)>1) then raise exception 'DUPLICATE_SHIFT'; end if;
  if not exists(select 1 from jsonb_array_elements(p_profile->'shifts') where value->>'id'='off' and value->>'kind'='off') then raise exception 'OFF_SHIFT_REQUIRED'; end if;
  for s in select value from jsonb_array_elements(p_profile->'shifts') loop
    if coalesce(s->>'id','') !~ '^[-a-zA-Z0-9_]{1,60}$' or nullif(trim(s->>'name'),'') is null or length(s->>'name')>50 or jsonb_typeof(s->'aliases') is distinct from 'array' then raise exception 'SHIFT_INVALID'; end if;
    if jsonb_array_length(s->'aliases')>50 or exists(select 1 from jsonb_array_elements(s->'aliases') where jsonb_typeof(value)<>'string' or length(value#>>'{}')>100) then raise exception 'SHIFT_ALIASES_INVALID'; end if;
    if s->>'kind' is distinct from 'off' then
      if coalesce(s->>'start','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(s->>'end','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or jsonb_typeof(s->'nextDay') is distinct from 'boolean' then raise exception 'SHIFT_TIME_INVALID'; end if;
      if (extract(epoch from ((s->>'end')::time-(s->>'start')::time))/60 + case when (s->>'nextDay')::boolean then 1440 else 0 end) not between 1 and 1440 then raise exception 'SHIFT_DURATION_INVALID'; end if;
    end if;
  end loop;
  for entry in select key,value from jsonb_each(p_profile->'days') loop
    if entry.key is distinct from entry.value->>'date' then raise exception 'SCHEDULE_DATE_MISMATCH'; end if;
    perform public.schedule_studio_assert_day(entry.value);
    check_dates:=array_append(check_dates,entry.key::date);check_dates:=array_append(check_dates,entry.key::date-1);
  end loop;
  r:=p_profile->'rule';
  if r is not null and r<>'null'::jsonb then
    if nullif(r->>'from','') is null then raise exception 'RULE_START_REQUIRED'; end if;
    day:=(r->>'from')::date;
    if r->>'to' is not null and (r->>'to')::date<day then raise exception 'RULE_RANGE_INVALID'; end if;
    if r->>'mode'='weekly' then
      if jsonb_typeof(r->'weekdays') is distinct from 'array' or jsonb_array_length(r->'weekdays') not between 1 and 7 then raise exception 'RULE_WEEKDAYS_INVALID'; end if;
      if exists(select 1 from jsonb_array_elements_text(r->'weekdays') where value !~ '^[0-6]$') or coalesce(r->>'other','') not in ('off','keep') then raise exception 'RULE_WEEKDAYS_INVALID'; end if;
      if not exists(select 1 from jsonb_array_elements(p_profile->'shifts') where value->>'id'=r->>'shift') then raise exception 'RULE_SHIFT_INVALID'; end if;
    elsif r->>'mode'='cycle' then
      if jsonb_typeof(r->'sequence') is distinct from 'array' or jsonb_array_length(r->'sequence') not between 1 and 62 or nullif(r->>'anchor','') is null or (r->>'anchor')::date>day then raise exception 'RULE_CYCLE_INVALID'; end if;
      if exists(select 1 from jsonb_array_elements_text(r->'sequence') q where not exists(select 1 from jsonb_array_elements(p_profile->'shifts') s where s.value->>'id'=q.value)) then raise exception 'RULE_SHIFT_INVALID'; end if;
    else raise exception 'RULE_MODE_INVALID'; end if;
    rule_only:=jsonb_set(p_profile,'{days}','{}'::jsonb);
    for entry in select generate_series(0,125) as n loop
      check_dates:=array_append(check_dates,day+entry.n);
      -- 개별 일정으로 초기 구간이 가려져도 반복 규칙 자체의 겹침을 검사합니다.
      a:=public.schedule_studio_effective_day(rule_only,day+entry.n);
      b:=public.schedule_studio_effective_day(rule_only,day+entry.n+1);
      perform public.schedule_studio_assert_day(a);perform public.schedule_studio_assert_day(b);
      if a->>'kind'='work' and b->>'kind'='work' and (a->>'nextDay')::boolean and (a->>'end')::time>(b->>'start')::time then raise exception 'SCHEDULE_RULE_OVERLAP'; end if;
    end loop;
    check_dates:=array_append(check_dates,day-1);
    if r->>'to' is not null then check_dates:=array_append(check_dates,(r->>'to')::date); end if;
  end if;
  for day in select distinct unnest(check_dates) loop
    a:=public.schedule_studio_effective_day(p_profile,day);b:=public.schedule_studio_effective_day(p_profile,day+1);
    perform public.schedule_studio_assert_day(a);perform public.schedule_studio_assert_day(b);
    if a->>'kind'='work' and b->>'kind'='work' then
      duration_end:=((day+(a->>'end')::time)+case when (a->>'nextDay')::boolean then interval '1 day' else interval '0 day' end) at time zone 'Asia/Seoul';
      duration_start:=((day+1)+(b->>'start')::time) at time zone 'Asia/Seoul';
      if duration_end>duration_start then raise exception 'SCHEDULE_OVERLAP: %',day; end if;
    end if;
  end loop;
  next_revision:=coalesce(old_row.revision,0)+1;
  p_profile:=p_profile-'revision';
  insert into public.schedule_studio_profiles(employee_id,revision,profile,updated_by) values(p_employee_id,next_revision,p_profile,auth.uid())
  on conflict(employee_id) do update set revision=excluded.revision,profile=excluded.profile,updated_by=excluded.updated_by,updated_at=now();
  insert into public.schedule_studio_history(employee_id,revision,before_profile,after_profile,changed_by) values(p_employee_id,next_revision,old_row.profile,p_profile,auth.uid());
  return jsonb_build_object('revision',next_revision);
end $$;
revoke all on function public.admin_schedule_studio_load(uuid),public.admin_schedule_studio_save(uuid,bigint,jsonb) from public,anon;
grant execute on function public.admin_schedule_studio_load(uuid),public.admin_schedule_studio_save(uuid,bigint,jsonb) to authenticated;

create or replace function public.get_my_schedule_studio_month(p_session_token text,p_month date)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare uid uuid; p jsonb; d date; output jsonb:='[]'::jsonb; row_data jsonb;
begin
  uid:=public.require_active_employee_session(p_session_token);
  if p_month is null then raise exception 'MONTH_REQUIRED'; end if;
  select profile into p from public.schedule_studio_profiles where employee_id=uid;
  if p is null then return output; end if;
  for d in select generate_series(date_trunc('month',p_month)::date,(date_trunc('month',p_month)+interval '1 month - 1 day')::date,interval '1 day')::date loop
    row_data:=public.schedule_studio_effective_day(p,d);
    if row_data is not null then output:=output||jsonb_build_array(row_data-'memo'); end if;
  end loop;return output;
end $$;
revoke all on function public.get_my_schedule_studio_month(text,date) from public;
grant execute on function public.get_my_schedule_studio_month(text,date) to anon,authenticated;
commit;
