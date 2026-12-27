import { useEffect, useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import { bankAccountSnapshot } from '@/lib/bank-account-regions';
import { bookingDepositDue, bookingDue, bookingPaid, type Booking, type BookingPayment } from '@/lib/bookings';
import { generateCheckoutCode } from '@/lib/generateCheckoutCode';
import { invoiceCollected, invoiceStage, nextInvoiceNumber } from '@/lib/invoices';
import { useChangeInvoice, useInvoices, useSaveInvoice } from '@/lib/invoices-api';
import { newQuoteActivity, type Quote } from '@/lib/quotes';
import { useChangeBooking } from '@/lib/services-api';
import useAuthStore from '@/lib/state/auth-store';
import useFyllStore, { type BankAccount } from '@/lib/state/fyll-store';
import { supabase } from '@/lib/supabase';
import { supabaseSettings } from '@/lib/supabase/settings';

// A booking's money lives on its invoice: one per booking with a price, made when it is booked (or once a price
// is set). Fyll Pay, cash, card or a transfer, every payment is saved on the invoice, so it shows in Invoices,
// Still owed and the receipt. The booking keeps a copy of those payments so its own page and totals stay simple.

const NO_EXPIRY = '2099-12-31T23:59:59.000Z';
const OPEN_STAGES = ['waiting', 'check', 'deposit_paid'];
const making = new Set<string>(); // bookings whose invoice is being made right now, so it is only made once

/** What to ask for now: the deposit while it is due, else whatever is left. */
export const bookingAskAmount = (booking: Booking) => (bookingDepositDue(booking) > 0 ? bookingDepositDue(booking) : bookingDue(booking));

/** Should this booking get an invoice? Only with a price, something still to pay, and not cancelled or missed. */
export const wantsInvoice = (booking: Booking) => booking.price > 0 && !booking.invoiceId && bookingDue(booking) > 0 && booking.status !== 'cancelled' && booking.status !== 'no_show';

// What the invoice asks for: the whole price with the deposit split out, or (if money was taken before the
// invoice existed) only what is left.
const invoiceMoney = (booking: Booking) => {
  const paid = bookingPaid(booking);
  const total = paid > 0 ? bookingDue(booking) : booking.price;
  const deposit = paid === 0 && booking.depositAmount > 0 ? Math.min(booking.depositAmount, booking.price) : total;
  return { total, deposit, balance: total - deposit, depositPercent: total > 0 ? Math.round((deposit / total) * 100) : 100, name: paid > 0 ? `${booking.serviceName}, what is left` : booking.serviceName };
};

export function useCreateBookingInvoice() {
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const currentUser = useAuthStore((s) => s.currentUser);
  const customers = useFyllStore((s) => s.customers);
  const query = useInvoices();
  const save = useSaveInvoice();
  const changeBooking = useChangeBooking();
  return useMutation({
    mutationFn: async (booking: Booking): Promise<string> => {
      if (booking.invoiceId) return booking.invoiceId;
      if (!businessId) throw new Error('Sign in again to send this.');
      if (bookingDue(booking) <= 0) throw new Error('Nothing is left to pay on this booking.');
      if (making.has(booking.id)) throw new Error('One moment, the invoice is being made.');
      making.add(booking.id);
      try {
        // Another screen (or phone) may have made it a moment ago: use that one instead of a second invoice.
        const { data: existing } = await supabase.from('quotes').select('id, data').eq('business_id', businessId).eq('data->>bookingId', booking.id);
        const live = (existing ?? []).find((row) => !['cancelled', 'expired', 'declined'].includes(String((row.data as Quote | null)?.status ?? '')));
        if (live) {
          await changeBooking.mutateAsync({ id: booking.id, change: (current) => ({ ...current, invoiceId: String(live.id) }) });
          return String(live.id);
        }
        const accounts = (await supabaseSettings.fetchSettings<BankAccount>('payment_accounts', businessId)).map((row) => row.data);
        const bank = accounts.find((account) => account.isDefault) ?? accounts[0];
        if (!bank) throw new Error('Add the bank account customers pay into first. It is in More, Bank accounts.');
        const money = invoiceMoney(booking);
        const customer = booking.customerId ? customers.find((item) => item.id === booking.customerId) : undefined;
        const now = new Date().toISOString();
        const invoice: Quote = {
          id: await generateCheckoutCode(),
          businessId,
          quoteNumber: nextInvoiceNumber(query.invoices),
          status: 'accepted',
          customerName: booking.customerName,
          customerPhone: booking.customerPhone,
          customerEmail: customer?.email?.trim() || undefined,
          ...(booking.customerId ? { customerId: booking.customerId } : {}),
          items: [{ id: 'booking', name: money.name, quantity: 1, unitPrice: money.total, unitCost: 0, custom: true }],
          total: money.total,
          depositPercent: money.depositPercent,
          depositAmount: money.deposit,
          balance: money.balance,
          validUntil: NO_EXPIRY,
          bankAccount: bankAccountSnapshot(bank),
          bookingId: booking.id,
          payments: [],
          createdBy: currentUser?.name ?? 'Staff',
          createdByUserId: currentUser?.id ?? '',
          createdAt: now,
          updatedAt: now,
          acceptedAt: now,
          activity: [newQuoteActivity('Invoice made for a booking')],
        };
        await save.mutateAsync(invoice);
        await changeBooking.mutateAsync({ id: booking.id, change: (current) => ({ ...current, invoiceId: invoice.id }) });
        return invoice.id;
      } finally {
        making.delete(booking.id);
      }
    },
  });
}

export function useBookingInvoice(booking: Booking) {
  const query = useInvoices();
  const make = useCreateBookingInvoice();
  const changeInvoice = useChangeInvoice();
  const changeBooking = useChangeBooking();
  const invoice = booking.invoiceId ? query.invoices.find((item) => item.id === booking.invoiceId) : undefined;
  const stage = invoice ? invoiceStage(invoice) : null;
  // A linked invoice that is still open (not paid in full or cancelled).
  const openInvoice = invoice && stage && OPEN_STAGES.includes(stage) ? invoice : undefined;

  const create = useMutation({ mutationFn: async () => make.mutateAsync(booking) });

  // A booking made before this, or one whose price was only just set: make its invoice quietly. No bank
  // account yet is fine; it is made later, when they ask for money.
  const tried = useRef<string>('');
  const makeQuietly = make.mutate;
  const needsOne = wantsInvoice(booking) && query.isFetched;
  useEffect(() => {
    if (!needsOne || tried.current === booking.id) return;
    tried.current = booking.id;
    makeQuietly(booking, { onError: () => undefined });
  }, [needsOne, booking, makeQuietly]);

  // Price or deposit changed before anything was paid: the invoice follows.
  const money = invoiceMoney(booking);
  const outOfStep = Boolean(invoice && stage === 'waiting' && !(invoice.payments ?? []).length && bookingPaid(booking) === 0 && booking.price > 0
    && (invoice.total !== money.total || invoice.depositAmount !== money.deposit || invoice.items[0]?.name !== money.name));
  const updateInvoice = changeInvoice.mutate;
  const followed = useRef<string>('');
  useEffect(() => {
    if (!invoice || !outOfStep) return;
    const key = `${invoice.id}:${money.total}:${money.deposit}:${money.name}`;
    if (followed.current === key) return;
    followed.current = key;
    updateInvoice({
      id: invoice.id,
      change: (current) => (current.status === 'accepted' && !(current.payments ?? []).length ? {
        items: [{ id: 'booking', name: money.name, quantity: 1, unitPrice: money.total, unitCost: 0, custom: true }],
        total: money.total, depositAmount: money.deposit, balance: money.balance, depositPercent: money.depositPercent, updatedAt: new Date().toISOString(),
      } : null),
      activity: { text: 'Updated to match the booking' },
    });
  }, [invoice, outOfStep, money.total, money.deposit, money.balance, money.depositPercent, money.name, updateInvoice]);

  // Payments saved on the invoice are copied onto the booking, once each (same id).
  const mutateBooking = changeBooking.mutate;
  const recorded = useRef<string>('');
  const invoicePayments = invoice?.payments ?? [];
  const missingIds = invoicePayments.filter((payment) => !(booking.payments ?? []).some((item) => item.id === payment.id)).map((payment) => payment.id).join(',');
  // Invoices from before payments were listed only say how much was confirmed.
  const collected = invoice ? invoiceCollected(invoice) : 0;
  const legacyExtra = invoice && !invoicePayments.length ? collected - (booking.invoicePaid ?? 0) : 0;
  useEffect(() => {
    if (!invoice || (!missingIds && legacyExtra <= 0)) return;
    const key = `${invoice.id}:${missingIds}:${legacyExtra}`;
    if (recorded.current === key) return;
    recorded.current = key;
    mutateBooking({
      id: booking.id,
      change: (current) => {
        const have = new Set((current.payments ?? []).map((item) => item.id));
        const copies: BookingPayment[] = (invoice.payments ?? []).filter((item) => !have.has(item.id)).map((item) => ({
          id: item.id,
          kind: item.kind === 'deposit' ? 'deposit' : 'balance',
          amount: item.amount,
          method: item.method === 'Fyll Pay' ? 'Transfer' : item.method,
          at: item.at,
          by: item.method === 'Fyll Pay' ? 'Fyll Pay' : item.by,
        }));
        const legacy = !(invoice.payments ?? []).length ? Math.min(collected - (current.invoicePaid ?? 0), bookingDue(current)) : 0;
        if (legacy > 0) {
          copies.push({ id: `pay-${Date.now().toString(36)}`, kind: bookingDepositDue(current) > 0 ? 'deposit' : 'balance', amount: legacy, method: 'Transfer', at: new Date().toISOString(), by: 'Fyll Pay' });
        }
        if (!copies.length) return { ...current, invoicePaid: collected };
        return { ...current, payments: [...(current.payments ?? []), ...copies], invoicePaid: collected };
      },
    });
  }, [invoice, missingIds, legacyExtra, collected, booking.id, mutateBooking]);

  return { invoice, openInvoice, stage, create };
}
