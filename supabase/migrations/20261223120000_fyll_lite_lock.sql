-- Fyll is invite-only until launch. Anyone may sign up for free Fyll Lite (bills, orders, customers); the full product
-- (Fyll Ops, the storefront, WooCommerce) needs a founder invite code, or Fyll staff switching it on in console.fyll.app.
--
-- Before this, every new login got a business with full Fyll Ops, because the code was only checked in the app and
-- "Fyll Ops (paid)" defaults to on. The database now decides:
--   - Joining an existing business through a team invite (public.invites): unchanged.
--   - New business with a valid founder code in the sign-up (raw_user_meta_data.accessCode): full, as before. The code is
--     recorded as used here, so it can't be reused by skipping the app's own redeem call.
--   - New business without one (Get started, Google, a direct API sign-up, a business an owner adds themselves): Lite.
-- guard_business_write already stops owners changing featureAccess. It now also gives owner-created businesses the
-- Lite lock, and keeps storefrontEnabled off while Fyll Ops or Storefront is switched off, since fyll.store reads
-- storefrontEnabled and an owner can write that key.
-- Existing businesses don't change (none has Fyll Ops or Storefront switched off as of 2026-12-23).

create or replace function public.fyll_lite_feature_access()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'fyllOps', false,
    'storefront', false,
    'woocommerce', false,
    'additionalIntegrations', false,
    'bookings', false
  );
$$;

-- Checks a founder code and records it as used by this sign-up, in one step. Only the sign-up trigger calls it.
create or replace function public.claim_access_code_for_signup(
  code_input text,
  email_input text,
  user_id_input uuid,
  business_id_input text,
  business_name_input text
)
returns boolean
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  normalized_code text := public.normalize_access_code(code_input);
  normalized_email text := lower(trim(coalesce(email_input, '')));
  target_code public.access_codes%rowtype;
  usage_count integer;
begin
  if normalized_code = '' or normalized_email = '' then
    return false;
  end if;

  select * into target_code
  from public.access_codes
  where code_hash = encode(extensions.digest(normalized_code, 'sha256'), 'hex')
  for update;

  if not found or not target_code.is_active then
    return false;
  end if;
  if target_code.expires_at is not null and target_code.expires_at <= now() then
    return false;
  end if;

  if exists (
    select 1 from public.access_code_redemptions r
    where r.access_code_id = target_code.id and lower(r.email) = normalized_email
  ) then
    return true;
  end if;

  select count(*) into usage_count from public.access_code_redemptions r where r.access_code_id = target_code.id;
  if target_code.max_uses is not null and usage_count >= target_code.max_uses then
    return false;
  end if;

  insert into public.access_code_redemptions (access_code_id, email, business_name, business_id, redeemed_by_user_id)
  values (target_code.id, normalized_email, nullif(trim(coalesce(business_name_input, '')), ''), business_id_input, user_id_input);
  return true;
end;
$$;

revoke all on function public.claim_access_code_for_signup(text, text, uuid, text, text) from public, anon, authenticated;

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
           || jsonb_build_object('featureAccess', public.fyll_lite_feature_access(), 'appMode', 'lite', 'fyllPlan', 'lite')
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

create or replace function public.guard_business_write()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare
  protected_key text;
  before_data jsonb := '{}'::jsonb;
begin
  if not public.is_direct_client() then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    new.id := old.id;
    new.owner_id := old.owner_id;
    new.created_at := old.created_at;
    new.invite_limit_total := old.invite_limit_total;
    before_data := coalesce(old.data, '{}'::jsonb);
  end if;

  if new.data is null and before_data = '{}'::jsonb and tg_op = 'UPDATE' then
    return new;
  end if;
  new.data := coalesce(new.data, '{}'::jsonb);
  foreach protected_key in array array['featureAccess', 'disabled', 'disabledReason', 'disabledAt', 'disabledBy'] loop
    if before_data ? protected_key then
      new.data := jsonb_set(new.data, array[protected_key], before_data->protected_key, true);
    else
      new.data := new.data - protected_key;
    end if;
  end loop;

  -- A business an owner creates themselves starts on Lite; Fyll staff switch it up in the console.
  if tg_op = 'INSERT' and not public.is_platform_admin() then
    new.data := new.data || jsonb_build_object('featureAccess', public.fyll_lite_feature_access(), 'appMode', 'lite', 'fyllPlan', 'lite');
  end if;

  -- No storefront while Fyll Ops or Storefront is switched off for this business.
  if coalesce((new.data->'featureAccess'->>'fyllOps')::boolean, true) = false
     or coalesce((new.data->'featureAccess'->>'storefront')::boolean, true) = false then
    new.data := jsonb_set(new.data, '{storefrontEnabled}', 'false'::jsonb, true);
  end if;

  return new;
end;
$function$;
