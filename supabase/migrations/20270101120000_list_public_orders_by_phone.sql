-- Fyll Shopper: list a shopper's orders by phone number, the twin of
-- list_public_orders_by_email (supabase/public_orders_list_by_email.sql).
--
-- Same output, field for field, so Fyll Store can merge the two lists. One
-- extra field, 'source', says where the seller took the order (WhatsApp,
-- Instagram, ...) so Shopper can show "Ordered on WhatsApp".
--
-- Only orders a seller logged with "Send to Fyll Shopper" switched on are
-- returned: data.shopperShare.enabled = true and data.customerPhoneE164 set
-- (both written by Fyll Ops when the order is saved). Orders from before the
-- switch existed never show up by phone.
--
-- Service role only. Fyll Store calls it after the shopper proves they own
-- the number with a WhatsApp code; anon and signed-in users can't call it.

create or replace function public.list_public_orders_by_phone(
  phone_input text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  digits text := regexp_replace(coalesce(phone_input, ''), '\D', '', 'g');
  normalized_phone text;
  orders_payload jsonb;
begin
  -- Nigeria only for now, the same rules as Fyll Ops's normalizeShopperPhone:
  -- 0803…, 803…, 234803… and +234 803… all become +234803….
  if digits like '2340%' and length(digits) = 14 then
    digits := '234' || substr(digits, 5);
  elsif digits like '0%' and length(digits) = 11 then
    digits := '234' || substr(digits, 2);
  elsif length(digits) = 10 and digits ~ '^[789]' then
    digits := '234' || digits;
  end if;

  if not (digits ~ '^234[789][01][0-9]{8}$') then
    return '[]'::jsonb;
  end if;
  normalized_phone := '+' || digits;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'orderNumber', coalesce(o.data->>'orderNumber', o.id),
        'websiteOrderReference', nullif(coalesce(o.data->>'websiteOrderReference', ''), ''),
        'customerTrackingCode', nullif(coalesce(o.data->>'customerTrackingCode', ''), ''),
        'customerName', coalesce(o.data->>'customerName', ''),
        'customerEmail', coalesce(o.data->>'customerEmail', ''),
        'customerPhone', coalesce(o.data->>'customerPhone', ''),
        'deliveryState', coalesce(o.data->>'deliveryState', ''),
        -- deliveryAddress on public.orders.data is inconsistent by write path:
        -- submit_storefront_order.sql writes a structured object
        -- ({address1, address2, city, state, country, postalCode}); orders
        -- created directly in Fyll Ops (new-order.tsx) still write one flat
        -- string. Branch on the actual shape rather than assuming either —
        -- legacy/manual orders fall back to the whole string as address1.
        'deliveryAddress1', case
          when jsonb_typeof(o.data->'deliveryAddress') = 'object'
            then coalesce(o.data #>> '{deliveryAddress,address1}', '')
          else coalesce(o.data->>'deliveryAddress', '')
        end,
        'deliveryAddress2', case
          when jsonb_typeof(o.data->'deliveryAddress') = 'object'
            then coalesce(o.data #>> '{deliveryAddress,address2}', '')
          else ''
        end,
        'deliveryCity', case
          when jsonb_typeof(o.data->'deliveryAddress') = 'object'
            then coalesce(o.data #>> '{deliveryAddress,city}', '')
          else ''
        end,
        'deliveryCountry', case
          when jsonb_typeof(o.data->'deliveryAddress') = 'object'
            then coalesce(o.data #>> '{deliveryAddress,country}', '')
          else ''
        end,
        'deliveryPostalCode', case
          when jsonb_typeof(o.data->'deliveryAddress') = 'object'
            then coalesce(o.data #>> '{deliveryAddress,postalCode}', '')
          else ''
        end,
        'items', coalesce(
          (
            select jsonb_agg(
              jsonb_build_object(
                'productId', item->>'productId',
                'variantId', item->>'variantId',
                'quantity', coalesce((item->>'quantity')::int, 1),
                'unitPrice', coalesce((item->>'unitPrice')::numeric, 0),
                'name', coalesce(nullif(trim(coalesce(p.data->>'name', '')), ''), 'Item'),
                'image', coalesce(
                  (
                    select v->>'imageUrl'
                    from jsonb_array_elements(coalesce(p.data->'variants', '[]'::jsonb)) v
                    where v->>'id' = item->>'variantId'
                    limit 1
                  ),
                  p.data->>'imageUrl'
                )
              )
              order by line.ordinality
            )
            from jsonb_array_elements(coalesce(o.data->'items', '[]'::jsonb)) with ordinality as line(item, ordinality)
            left join public.products p
              on p.id = item->>'productId'
              and regexp_replace(regexp_replace(lower(coalesce(p.business_id, '')), '^biz-', ''), '-', '', 'g')
                = regexp_replace(regexp_replace(lower(coalesce(o.business_id, '')), '^biz-', ''), '-', '', 'g')
          ),
          '[]'::jsonb
        ),
        'status', coalesce(o.data->>'status', ''),
        'source', nullif(coalesce(o.data->>'salesChannel', o.data->>'source', o.data->>'platform', ''), ''),
        'paymentMethod', nullif(coalesce(o.data->>'paymentMethod', ''), ''),
        'totalAmount', coalesce(o.data->'totalAmount', '0'::jsonb),
        'subtotal', coalesce(o.data->'subtotal', '0'::jsonb),
        -- deliveryFee is inconsistent by write path like deliveryAddress:
        -- Fyll Ops's own New Order flow (new-order.tsx) writes 'deliveryFee',
        -- but submit_storefront_order.sql writes 'shippingCost' — fall back
        -- to shippingCost rather than defaulting to 0 (which showed as "Free"
        -- on account.fyll.store even when a real fee was charged).
        'deliveryFee', coalesce(o.data->'deliveryFee', o.data->'shippingCost', '0'::jsonb),
        'discountAmount', coalesce(o.data->'discountAmount', '0'::jsonb),
        'logistics', jsonb_build_object(
          'carrierName', coalesce(o.data #>> '{logistics,carrierName}', ''),
          'trackingNumber', nullif(coalesce(o.data #>> '{logistics,trackingNumber}', ''), '')
        ),
        'deliveryConfirmationStatus', nullif(coalesce(o.data->>'deliveryConfirmationStatus', ''), ''),
        'deliveryConfirmationConfirmedAt', nullif(coalesce(o.data->>'deliveryConfirmationConfirmedAt', ''), ''),
        'fulfillmentEffectiveEta', nullif(coalesce(o.data->>'fulfillmentEffectiveEta', ''), ''),
        'createdAt', coalesce(o.data->>'createdAt', o.created_at::text),
        'updatedAt', coalesce(o.data->>'updatedAt', o.updated_at::text),
        'activityLog', coalesce(
          (
            select jsonb_agg(
              jsonb_build_object(
                'action', coalesce(entry->>'action', ''),
                'date', coalesce(entry->>'date', '')
              )
              order by ordinality
            )
            from jsonb_array_elements(coalesce(o.data->'activityLog', '[]'::jsonb)) with ordinality as activity(entry, ordinality)
          ),
          '[]'::jsonb
        ),
        'businessName', coalesce(nullif(trim(coalesce(b.data->>'businessName', '')), ''), b.name, ''),
        'businessLogo', b.data->>'businessLogo',
        'businessWebsite', nullif(trim(coalesce(b.data->>'businessWebsite', '')), '')
      )
      order by coalesce(o.updated_at, o.created_at, 'epoch'::timestamptz) desc, o.id asc
    ),
    '[]'::jsonb
  )
  into orders_payload
  from public.orders o
  left join public.businesses b
    on regexp_replace(
      regexp_replace(lower(b.id::text), '^biz-', ''),
      '-',
      '',
      'g'
    ) = regexp_replace(
      regexp_replace(lower(coalesce(o.business_id, '')), '^biz-', ''),
      '-',
      '',
      'g'
    )
  -- The seller's "Send to Fyll Shopper" switch is the shopper's permission to
  -- see the order by phone, so orders without it never match.
  where o.data->>'customerPhoneE164' = normalized_phone
    and o.data->'shopperShare'->>'enabled' = 'true';

  return orders_payload;
end;
$$;

revoke all on function public.list_public_orders_by_phone(text) from public;
revoke all on function public.list_public_orders_by_phone(text) from anon;
revoke all on function public.list_public_orders_by_phone(text) from authenticated;
grant execute on function public.list_public_orders_by_phone(text) to service_role;

-- The lookup only ever looks at orders shared to Shopper, so index just those.
create index if not exists orders_shopper_phone_idx
  on public.orders ((data->>'customerPhoneE164'))
  where data->'shopperShare'->>'enabled' = 'true';
