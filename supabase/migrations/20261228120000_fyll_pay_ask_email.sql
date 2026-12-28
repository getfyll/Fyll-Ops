-- Fyll Pay: a business can stop asking customers for their email (businesses.data.payAskEmail = false).
-- Default stays on. The pay page loaders say askEmail; the business pay page submit accepts no email when it's off.
-- Payment links (submit_social_checkout_payment) already accept an empty email.
-- Run once in the Supabase SQL editor.

CREATE OR REPLACE FUNCTION public.get_social_checkout_public(code_input text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  matched record;
  matched_business record;
begin
  select id, business_id, data into matched
  from public.social_checkouts
  where id = code_input;

  if matched.id is null then
    return null;
  end if;

  select name, data into matched_business
  from public.businesses
  where id = matched.business_id;

  return jsonb_build_object(
    'businessId', matched.business_id,
    'businessName', coalesce(nullif(trim(coalesce(matched_business.data->>'businessName', '')), ''), matched_business.name, 'Fyll'),
    'businessLogo', matched_business.data->>'businessLogo',
    'country', coalesce(nullif(upper(trim(coalesce(matched_business.data->>'country', ''))), ''), 'NG'),
    'currency', coalesce(nullif(upper(trim(coalesce(matched_business.data->>'currency', ''))), ''), 'NGN'),
    'askEmail', coalesce(matched_business.data->>'payAskEmail', 'true') <> 'false',
    'status', case
      when matched.data->>'status' = 'awaiting_payment'
        and (matched.data->>'expiresAt') is not null
        and (matched.data->>'expiresAt')::timestamptz < now()
      then 'expired'
      else matched.data->>'status'
    end,
    'amount', matched.data->'amount',
    'billNote', matched.data->'billNote',
    'bankAccount', matched.data->'bankAccount',
    'expiresAt', matched.data->'expiresAt',
    'customerName', matched.data->>'customerName',
    'customerPhone', matched.data->>'customerPhone',
    'customerEmail', matched.data->>'customerEmail',
    'deliveryAddress', matched.data->>'deliveryAddress',
    'deliveryState', matched.data->>'deliveryState',
    'deliveryPostcode', matched.data->>'deliveryPostcode'
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_fyll_pay_public(business_slug_input text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  target_id text;
  matched_business record;
  account jsonb;
begin
  target_id := public.fyll_pay_business_id_for_slug(business_slug_input);
  if target_id is null then
    return null;
  end if;

  select name, data into matched_business from public.businesses where id::text = target_id;

  select pa.data into account
  from public.payment_accounts pa
  where pa.business_id = target_id
    and coalesce(pa.data->>'fyllPayQr', 'false') = 'true'
  order by pa.updated_at desc nulls last
  limit 1;

  return jsonb_build_object(
    'businessName', coalesce(nullif(trim(coalesce(matched_business.data->>'businessName', '')), ''), matched_business.name, 'Fyll'),
    'businessLogo', matched_business.data->>'businessLogo',
    'country', coalesce(nullif(upper(trim(coalesce(matched_business.data->>'country', ''))), ''), 'NG'),
    'currency', coalesce(nullif(upper(trim(coalesce(matched_business.data->>'currency', ''))), ''), 'NGN'),
    'askEmail', coalesce(matched_business.data->>'payAskEmail', 'true') <> 'false',
    'enabled', account is not null,
    'bankAccount', case when account is null then null
      else account - 'id' - 'isDefault' - 'fyllPayQr' end
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.submit_fyll_pay_payment_email(business_slug_input text, code_input text, amount_input numeric, customer_name_input text, customer_email_input text, proof_image_url_input text, note_input text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  target_id text;
  account jsonb;
  normalized_code text := upper(trim(coalesce(code_input, '')));
  clean_name text := regexp_replace(trim(coalesce(customer_name_input, '')), '\s+', ' ', 'g');
  clean_email text := lower(trim(coalesce(customer_email_input, '')));
  clean_note text := left(regexp_replace(trim(coalesce(note_input, '')), '\s+', ' ', 'g'), 120);
  proof_url text := trim(coalesce(proof_image_url_input, ''));
  recent_count integer;
  now_ts timestamptz := now();
  draft jsonb;
  asks_email boolean;
begin
  target_id := public.fyll_pay_business_id_for_slug(business_slug_input);
  if target_id is null then
    return jsonb_build_object('ok', false, 'error', 'business_not_found');
  end if;

  select pa.data into account
  from public.payment_accounts pa
  where pa.business_id = target_id
    and coalesce(pa.data->>'fyllPayQr', 'false') = 'true'
  order by pa.updated_at desc nulls last
  limit 1;
  if account is null then
    return jsonb_build_object('ok', false, 'error', 'not_enabled');
  end if;

  if normalized_code !~ '^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{10}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid_code');
  end if;
  if amount_input is null or amount_input <= 0 or amount_input > 1000000000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_amount');
  end if;
  if char_length(clean_name) < 2 or char_length(clean_name) > 80 then
    return jsonb_build_object('ok', false, 'error', 'invalid_name');
  end if;
  select coalesce(b.data->>'payAskEmail', 'true') <> 'false' into asks_email from public.businesses b where b.id::text = target_id;
  -- A business can switch the email box off; then an empty email is fine, but a typed one must still look right.
  if (clean_email = '' and coalesce(asks_email, true))
     or (clean_email <> '' and (char_length(clean_email) > 160 or clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')) then
    return jsonb_build_object('ok', false, 'error', 'invalid_email');
  end if;
  if proof_url = '' or position(('/social-checkout-proofs/' || normalized_code || '/') in proof_url) = 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_receipt');
  end if;
  if exists (select 1 from public.social_checkouts where id = normalized_code) then
    return jsonb_build_object('ok', false, 'error', 'duplicate');
  end if;

  select count(*) into recent_count
  from public.social_checkouts sc
  where sc.business_id = target_id
    and sc.data->>'source' = 'fyll_pay_qr'
    and sc.created_at > now_ts - interval '1 hour';
  if recent_count >= 60 then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;

  draft := jsonb_build_object(
    'id', normalized_code,
    'businessId', target_id,
    'status', 'awaiting_payment',
    'source', 'fyll_pay_qr',
    'billNote', case when clean_note <> '' then clean_note else 'Paid with Fyll Pay' end,
    'amount', round(amount_input, 2),
    'bankAccount', account - 'id' - 'isDefault' - 'fyllPayQr',
    'createdBy', 'Fyll Pay',
    'createdByUserId', '',
    'createdAt', to_jsonb(now_ts),
    'expiresAt', to_jsonb(now_ts + interval '24 hours'),
    'updatedAt', to_jsonb(now_ts),
    'customerName', clean_name,
    'customerEmail', clean_email
  );

  insert into public.social_checkouts (id, business_id, data, created_at, updated_at)
  values (normalized_code, target_id, draft, now_ts, now_ts);

  -- A separate update to payment_submitted fires the existing payment-received notification trigger.
  update public.social_checkouts
  set data = data || jsonb_build_object(
        'status', 'payment_submitted',
        'proofImageUrl', proof_url,
        'submittedAt', to_jsonb(now_ts),
        'updatedAt', to_jsonb(now_ts)
      ),
      updated_at = now_ts
  where id = normalized_code and business_id = target_id;

  return jsonb_build_object('ok', true, 'code', normalized_code);
end;
$function$;
