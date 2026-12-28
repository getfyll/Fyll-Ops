-- Visits to the public sites (fyll.app, its free tools, and the fyll.store home page) and uses of the
-- free tools (copy, download, save), for the console's Website section and for marketing numbers.
-- Anonymous: no cookies, no IP address, no names. visitor is a random id kept in the visitor's browser
-- (localStorage) so a person counts once per day however many pages they open.
-- Written by public/landing/site-analytics.js through log_site_event(); read by platform admins through
-- platform_admin_site_traffic().

create table if not exists public.site_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  site text not null,               -- fyll.app or fyll.store
  path text not null,
  event text not null,              -- pageview | tool_use | tool_start
  tool text,                        -- refund, delivery, terms, invoice, qr, profit
  action text,                      -- copy, wa, pdf, png, svg, ...
  referrer_host text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  visitor text,
  device text                       -- mobile | desktop
);

create index if not exists site_events_created_at_idx on public.site_events (created_at desc);
create index if not exists site_events_site_event_idx on public.site_events (site, event, created_at desc);

alter table public.site_events enable row level security;

create or replace function public.log_site_event(
  site_input text,
  path_input text,
  event_input text,
  tool_input text default null,
  action_input text default null,
  referrer_input text default null,
  utm_source_input text default null,
  utm_medium_input text default null,
  utm_campaign_input text default null,
  visitor_input text default null,
  device_input text default null
)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  clean_site text := lower(regexp_replace(coalesce(site_input, ''), '^www\.', ''));
  ref_host text;
begin
  if clean_site not in ('fyll.app', 'fyll.store') then return; end if;
  if event_input not in ('pageview', 'tool_use', 'tool_start') then return; end if;

  ref_host := lower(substring(coalesce(referrer_input, '') from '^[a-z]+://([^/:?#]+)'));
  ref_host := regexp_replace(coalesce(ref_host, ''), '^www\.', '');
  if ref_host = '' or ref_host = clean_site then ref_host := null; end if;

  insert into public.site_events (site, path, event, tool, action, referrer_host, utm_source, utm_medium, utm_campaign, visitor, device)
  values (
    clean_site,
    left(coalesce(nullif(path_input, ''), '/'), 200),
    event_input,
    left(nullif(tool_input, ''), 40),
    left(nullif(action_input, ''), 40),
    left(ref_host, 120),
    left(nullif(lower(utm_source_input), ''), 80),
    left(nullif(lower(utm_medium_input), ''), 80),
    left(nullif(utm_campaign_input, ''), 120),
    left(nullif(visitor_input, ''), 64),
    case when device_input in ('mobile', 'desktop') then device_input else null end
  );
end;
$function$;

revoke all on function public.log_site_event(text, text, text, text, text, text, text, text, text, text, text) from public;
grant execute on function public.log_site_event(text, text, text, text, text, text, text, text, text, text, text) to anon, authenticated;

create or replace function public.platform_admin_site_traffic(days_input integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  days integer := greatest(1, least(coalesce(days_input, 30), 365));
  since timestamptz := date_trunc('day', now()) - make_interval(days => days - 1);
  prev_since timestamptz := since - make_interval(days => days);
  result jsonb;
begin
  if not public.is_platform_admin() then
    return jsonb_build_object('ok', false, 'error', 'Platform admin access required');
  end if;

  with views as (
    select * from public.site_events where event = 'pageview' and created_at >= prev_since
  ),
  sites as (
    select s.site,
      count(*) filter (where v.created_at >= since) as views,
      count(distinct (v.visitor, v.created_at::date)) filter (where v.created_at >= since) as visits,
      count(distinct v.visitor) filter (where v.created_at >= since) as visitors,
      count(*) filter (where v.created_at < since) as prev_views,
      count(distinct v.visitor) filter (where v.created_at < since) as prev_visitors,
      count(*) filter (where v.created_at >= since and v.device = 'mobile') as mobile_views
    from (values ('fyll.app'), ('fyll.store')) s(site)
    left join views v on v.site = s.site
    group by s.site
  ),
  daily as (
    select d::date as day, s.site,
      count(v.id) as views,
      count(distinct v.visitor) as visitors
    from generate_series(since, date_trunc('day', now()), interval '1 day') d
    cross join (values ('fyll.app'), ('fyll.store')) s(site)
    left join views v on v.site = s.site and v.created_at >= d and v.created_at < d + interval '1 day'
    group by 1, 2
  ),
  pages as (
    select site, path, count(*) as views, count(distinct visitor) as visitors
    from views where created_at >= since
    group by 1, 2 order by views desc limit 12
  ),
  sources as (
    select coalesce(utm_source, referrer_host, 'direct') as source, count(*) as views, count(distinct visitor) as visitors
    from views where created_at >= since
    group by 1 order by visitors desc, views desc limit 12
  ),
  tool_rows as (
    select t.tool,
      (select count(*) from public.site_events e where e.event = 'tool_use' and e.tool = t.tool) as uses_all,
      (select count(*) from public.site_events e where e.event = 'tool_use' and e.tool = t.tool and e.created_at >= since) as uses,
      (select count(distinct e.visitor) from public.site_events e where e.event in ('tool_use', 'tool_start') and e.tool = t.tool) as people_all,
      (select count(distinct e.visitor) from public.site_events e where e.event in ('tool_use', 'tool_start') and e.tool = t.tool and e.created_at >= since) as people,
      (select count(*) from public.site_events e where e.event = 'pageview' and e.tool = t.tool and e.created_at >= since) as views
    from (values ('refund'), ('delivery'), ('terms'), ('invoice'), ('qr'), ('profit')) t(tool)
  )
  select jsonb_build_object(
    'ok', true,
    'days', days,
    'since', since,
    'firstEventAt', (select min(created_at) from public.site_events),
    'sites', (select coalesce(jsonb_agg(to_jsonb(sites) order by site), '[]'::jsonb) from sites),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'site', site, 'views', views, 'visitors', visitors) order by day, site), '[]'::jsonb) from daily),
    'pages', (select coalesce(jsonb_agg(to_jsonb(pages)), '[]'::jsonb) from pages),
    'sources', (select coalesce(jsonb_agg(to_jsonb(sources)), '[]'::jsonb) from sources),
    'tools', (select coalesce(jsonb_agg(to_jsonb(tool_rows)), '[]'::jsonb) from tool_rows)
  ) into result;

  return result;
end;
$function$;

revoke all on function public.platform_admin_site_traffic(integer) from public, anon;
grant execute on function public.platform_admin_site_traffic(integer) to authenticated;
