import { useState } from 'react';
import * as Haptics from 'expo-haptics';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { useChangeInvoice } from '@/lib/invoices-api';
import type { InvoicePayment, InvoicePaymentMethod, Quote, QuoteActivity } from '@/lib/quotes';
import useAuthStore from '@/lib/state/auth-store';
import useFyllStore, { type Customer } from '@/lib/state/fyll-store';

const WAITING_STATUSES: Quote['status'][] = ['accepted', 'proof_submitted', 'proof_rejected'];

const payment = (kind: InvoicePayment['kind'], amount: number, method: InvoicePaymentMethod, by?: string): InvoicePayment => ({
  id: `ip-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, kind, amount, method, at: new Date().toISOString(), ...(by ? { by } : {}),
});
// A receipt uploaded on the link means it came through Fyll Pay; otherwise it was marked by hand.
const methodFor = (current: Quote, method?: InvoicePaymentMethod): InvoicePaymentMethod => method ?? (current.status === 'proof_submitted' ? 'Fyll Pay' : 'Transfer');
const methodText = (method?: InvoicePaymentMethod) => (method && method !== 'Fyll Pay' ? `, ${method === 'Card' ? 'card' : method.toLowerCase()}` : '');

/** What the owner can do to an invoice: confirm money, turn down a receipt, mark the balance, cancel, note a send. */
export function useInvoiceActions(invoice: Quote | undefined) {
  const { formatMoney } = useBusinessCurrency();
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const staff = useAuthStore((s) => s.currentUser?.name);
  const customers = useFyllStore((s) => s.customers);
  const addCustomer = useFyllStore((s) => s.addCustomer);
  const change = useChangeInvoice();
  const [problem, setProblem] = useState<string>('');

  const run = (input: { change: (current: Quote) => Partial<Quote> | null; activity: { text: string; tone?: QuoteActivity['tone'] } }, after?: (saved: Quote) => void, quiet = false) => {
    if (!invoice) return;
    setProblem('');
    change.mutate({ id: invoice.id, ...input }, {
      onSuccess: (saved) => { if (!quiet) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); after?.(saved); },
      onError: (error) => setProblem(error instanceof Error && error.message ? error.message : 'That did not save. Try again.'),
    });
  };

  /** Confirms the deposit (or a full payment) and saves the customer, so their details can be kept. */
  const confirmDeposit = (after?: (saved: Quote) => void, method?: InvoicePaymentMethod) => {
    if (!invoice) return;
    const digits = invoice.customerPhone.replace(/\D/g, '');
    const known = invoice.customerId
      ? customers.find((item) => item.id === invoice.customerId)
      : digits ? customers.find((item) => item.phone.replace(/\D/g, '') === digits) : undefined;
    const fresh: Customer | null = known || invoice.customerId ? null : {
      id: Math.random().toString(36).substring(2, 15),
      fullName: invoice.customerName,
      email: invoice.customerEmail ?? '',
      phone: invoice.customerPhone,
      defaultAddress: '',
      defaultState: '',
      createdAt: new Date().toISOString(),
    };
    const customerId = invoice.customerId ?? known?.id ?? fresh?.id;
    const now = new Date().toISOString();
    run({
      change: (current) => (current.status === 'proof_submitted' && current.paying === 'balance' ? {
        // The balance receipt: that is the last payment.
        status: 'paid',
        paidAt: now,
        reviewedBy: staff,
        reviewedAt: now,
        payments: [...(current.payments ?? []), payment('balance', current.balance, methodFor(current, method), staff)],
        updatedAt: now,
      } : WAITING_STATUSES.includes(current.status) && current.paying !== 'balance' ? {
        status: current.balance > 0 ? 'deposit_paid' : 'paid',
        depositPaidAt: now,
        ...(current.balance > 0 ? {} : { paidAt: now }),
        reviewedBy: staff,
        reviewedAt: now,
        customerId: current.customerId ?? customerId,
        payments: [...(current.payments ?? []), payment(current.balance > 0 ? 'deposit' : 'full', current.balance > 0 ? current.depositAmount : current.total, methodFor(current, method), staff)],
        updatedAt: now,
      } : null),
      activity: { text: `${invoice.paying === 'balance' && invoice.status === 'proof_submitted' ? `Balance of ${formatMoney(invoice.balance)} confirmed` : invoice.balance > 0 ? `Deposit of ${formatMoney(invoice.depositAmount)} confirmed` : `Payment of ${formatMoney(invoice.total)} confirmed`}${methodText(method)}`, tone: 'good' },
    }, (saved) => {
      // Only after the invoice is safely saved, so a failed try never leaves a duplicate customer behind.
      if (fresh) void addCustomer(fresh, businessId);
      after?.(saved);
    });
  };

  const rejectReceipt = (after?: () => void) => run({
    change: (current) => (current.status === 'proof_submitted' ? { status: 'proof_rejected', reviewedBy: staff, reviewedAt: new Date().toISOString(), updatedAt: new Date().toISOString() } : null),
    activity: { text: 'Receipt not accepted. Waiting for a new one', tone: 'warn' },
  }, () => after?.());

  const balanceReceived = (after?: (saved: Quote) => void, method?: InvoicePaymentMethod) => run({
    change: (current) => (current.status === 'deposit_paid' || (current.paying === 'balance' && ['proof_submitted', 'proof_rejected'].includes(current.status)) ? {
      status: 'paid', paidAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      payments: [...(current.payments ?? []), payment('balance', current.balance, method ?? 'Transfer', staff)],
    } : null),
    activity: { text: `Balance of ${formatMoney(invoice?.balance ?? 0)} received${methodText(method)}`, tone: 'good' },
  }, after);

  /** Everything still owed came in at once, by hand (say cash on the day, deposit never paid). */
  const paidInFull = (method: InvoicePaymentMethod, after?: (saved: Quote) => void) => run({
    change: (current) => {
      const now = new Date().toISOString();
      if (WAITING_STATUSES.includes(current.status) && current.paying !== 'balance') {
        return { status: 'paid', depositPaidAt: now, paidAt: now, reviewedBy: staff, reviewedAt: now, updatedAt: now, payments: [...(current.payments ?? []), payment('full', current.total, method, staff)] };
      }
      if (current.status === 'deposit_paid' || current.paying === 'balance') {
        return { status: 'paid', paidAt: now, updatedAt: now, payments: [...(current.payments ?? []), payment('balance', current.balance, method, staff)] };
      }
      return null;
    },
    activity: { text: `Paid in full${methodText(method)}`, tone: 'good' },
  }, after);

  const cancel = (after?: () => void) => run({
    change: (current) => (WAITING_STATUSES.includes(current.status) && current.paying !== 'balance' ? { status: 'cancelled', updatedAt: new Date().toISOString() } : null),
    activity: { text: 'Invoice cancelled', tone: 'bad' },
  }, () => after?.());

  /** Sets a paid invoice aside (a test or a mistake): it stays on record but leaves every total. Undo puts it back. */
  const setVoided = (voided: boolean, after?: () => void) => run({
    change: (current) => {
      if (voided) {
        if (current.voidedAt || !(current.depositPaidAt || current.paidAt || ['deposit_paid', 'paid', 'order_created'].includes(current.status))) return null;
        return { voidedAt: new Date().toISOString(), voidedBy: staff, updatedAt: new Date().toISOString() };
      }
      if (!current.voidedAt) return null;
      return { voidedAt: undefined, voidedBy: undefined, updatedAt: new Date().toISOString() };
    },
    activity: voided ? { text: 'Payment voided. Left out of your totals', tone: 'bad' } : { text: 'Void undone. Back in your totals', tone: 'neutral' },
  }, () => after?.());

  /** Notes that it was sent, so the list can tell "Not sent" from "Not paid yet". */
  const noteSent = (text: string) => run({ change: () => ({}), activity: { text } }, undefined, true);

  return { confirmDeposit, rejectReceipt, balanceReceived, paidInFull, cancel, setVoided, noteSent, busy: change.isPending, problem };
}
