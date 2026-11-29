-- 29 nov 2026: tabloul de bord dădea „canceling statement due to statement timeout”.
-- `app_stats` citea `select *` (cu props jsonb) din events și relua tabelul la fiecare EXISTS; la ~1.000+ evenimente/zi
-- a depășit cele 8 s ale PostgREST. Rescris pe agregate per (device, name) și coloane înguste; timeout propriu de 60 s.

create index if not exists events_name_device_t_idx on public.events (name, device, t);

create or replace function public.app_stats(p_since timestamptz)
returns jsonb language sql stable security definer set search_path = public set statement_timeout = '60s' as $$
with ev as (
  select device, name, t, country, source, platform
  from public.events where t >= p_since and device <> 'server-ai'
),
dn as (  -- un rând per telefon și eveniment
  select device, name, min(t) as first_t, count(*) as n from ev group by 1, 2
),
installs as (
  select distinct on (device) device, t as t0, country, source, platform
  from ev where name = 'app_install' order by device, t
),
flags as (
  select i.*,
    exists (select 1 from dn d where d.device = i.device and d.name = 'trial_start') as trial,
    exists (select 1 from dn d where d.device = i.device and d.name = 'purchase') as purchase,
    exists (select 1 from dn d where d.device = i.device and d.name in ('scan_result','glucose_logged','plate_result') and d.first_t < i.t0 + interval '1 day') as acted
  from installs i
),
funnel as (select name, count(*) as devices, sum(n) as n from dn group by name),
daily_dev as (
  select date_trunc('day', t)::date as day, name, device from ev
  where name in ('app_install','trial_start','purchase','app_open') group by 1, 2, 3
),
daily as (
  select day,
    count(*) filter (where name = 'app_install') as installs,
    count(*) filter (where name = 'trial_start') as trials,
    count(*) filter (where name = 'purchase') as purchases,
    count(*) filter (where name = 'app_open') as active
  from daily_dev group by 1 order by 1
),
by_source as (
  select coalesce(source, 'organic') as source, count(*) as installs,
    count(*) filter (where trial) as trials, count(*) filter (where purchase) as purchases
  from flags group by 1 order by 2 desc
),
by_country as (
  select coalesce(country, '?') as country, count(*) as installs, count(*) filter (where purchase) as purchases
  from flags group by 1 order by 2 desc limit 12
),
opens as (select device, t from ev where name = 'app_open'),
retention as (
  select count(*) as cohort,
    count(*) filter (where exists (select 1 from opens o where o.device = i.device and o.t >= i.t0 + interval '1 day' and o.t < i.t0 + interval '2 day')) as d1,
    count(*) filter (where exists (select 1 from opens o where o.device = i.device and o.t >= i.t0 + interval '3 day' and o.t < i.t0 + interval '4 day')) as d3,
    count(*) filter (where exists (select 1 from opens o where o.device = i.device and o.t >= i.t0 + interval '7 day' and o.t < i.t0 + interval '8 day')) as d7
  from installs i where i.t0 < now() - interval '1 day'
),
plans as (
  select coalesce(props->>'plan', '?') as plan, count(*) as n
  from public.events where t >= p_since and name = 'purchase' group by 1
)
select jsonb_build_object(
  'since', p_since,
  'installs', (select count(*) from installs),
  'first_action_day1', (select count(*) filter (where acted) from flags),
  'funnel', (select jsonb_object_agg(name, jsonb_build_object('devices', devices, 'n', n)) from funnel),
  'daily', (select jsonb_agg(to_jsonb(d)) from daily d),
  'by_source', (select jsonb_agg(to_jsonb(b)) from by_source b),
  'by_country', (select jsonb_agg(to_jsonb(c)) from by_country c),
  'retention', (select to_jsonb(r) from retention r),
  'plans', (select jsonb_object_agg(plan, n) from plans)
);
$$;

revoke all on function public.app_stats(timestamptz) from public, anon, authenticated;
grant execute on function public.app_stats(timestamptz) to service_role;
