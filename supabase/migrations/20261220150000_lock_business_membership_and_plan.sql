-- Closes three gaps, without changing what the apps can normally do:
--   1. A signed-in user could point their own profile at any business, or change their own role.
--   2. Any team member could change roles, add or remove people, and write invites.
--   3. Any team member could delete the business, or change its paid switch (featureAccess).
--
-- The triggers only limit direct app requests (roles anon/authenticated). Security definer functions (sign-up, console,
-- platform admin) and the service role run as other roles and are unaffected.

create or replace function public.is_direct_client()
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$ select current_user in ('anon', 'authenticated') $$;

-- The caller's real role in a business: their team row, or admin if they own the business. Null when neither.
create or replace function public.my_business_role(target_business_id text)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select lower(tm.role) from public.team_members tm
      where tm.user_id = auth.uid() and tm.business_id = target_business_id limit 1),
    (select 'admin' from public.businesses b
      where b.id = target_business_id and b.owner_id = auth.uid()::text limit 1)
  )
$$;
revoke all on function public.my_business_role(text) from public;
grant execute on function public.my_business_role(text) to anon, authenticated, service_role;

-- 1. Profiles -------------------------------------------------------------------------------------------------------
create or replace function public.guard_profile_write()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  real_role text;
begin
  if not public.is_direct_client() then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    new.id := old.id;
    new.owner_id := old.owner_id;
    new.account_type := old.account_type;
    if new.business_id is not distinct from old.business_id and new.role is not distinct from old.role then
      return new;
    end if;
  end if;

  if new.business_id is null then
    -- Belonging to no business is always allowed, but it never carries a new role.
    if tg_op = 'UPDATE' then
      new.role := old.role;
    end if;
    return new;
  end if;

  real_role := public.my_business_role(new.business_id);
  if real_role is null then
    raise exception 'You are not a member of that business.' using errcode = '42501';
  end if;
  new.role := real_role;
  return new;
end;
$$;

drop trigger if exists guard_profile_write on public.profiles;
create trigger guard_profile_write before insert or update on public.profiles
  for each row execute function public.guard_profile_write();

-- 2. Team members ---------------------------------------------------------------------------------------------------
drop policy if exists team_members_insert_own_business on public.team_members;
create policy team_members_insert_own_business on public.team_members for insert
  with check (business_id = public.get_user_business_id() and public.my_business_role(business_id) = 'admin');

drop policy if exists team_members_update_own_business on public.team_members;
create policy team_members_update_own_business on public.team_members for update
  using (business_id = public.get_user_business_id()
    and (user_id = auth.uid() or public.my_business_role(business_id) = 'admin'))
  with check (business_id = public.get_user_business_id());

drop policy if exists team_members_delete_own_business on public.team_members;
create policy team_members_delete_own_business on public.team_members for delete
  using (business_id = public.get_user_business_id() and public.my_business_role(business_id) = 'admin');

create or replace function public.guard_team_member_write()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if not public.is_direct_client() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.membership_type = 'owner' and not exists (
      select 1 from public.businesses b where b.id = new.business_id and b.owner_id = new.user_id::text
    ) then
      new.membership_type := 'team_member';
    end if;
    return new;
  end if;

  if new.user_id is distinct from old.user_id or new.business_id is distinct from old.business_id then
    raise exception 'A team member cannot be moved.' using errcode = '42501';
  end if;
  new.membership_type := old.membership_type;
  if new.role is distinct from old.role and public.my_business_role(old.business_id) is distinct from 'admin' then
    raise exception 'Only an admin can change roles.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_team_member_write on public.team_members;
create trigger guard_team_member_write before insert or update on public.team_members
  for each row execute function public.guard_team_member_write();

-- Profiles follow the team list, so a new role applies everywhere and a removed person really loses access.
create or replace function public.sync_profile_with_team()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  next_business text;
  next_role text;
begin
  if tg_op = 'UPDATE' then
    update public.profiles set role = lower(new.role)
      where id = new.user_id and business_id = new.business_id and role is distinct from lower(new.role);
    return null;
  end if;

  select tm.business_id, lower(tm.role) into next_business, next_role
    from public.team_members tm where tm.user_id = old.user_id order by tm.created_at limit 1;
  update public.profiles set business_id = next_business, role = coalesce(next_role, role)
    where id = old.user_id and business_id = old.business_id;
  return null;
end;
$$;
revoke all on function public.sync_profile_with_team() from public, anon, authenticated;

drop trigger if exists sync_profile_role on public.team_members;
create trigger sync_profile_role after update of role on public.team_members
  for each row when (old.role is distinct from new.role) execute function public.sync_profile_with_team();

drop trigger if exists sync_profile_removed on public.team_members;
create trigger sync_profile_removed after delete on public.team_members
  for each row execute function public.sync_profile_with_team();

-- Invites: admins manage them. The invited person may only mark their own as joined.
drop policy if exists invites_insert_own_business on public.invites;
create policy invites_insert_own_business on public.invites for insert
  with check (business_id = public.get_user_business_id() and public.my_business_role(business_id) = 'admin');

drop policy if exists invites_delete_own_business on public.invites;
create policy invites_delete_own_business on public.invites for delete
  using (business_id = public.get_user_business_id() and public.my_business_role(business_id) = 'admin');

drop policy if exists invites_update_own_business on public.invites;
create policy invites_update_own_business on public.invites for update
  using (business_id = public.get_user_business_id()
    and (public.my_business_role(business_id) = 'admin' or lower(email) = lower(coalesce(auth.email(), ''))))
  with check (business_id = public.get_user_business_id());

create or replace function public.guard_invite_write()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  wanted public.invites%rowtype;
begin
  if not public.is_direct_client() or public.my_business_role(old.business_id) = 'admin' then
    return new;
  end if;
  if new.status is distinct from 'joined' then
    raise exception 'Only an admin can change invites.' using errcode = '42501';
  end if;
  wanted := new;
  new := old;
  new.status := 'joined';
  new.joined_at := wanted.joined_at;
  new.joined_user_id := auth.uid();
  return new;
end;
$$;

drop trigger if exists guard_invite_write on public.invites;
create trigger guard_invite_write before update on public.invites
  for each row execute function public.guard_invite_write();

-- 3. Businesses -----------------------------------------------------------------------------------------------------
-- No app deletes a business directly; account deletion uses the service role.
drop policy if exists businesses_delete_v2 on public.businesses;

-- Fyll-only values are quietly kept as they were, because the apps save the whole settings record at once.
create or replace function public.guard_business_write()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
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

  if new.data is null and before_data = '{}'::jsonb then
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
  return new;
end;
$$;

drop trigger if exists guard_business_write on public.businesses;
create trigger guard_business_write before insert or update on public.businesses
  for each row execute function public.guard_business_write();
