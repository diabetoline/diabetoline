-- 30 nov 2026 (Alex: „ar fi trebuit să am multe abonamente, am doar unul”): ce fac oamenii DUPĂ ziua 5 a probei.
-- Calculat în SQL, pentru că /api/journeys nu poate citi toate evenimentele (limita de sub-cereri a Cloudflare Workers).
create or replace function public.app_after_trial(p_days int default 14)
returns jsonb language sql stable security definer set search_path = public set statement_timeout = '60s' as $$
with inst as (
  select distinct on (device) device, t as t0, build, country, platform
  from public.events
  where name = 'app_install' and t >= now() - make_interval(days => p_days) and t < now() - interval '6 days' and device <> 'server-ai'
  order by device, t
),
late as (  -- evenimentele fiecărui telefon de după ziua 5
  select e.device, e.name, e.props, e.t
  from public.events e join inst i on i.device = e.device
  where e.t >= i.t0 + interval '5 days'
),
per as (
  select i.device, i.build, i.country, i.platform,
    exists (select 1 from late l where l.device = i.device) as opened,
    exists (select 1 from late l where l.device = i.device and l.name = 'paywall_view') as paywall,
    exists (select 1 from late l where l.device = i.device and l.name = 'paywall_view' and (l.props->>'locked') = 'true') as paywall_locked,
    exists (select 1 from late l where l.device = i.device and l.name = 'stay_free') as stay_free,
    exists (select 1 from late l where l.device = i.device and l.name = 'pay_fail') as pay_fail,
    exists (select 1 from late l where l.device = i.device and l.name = 'purchase') as purchase,
    exists (select 1 from late l where l.device = i.device and l.name = 'scan_result') as scanned,
    exists (select 1 from public.events e where e.device = i.device and e.name = 'trial_start') as trial,
    exists (select 1 from public.events e where e.device = i.device and e.name = 'pay_prices' and (e.props->>'ok') = 'true') as billing
  from inst i
),
gated as (select coalesce(props->>'from', '?') as f, count(*) as n from late where name = 'paywall_view' group by 1),
by_build as (select coalesce(build, '?') as build, count(*) as n, count(*) filter (where opened) as opened, count(*) filter (where billing) as billing, count(*) filter (where paywall) as paywall from per group by 1 order by 2 desc),
by_country as (select coalesce(country, '?') as country, count(*) as n, count(*) filter (where opened) as opened, count(*) filter (where paywall) as paywall, count(*) filter (where purchase) as purchase from per group by 1 order by 2 desc limit 10)
select jsonb_build_object(
  'cohort', (select count(*) from per),
  'trial', (select count(*) filter (where trial) from per),
  'billing_ok', (select count(*) filter (where billing) from per),
  'opened_after_day5', (select count(*) filter (where opened) from per),
  'paywall', (select count(*) filter (where paywall) from per),
  'paywall_locked', (select count(*) filter (where paywall_locked) from per),
  'stay_free', (select count(*) filter (where stay_free) from per),
  'pay_fail', (select count(*) filter (where pay_fail) from per),
  'purchase', (select count(*) filter (where purchase) from per),
  'scanned_after', (select count(*) filter (where scanned) from per),
  'gated_from', (select jsonb_object_agg(f, n) from gated),
  'by_build', (select jsonb_agg(to_jsonb(b)) from by_build b),
  'by_country', (select jsonb_agg(to_jsonb(c)) from by_country c)
);
$$;
revoke all on function public.app_after_trial(int) from public, anon, authenticated;
grant execute on function public.app_after_trial(int) to service_role;
