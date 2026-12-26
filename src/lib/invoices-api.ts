import { useMemo } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { isInvoice, sortInvoices } from '@/lib/invoices';
import { newQuoteActivity, type Quote, type QuoteActivity } from '@/lib/quotes';
import { quotesQueryKey, saveQuote, useQuotes } from '@/lib/quotes-api';
import useAuthStore from '@/lib/state/auth-store';
import { supabase } from '@/lib/supabase';

// Staff-side access to Fyll Services invoices, which are rows in the quotes table (see src/lib/invoices.ts).

const useBusinessId = () => useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);

export function useInvoices() {
  const query = useQuotes();
  const invoices = useMemo(() => sortInvoices((query.data ?? []).filter(isInvoice)), [query.data]);
  return { ...query, invoices };
}

export function useSaveInvoice() {
  const businessId = useBusinessId();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (invoice: Quote) => {
      if (!businessId) throw new Error('Sign in again to save this.');
      await saveQuote(businessId, invoice);
      return invoice;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: quotesQueryKey(businessId) }),
  });
}

/**
 * Changes an invoice starting from the saved copy, so a receipt the customer uploaded a moment ago is never
 * overwritten by an older copy on this phone. `change` returns null when the invoice has moved on and the
 * change no longer applies.
 */
export function useChangeInvoice() {
  const businessId = useBusinessId();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, change, activity }: { id: string; change: (current: Quote) => Partial<Quote> | null; activity: { text: string; tone?: QuoteActivity['tone'] } }) => {
      if (!businessId) throw new Error('Sign in again to save this.');
      const { data, error } = await supabase.from('quotes').select('data').eq('business_id', businessId).eq('id', id).maybeSingle();
      if (error) throw error;
      const current = data?.data as Quote | undefined;
      if (!current) throw new Error('This invoice could not be found.');
      const patch = change(current);
      if (!patch) throw new Error('This invoice has just changed. Look again.');
      const next: Quote = { ...current, ...patch, id, businessId, activity: [...(current.activity ?? []), newQuoteActivity(activity.text, activity.tone)] };
      await saveQuote(businessId, next);
      return next;
    },
    onSettled: () => client.invalidateQueries({ queryKey: quotesQueryKey(businessId) }),
  });
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Emails the invoice to the customer (supabase/functions/send-invoice-email): the amount to pay now, a Pay button
 * that opens the invoice's Fyll Pay page, and the items. Replies reach whoever sent it. The address is saved on the
 * invoice and the send is noted in its activity.
 */
export function useEmailInvoice() {
  const businessId = useBusinessId();
  const change = useChangeInvoice();
  return useMutation({
    mutationFn: async ({ id, toEmail, balance }: { id: string; toEmail: string; balance?: 'request' | 'reminder' }) => {
      const email = toEmail.trim().toLowerCase();
      if (!EMAIL_PATTERN.test(email)) throw new Error('Check the email address.');
      if (!businessId) throw new Error('Sign in again to send this.');
      const { data, error } = await supabase.functions.invoke('send-invoice-email', { body: { businessId, invoiceId: id, toEmail: email } });
      if (error) throw new Error('The email did not send. Check your connection and try again.');
      const result = (data ?? {}) as { sent?: boolean; reason?: string };
      if (!result.sent) throw new Error(result.reason === 'not-payable' ? 'This invoice is paid or cancelled, so there is nothing to send.' : 'The email did not send. Try again.');
      const text = balance === 'reminder' ? `Balance reminder emailed to ${email}` : balance === 'request' ? `Balance request emailed to ${email}` : `Invoice emailed to ${email}`;
      await change.mutateAsync({ id, change: () => ({ customerEmail: email }), activity: { text } }).catch(() => undefined);
      return email;
    },
  });
}
