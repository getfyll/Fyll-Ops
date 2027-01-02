-- Request an invitation now screens first: only businesses that say they are selling, have refund,
-- return and delivery policies, and an Instagram or TikTok page reach the form. On the form they share
-- each policy as a link, pasted text, or an uploaded file, so the Fyll team (and the AI check) can read it.
--
-- policy_evidence: { "refund": {"kind":"link|text|file|same_as_refund","value":"...","name":"file name"},
--                    "return": {...}, "delivery": {...} }
-- For kind "file", value is the path in the private invitation-request-files bucket.

alter table public.invitation_requests
  add column if not exists already_selling boolean,
  add column if not exists policy_evidence jsonb;

-- Private bucket: anyone filling in the form can upload (they have no account yet); only platform
-- admins can read. Uploads go under requests/.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'invitation-request-files', 'invitation-request-files', false, 10485760,
  array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/gif',
        'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain']
)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists storage_invitation_request_files_insert on storage.objects;
create policy storage_invitation_request_files_insert on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'invitation-request-files' and (storage.foldername(name))[1] = 'requests');

drop policy if exists storage_invitation_request_files_admin_read on storage.objects;
create policy storage_invitation_request_files_admin_read on storage.objects
  for select to authenticated
  using (bucket_id = 'invitation-request-files' and public.is_platform_admin());

-- New signature: the two extra arguments default to null, so older callers keep working.
drop function if exists public.submit_invitation_request(text, text, text, text, boolean, boolean, boolean, text, text);

create or replace function public.submit_invitation_request(
  full_name_input text,
  email_input text,
  business_name_input text,
  message_input text,
  refund_policy_input boolean,
  return_policy_input boolean,
  delivery_policy_input boolean,
  instagram_handle_input text default null,
  tiktok_handle_input text default null,
  already_selling_input boolean default null,
  policy_evidence_input jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  new_id uuid;
begin
  if coalesce(trim(full_name_input), '') = '' then
    raise exception 'Full name is required';
  end if;

  if coalesce(trim(email_input), '') = '' or position('@' in email_input) = 0 then
    raise exception 'A valid email is required';
  end if;

  if coalesce(trim(business_name_input), '') = '' then
    raise exception 'Business name is required';
  end if;

  if coalesce(trim(message_input), '') = '' then
    raise exception 'A message is required';
  end if;

  if refund_policy_input is null or return_policy_input is null or delivery_policy_input is null then
    raise exception 'Refund, return, and delivery policy answers are required';
  end if;

  if policy_evidence_input is not null
     and (jsonb_typeof(policy_evidence_input) <> 'object' or length(policy_evidence_input::text) > 60000) then
    raise exception 'Those policies are too long. Try a link or a file instead.';
  end if;

  insert into public.invitation_requests (
    full_name, email, business_name, message,
    refund_policy, return_policy, delivery_policy, instagram_handle, tiktok_handle,
    already_selling, policy_evidence
  )
  values (
    trim(full_name_input),
    lower(trim(email_input)),
    trim(business_name_input),
    trim(message_input),
    refund_policy_input,
    return_policy_input,
    delivery_policy_input,
    nullif(trim(instagram_handle_input), ''),
    nullif(trim(tiktok_handle_input), ''),
    already_selling_input,
    policy_evidence_input
  )
  returning id into new_id;

  return new_id;
end;
$function$;

grant execute on function public.submit_invitation_request(text, text, text, text, boolean, boolean, boolean, text, text, boolean, jsonb) to anon, authenticated;

-- The console list also returns the new fields.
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
  already_selling boolean,
  policy_evidence jsonb,
  status text,
  resolved_at timestamptz,
  resolved_by text,
  ai_assessment jsonb,
  decline_subject text,
  decline_message text,
  has_account boolean,
  invite_email_sent_at timestamptz,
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
         r.already_selling, r.policy_evidence,
         r.status, r.resolved_at, r.resolved_by,
         r.ai_assessment, r.decline_subject, r.decline_message,
         exists (select 1 from public.profiles p where lower(p.email) = lower(r.email)) as has_account,
         r.invite_email_sent_at,
         r.created_at
  from public.invitation_requests r
  order by (r.status = 'pending') desc, r.created_at desc
  limit 300;
end;
$function$;

revoke all on function public.platform_admin_list_invitation_requests() from public, anon;
grant execute on function public.platform_admin_list_invitation_requests() to authenticated;
