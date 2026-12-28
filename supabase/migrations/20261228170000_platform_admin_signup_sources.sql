-- console.fyll.app → Onboarding: how each business joined Fyll and where it came from.
--   method: console_invite (a founder invite made in the console), business_invite (another business's
--   owner invited them), free_signup (the Get started page, Fyll Lite), services_signup
--   (services.fyll.app), app (signed up in the phone app), unknown (joined before this was recorded).
--   attribution: businesses.data.signupAttribution, saved by the app at signup
--   (src/lib/signup-attribution.ts): first visit's site, page, referrer and utm tags.
-- Platform admins only.

create or replace function public.platform_admin_signup_sources()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  result jsonb;
begin
  if not public.is_platform_admin() then
    return jsonb_build_object('ok', false, 'error', 'Platform admin access required');
  end if;

  select coalesce(jsonb_agg(row_data order by created_at desc), '[]'::jsonb)
  into result
  from (
    select
      b.created_at,
      jsonb_build_object(
        'id', b.id,
        'method', case
          when inv.id is not null and inv.business_id is null then 'console_invite'
          when inv.id is not null then 'business_invite'
          when b.data->'signupAttribution'->>'method' = 'invite' then 'console_invite'
          when b.data->'signupAttribution'->>'method' in ('free_signup', 'services_signup', 'app') then b.data->'signupAttribution'->>'method'
          when b.data->>'signupSource' = 'get-started' then 'free_signup'
          else 'unknown'
        end,
        'invitedBy', case
          when inv.id is null then null
          when inv.business_id is null then 'Fyll (console)'
          else coalesce(nullif(trim(coalesce(inviter.data->>'businessName', '')), ''), inviter.name, inv.inviter_name)
        end,
        'inviterPerson', inv.inviter_name,
        'attribution', b.data->'signupAttribution'
      ) as row_data
    from public.businesses b
    left join lateral (
      select f.id, f.business_id, f.inviter_name
      from public.founder_referral_invites f
      where f.joined_business_id = b.id
      order by f.joined_at desc nulls last
      limit 1
    ) inv on true
    left join public.businesses inviter on inviter.id = inv.business_id
  ) rows;

  return jsonb_build_object('ok', true, 'businesses', result);
end;
$function$;

revoke all on function public.platform_admin_signup_sources() from public, anon;
grant execute on function public.platform_admin_signup_sources() to authenticated;
