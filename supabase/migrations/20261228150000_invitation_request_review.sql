-- Invite requests: keep the AI review (verdict, reasons, drafted reply) and the decline email that was
-- actually sent. Written by the invitation-request-review Edge Function with the service role; read by
-- the console through platform_admin_list_invitation_requests(), which now returns them too.

alter table public.invitation_requests
  add column if not exists ai_assessment jsonb,
  add column if not exists decline_subject text,
  add column if not exists decline_message text;

drop function if exists public.platform_admin_list_invitation_requests();

create function public.platform_admin_list_invitation_requests()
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
  ai_assessment jsonb,
  decline_subject text,
  decline_message text,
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
         r.status, r.resolved_at, r.resolved_by,
         r.ai_assessment, r.decline_subject, r.decline_message,
         r.created_at
  from public.invitation_requests r
  order by (r.status = 'pending') desc, r.created_at desc
  limit 300;
end;
$function$;

revoke all on function public.platform_admin_list_invitation_requests() from public, anon;
grant execute on function public.platform_admin_list_invitation_requests() to authenticated;
