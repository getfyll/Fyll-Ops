-- Fyll Services invoices only (INV- numbers; Ops quotes are unchanged): customers can pay an invoice's balance on the same Fyll Pay link.
-- Once the deposit is confirmed (status deposit_paid, balance > 0) the public page asks for the balance and shows
-- the bank details again; submit_quote_proof takes the balance receipt and marks it with paying = 'balance', so the
-- owner's app and the "receipt received" alert know which payment it is. Everything else is unchanged.

CREATE OR REPLACE FUNCTION public.get_quote_public(code_input text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  matched record;
  matched_business record;
  effective_status text;
  last_viewed timestamptz;
  new_data jsonb;
begin
  select id, business_id, data into matched
  from public.quotes
  where id = upper(trim(code_input));

  if matched.id is null then
    return null;
  end if;

  select name, data into matched_business
  from public.businesses
  where id = matched.business_id;

  effective_status := matched.data->>'status';
  if effective_status in ('sent', 'changes_requested')
    and nullif(matched.data->>'validUntil', '') is not null
    and (matched.data->>'validUntil')::timestamptz < now()
  then
    effective_status := 'expired';
  end if;

  -- Count the view; only add an activity line if the last view was a while ago.
  last_viewed := nullif(matched.data->>'lastViewedAt', '')::timestamptz;
  new_data := matched.data || jsonb_build_object(
    'viewCount', coalesce((matched.data->>'viewCount')::int, 0) + 1,
    'lastViewedAt', to_jsonb(now())
  );
  if last_viewed is null or last_viewed < now() - interval '30 minutes' then
    new_data := new_data || jsonb_build_object(
      'activity',
      coalesce(matched.data->'activity', '[]'::jsonb)
        || public.quote_activity_entry(
          'Viewed by ' || coalesce(nullif(split_part(matched.data->>'customerName', ' ', 1), ''), 'the customer'),
          'neutral'
        )
    );
  end if;
  update public.quotes
  set data = new_data
  where id = matched.id and business_id = matched.business_id;

  return jsonb_build_object(
    'businessName', coalesce(nullif(trim(coalesce(matched_business.data->>'businessName', '')), ''), matched_business.name, 'Fyll'),
    'businessLogo', matched_business.data->>'businessLogo',
    'businessPhone', matched_business.data->>'businessPhone',
    'quoteNumber', matched.data->>'quoteNumber',
    'status', effective_status,
    'customerName', matched.data->>'customerName',
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', item->>'name',
        'quantity', coalesce((item->>'quantity')::numeric, 1),
        'unitPrice', coalesce((item->>'unitPrice')::numeric, 0)
      ))
      from jsonb_array_elements(coalesce(matched.data->'items', '[]'::jsonb)) as item
    ), '[]'::jsonb),
    'total', matched.data->'total',
    'depositPercent', matched.data->'depositPercent',
    'depositAmount', matched.data->'depositAmount',
    'balance', matched.data->'balance',
    'validUntil', matched.data->'validUntil',
    'readyIn', matched.data->'readyIn',
    'note', matched.data->'note',
    'bankAccount', case
      when effective_status in ('accepted', 'proof_submitted', 'proof_rejected', 'order_created')
        or (effective_status = 'deposit_paid' and upper(coalesce(matched.data->>'quoteNumber', '')) like 'INV-%')
      then matched.data->'bankAccount'
      else null
    end,
    'proofRejected', effective_status = 'proof_rejected',
    -- The deposit is in and the rest is still to pay: the page asks for the balance.
    'payingBalance', upper(coalesce(matched.data->>'quoteNumber', '')) like 'INV-%' and (
      matched.data->>'paying' = 'balance'
      or (effective_status = 'deposit_paid' and coalesce((matched.data->>'balance')::numeric, 0) > 0)
    )
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.submit_quote_proof(code_input text, proof_url_input text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  matched record;
  new_data jsonb;
  is_balance boolean;
begin
  if proof_url_input is null or proof_url_input !~ '^https://' or length(proof_url_input) > 1000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_proof');
  end if;

  select id, business_id, data into matched
  from public.quotes
  where id = upper(trim(code_input))
    and (
      data->>'status' in ('accepted', 'proof_rejected')
      or (data->>'status' = 'deposit_paid' and coalesce((data->>'balance')::numeric, 0) > 0
          and upper(coalesce(data->>'quoteNumber', '')) like 'INV-%')
    );

  if matched.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found_or_already_submitted');
  end if;

  is_balance := matched.data->>'status' = 'deposit_paid' or matched.data->>'paying' = 'balance';

  new_data := matched.data || jsonb_build_object(
    'paying', case when is_balance then 'balance' else 'deposit' end,
    'status', 'proof_submitted',
    'proofImageUrl', proof_url_input,
    'submittedAt', to_jsonb(now()),
    'updatedAt', to_jsonb(now()),
    'activity', coalesce(matched.data->'activity', '[]'::jsonb)
      || public.quote_activity_entry(case when is_balance then 'Balance receipt uploaded' else 'Deposit proof uploaded' end, 'good')
  );

  update public.quotes
  set data = new_data, updated_at = now()
  where id = matched.id and business_id = matched.business_id;

  return jsonb_build_object('ok', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.notify_quote_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'vault', 'pg_temp'
AS $function$
declare
  secret text;
begin
  begin
    select decrypted_secret into secret
    from vault.decrypted_secrets
    where name = 'quote_notify_secret'
    limit 1;

    if secret is null or secret = '' then
      return new;
    end if;

    perform net.http_post(
      url     := 'https://pmqmefvzgmlxxbgicdpi.supabase.co/functions/v1/send-thread-notification',
      headers := jsonb_build_object(
                   'Content-Type',  'application/json',
                   'Authorization', 'Bearer ' || secret
                 ),
      body    := jsonb_build_object(
                   'type', 'quote_update',
                   'businessId', new.business_id,
                   'quoteId', new.id,
                   'quoteNumber', new.data->>'quoteNumber',
                   'customerName', new.data->>'customerName',
                   'total', coalesce(new.data->>'total', '0'),
                   'depositAmount', coalesce(new.data->>'depositAmount', '0'),
                   'balance', coalesce(new.data->>'balance', '0'),
                   'paying', new.data->>'paying',
                   'status', new.data->>'status',
                   'message', new.data->'changesRequest'->>'message',
                   'reason', new.data->>'declineReason'
                 ),
      timeout_milliseconds := 10000
    );
  exception when others then
    -- A failed notification must never block the customer's quote action.
    null;
  end;
  return new;
end;
$function$;
