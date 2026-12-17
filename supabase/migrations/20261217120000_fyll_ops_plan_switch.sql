-- Fyll Ops is the paid plan. Off keeps a business on free Fyll Lite. Same function as before, with one more switch;
-- it defaults to on, so no existing business changes.
create or replace function public.platform_admin_update_business_feature_access(
  business_id_input text,
  feature_access_input jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  normalized_business_id text := trim(coalesce(business_id_input, ''));
  normalized_feature_access jsonb;
  current_feature_access jsonb;
begin
  if not public.is_platform_admin() then
    raise exception 'Platform admin access required';
  end if;

  normalized_feature_access := jsonb_build_object(
    'fyllOps', coalesce((feature_access_input->>'fyllOps')::boolean, true),
    'storefront', coalesce((feature_access_input->>'storefront')::boolean, true),
    'socialCheckout', coalesce((feature_access_input->>'socialCheckout')::boolean, true),
    'threads', coalesce((feature_access_input->>'threads')::boolean, true),
    'cases', coalesce((feature_access_input->>'cases')::boolean, true),
    'teamMembers', coalesce((feature_access_input->>'teamMembers')::boolean, true),
    'tasks', coalesce((feature_access_input->>'tasks')::boolean, true),
    'finance', coalesce((feature_access_input->>'finance')::boolean, true),
    'insights', coalesce((feature_access_input->>'insights')::boolean, true),
    'delivery', coalesce((feature_access_input->>'delivery')::boolean, true),
    'returns', coalesce((feature_access_input->>'returns')::boolean, true),
    'announcements', coalesce((feature_access_input->>'announcements')::boolean, true),
    'orderAutomation', coalesce((feature_access_input->>'orderAutomation')::boolean, true),
    'additionalIntegrations', coalesce((feature_access_input->>'additionalIntegrations')::boolean, false),
    'woocommerce', coalesce((feature_access_input->>'woocommerce')::boolean, false),
    'fyllPrint', coalesce((feature_access_input->>'fyllPrint')::boolean, true),
    'aiImport', coalesce((feature_access_input->>'aiImport')::boolean, true)
  );

  select data->'featureAccess'
  into current_feature_access
  from public.businesses
  where id::text = normalized_business_id;

  if not found then
    raise exception 'Business not found';
  end if;

  if current_feature_access is distinct from normalized_feature_access then
    update public.businesses
    set data = coalesce(data, '{}'::jsonb) || jsonb_build_object('featureAccess', normalized_feature_access)
    where id::text = normalized_business_id;
  end if;

  return normalized_feature_access;
end;
$$;

grant execute on function public.platform_admin_update_business_feature_access(text, jsonb) to authenticated;
