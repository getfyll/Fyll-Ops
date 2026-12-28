-- The console (Requests tab) lists the public "Request an invitation" form submissions and lets a
-- platform admin mark each one invited or declined. The table stays closed to direct reads (RLS on,
-- no policies); these two security definer functions are the only way in, and both check
-- is_platform_admin().

alter table public.invitation_requests
  add column if not exists resolved_at timestamptz,
  add column if not exists resolved_by text;

create or replace function public.platform_admin_list_invitation_requests()
returns table(
  id uuid,
  full_name text,
  email text,
  business_name text,
  message text,
  refund_policy boolean,
  return_policy boolean,
  delivery_policy boolean,
  instagram_handle text,
  tiktok_handle text,
  status text,
  resolved_at timestamptz,
  resolved_by text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  if not public.is_platform_admin() then
    raise exception 'Platform admin access required';
  end if;

  return query
  select r.id, r.full_name, r.email, r.business_name, r.message,
         r.refund_policy, r.return_policy, r.delivery_policy,
         r.instagram_handle, r.tiktok_handle,
         r.status, r.resolved_at, r.resolved_by, r.created_at
  from public.invitation_requests r
  order by (r.status = 'pending') desc, r.created_at desc
  limit 300;
end;
$function$;

create or replace function public.platform_admin_set_invitation_request_status(
  request_id_input uuid,
  status_input text
)
returns boolean
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  admin_email text;
begin
  if not public.is_platform_admin() then
    raise exception 'Platform admin access required';
  end if;

  if status_input not in ('pending', 'invited', 'declined') then
    raise exception 'Status must be pending, invited or declined';
  end if;

  select u.email into admin_email from auth.users u where u.id = auth.uid();

  update public.invitation_requests
  set status = status_input,
      resolved_at = case when status_input = 'pending' then null else now() end,
      resolved_by = case when status_input = 'pending' then null else admin_email end
  where id = request_id_input;

  return found;
end;
$function$;

revoke all on function public.platform_admin_list_invitation_requests() from public, anon;
revoke all on function public.platform_admin_set_invitation_request_status(uuid, text) from public, anon;
grant execute on function public.platform_admin_list_invitation_requests() to authenticated;
grant execute on function public.platform_admin_set_invitation_request_status(uuid, text) to authenticated;
