-- Fyll Services sign-up (2026-12-26). Someone who signs up on services.fyll.app sends product = 'services' in the
-- sign-up metadata. Their new business starts on the free plan like every free sign-up (Fyll Lite lock), with one
-- difference: the Fyll Services switch (featureAccess.bookings) is on, so the app opens as Fyll Services.
-- Everything else in handle_new_user is unchanged from 20261223120000_fyll_lite_lock.sql. A founder code still wins.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $function$
declare
  new_business_id text;
  invite_business_id text;
  invite_role text;
  has_founder_access boolean := false;
  -- Signed up on services.fyll.app: the free plan, with Fyll Services switched on.
  is_services_signup boolean := coalesce(new.raw_user_meta_data->>'product', '') = 'services';
begin
  if coalesce(new.raw_user_meta_data->>'account_kind', '') = 'primary' then
    insert into public.fyll_accounts (id, primary_email, name)
    values (new.id, new.email, coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)))
    on conflict (id) do nothing;
    return new;
  end if;

  if to_regclass('public.invites') is not null then
    select business_id, role
      into invite_business_id, invite_role
    from public.invites
    where lower(email) = lower(new.email)
      and expires_at > now()
    limit 1;
  end if;

  if invite_business_id is not null then
    new_business_id := invite_business_id;
  else
    new_business_id := 'biz-' || replace(new.id::text, '-', '');
  end if;

  if invite_business_id is null then
    begin
      insert into public.businesses (id, name, owner_id, created_at)
      values (
        new_business_id,
        coalesce(new.raw_user_meta_data->>'businessName', new.raw_user_meta_data->>'name', 'New Business'),
        new.id,
        now()
      )
      on conflict (id) do nothing;
    exception
      when others then
        raise notice 'Business insert failed: %', SQLERRM;
    end;

    -- A bad or missing code never blocks the sign-up: the business just starts on Lite.
    begin
      has_founder_access := public.claim_access_code_for_signup(
        new.raw_user_meta_data->>'accessCode',
        new.email,
        new.id,
        new_business_id,
        new.raw_user_meta_data->>'businessName'
      );
    exception
      when others then
        raise notice 'Access code check failed: %', SQLERRM;
        has_founder_access := false;
    end;

    if not has_founder_access then
      update public.businesses
         set data = coalesce(data, '{}'::jsonb)
           || jsonb_build_object(
                'featureAccess',
                public.fyll_lite_feature_access() || case when is_services_signup then jsonb_build_object('bookings', true) else '{}'::jsonb end,
                'appMode', 'lite',
                'fyllPlan', 'lite'
              )
       where id = new_business_id;
    end if;
  end if;

  begin
    insert into public.profiles (id, email, role, business_id, created_at, account_type)
    values (
      new.id,
      new.email,
      coalesce(invite_role, 'admin'),
      new_business_id,
      now(),
      case when invite_business_id is null then 'business_owner' else 'team_member' end
    )
    on conflict (id) do update
      set email = excluded.email,
          role = excluded.role,
          business_id = excluded.business_id,
          account_type = excluded.account_type;
  exception
    when others then
      raise notice 'Profile upsert failed: %', SQLERRM;
  end;

  if to_regclass('public.team_members') is not null then
    begin
      insert into public.team_members (user_id, email, name, role, business_id, created_at, last_login, membership_type)
      values (
        new.id,
        new.email,
        coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
        coalesce(invite_role, 'admin'),
        new_business_id,
        now(),
        now(),
        case when invite_business_id is null then 'owner' else 'team_member' end
      )
      on conflict (user_id, business_id) do nothing;
    exception
      when others then
        raise notice 'Team member insert failed: %', SQLERRM;
    end;
  end if;

  return new;
end;
$function$;
