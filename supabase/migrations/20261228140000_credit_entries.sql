-- Fyll Lite credit book: one row per credit sale or payment (data.kind = 'sale' | 'payment').
-- A customer's balance is their sales minus their payments; payments clear the oldest sales first.
-- Same shape and rules as the other business collections (quotes, customers): members of a business only.
-- Run once in the Supabase SQL editor.

create table if not exists public.credit_entries (
  id text not null,
  business_id text not null,
  data jsonb not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  primary key (id, business_id)
);

create index if not exists credit_entries_business_idx on public.credit_entries (business_id);

alter table public.credit_entries enable row level security;

drop policy if exists credit_entries_select_own_business on public.credit_entries;
create policy credit_entries_select_own_business on public.credit_entries for select to authenticated
  using (public.can_access_business(business_id));

drop policy if exists credit_entries_insert_own_business on public.credit_entries;
create policy credit_entries_insert_own_business on public.credit_entries for insert to authenticated
  with check (public.can_access_business(business_id));

drop policy if exists credit_entries_update_own_business on public.credit_entries;
create policy credit_entries_update_own_business on public.credit_entries for update to authenticated
  using (public.can_access_business(business_id))
  with check (public.can_access_business(business_id));

drop policy if exists credit_entries_delete_own_business on public.credit_entries;
create policy credit_entries_delete_own_business on public.credit_entries for delete to authenticated
  using (public.can_access_business(business_id));

revoke all on public.credit_entries from anon;
grant select, insert, update, delete on public.credit_entries to authenticated;
