import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabaseData } from '@/lib/supabase/data';
import { supabaseSettings } from '@/lib/supabase/settings';
import useAuthStore from '@/lib/state/auth-store';
import type { BankAccount, SocialCheckoutDraft } from '@/lib/state/fyll-store';
import { bankAccountSnapshot } from '@/lib/bank-account-regions';
import { generateCheckoutCode } from '@/lib/generateCheckoutCode';
import { fetchSocialCheckoutDrafts, getSocialCheckoutQueryKey } from '@/lib/social-checkout-query';
import { buildSocialCheckoutUrl, getPaymentLinkOrigin } from '@/lib/tracking-url';
import { buildCreditStatementNote, nextCreditNumber, statementExpiry, type CreditAccount, type CreditEntry } from '@/lib/credit';

// The credit book lives in credit_entries (one row per sale or payment; see supabase/migrations/20261228140000).
export const creditQueryKey = (businessId: string | null) => ['credit-entries', businessId] as const;

export function useCreditEntries() {
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  return useQuery({
    queryKey: creditQueryKey(businessId),
    enabled: Boolean(businessId),
    queryFn: async () => (await supabaseData.fetchCollection<CreditEntry>('credit_entries', businessId!)).map((row) => row.data),
    staleTime: 15_000,
  });
}

// Saves a new or changed entry, showing it straight away and putting the list back if the save fails.
export function useSaveCreditEntry() {
  const queryClient = useQueryClient();
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const key = creditQueryKey(businessId);
  return useMutation({
    mutationFn: async (entry: CreditEntry) => {
      if (!businessId) throw new Error('Sign in again to save this.');
      await supabaseData.upsertCollection('credit_entries', businessId, [entry]);
      return entry;
    },
    onMutate: async (entry: CreditEntry) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<CreditEntry[]>(key);
      queryClient.setQueryData<CreditEntry[]>(key, (list) => [...(list ?? []).filter((e) => e.id !== entry.id), entry]);
      return { before };
    },
    onError: (_error, _entry, context) => { queryClient.setQueryData(key, context?.before); },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey: key }); },
  });
}

// A statement: a Fyll Pay bill for what the customer owes, listing the items still unpaid. Sending a new one closes
// their older unpaid statements, so an old link with an old amount can't be paid.
export function useSendCreditStatement() {
  const queryClient = useQueryClient();
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const currentUser = useAuthStore((s) => s.currentUser);
  return useMutation({
    mutationFn: async (input: { account: CreditAccount; businessName: string; businessSlug?: string | null; money: (n: number) => string }) => {
      const { account } = input;
      if (!businessId) throw new Error('Sign in again to send this.');
      if (account.owed <= 0) throw new Error('They are all paid up.');
      const accounts = (await supabaseSettings.fetchSettings<BankAccount>('payment_accounts', businessId)).map((row) => row.data);
      const bank = accounts.find((a) => a.isDefault) ?? accounts[0];
      if (!bank) throw new Error('Add a bank account first (More → Bank accounts), so they can pay you.');

      const drafts = await fetchSocialCheckoutDrafts(businessId);
      const now = new Date().toISOString();
      const stale = drafts
        .filter((d) => d.creditCustomerId === account.customerId && d.status === 'awaiting_payment')
        .map((d) => ({ ...d, status: 'cancelled' as const, updatedAt: now }));

      const code = await generateCheckoutCode();
      const draft: SocialCheckoutDraft = {
        id: code,
        businessId,
        status: 'awaiting_payment',
        billNote: buildCreditStatementNote(account, input.money),
        amount: account.owed,
        bankAccount: bankAccountSnapshot(bank),
        createdBy: currentUser?.name ?? 'Staff',
        createdByUserId: currentUser?.id ?? '',
        createdAt: now,
        expiresAt: statementExpiry(account.dueDate),
        updatedAt: now,
        customerName: account.name,
        customerPhone: account.phone || undefined,
        creditCustomerId: account.customerId,
      };
      await supabaseData.upsertCollection('social_checkouts', businessId, [...stale, draft]);
      return buildSocialCheckoutUrl({ origin: getPaymentLinkOrigin(), businessName: input.businessName, businessSlug: input.businessSlug, code });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: getSocialCheckoutQueryKey(businessId) });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-social-checkouts', businessId] });
    },
  });
}

// A paid statement becomes a payment in the credit book (and a voided one stops counting). The payment's id comes
// from the bill's code, so running this again, or on two phones at once, never adds it twice.
export const creditPaymentIdForBill = (code: string) => `cr-bill-${code}`;

export function useCreditBillSync(entries: CreditEntry[] | undefined) {
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const save = useSaveCreditEntry();
  const bills = useQuery({
    queryKey: getSocialCheckoutQueryKey(businessId),
    enabled: Boolean(businessId),
    queryFn: () => fetchSocialCheckoutDrafts(businessId!),
    staleTime: 30_000,
  });
  const done = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!entries || !bills.data) return;
    const byId = new Map(entries.map((e) => [e.id, e]));
    let numbered = entries;
    bills.data.forEach((bill) => {
      if (!bill.creditCustomerId || bill.status !== 'verified') return;
      const id = creditPaymentIdForBill(bill.id);
      const existing = byId.get(id);
      const now = new Date().toISOString();
      if (!existing && !bill.voidedAt && !done.current.has(id)) {
        done.current.add(id);
        const number = nextCreditNumber(numbered);
        const entry: CreditEntry = {
          id, kind: 'payment', customerId: bill.creditCustomerId, customerName: bill.customerName ?? 'Customer', customerPhone: bill.customerPhone ?? '',
          items: [], amount: bill.amount, date: bill.reviewedAt ?? bill.updatedAt ?? now, note: 'Paid on the Fyll Pay link', number,
          createdBy: bill.reviewedBy ?? 'Fyll Pay', createdByUserId: '', createdAt: now, updatedAt: now,
        };
        numbered = [...numbered, entry];
        save.mutate(entry);
      } else if (existing && bill.voidedAt && !existing.voidedAt && !done.current.has(`${id}:void`)) {
        done.current.add(`${id}:void`);
        save.mutate({ ...existing, voidedAt: bill.voidedAt, voidedBy: bill.voidedBy ?? 'Staff', updatedAt: now });
      }
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, bills.data]);
}
