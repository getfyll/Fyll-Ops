import { formatCurrency } from '@/lib/state/fyll-store';
import { buildQuoteUrl, getQuoteEffectiveStatus, type Quote, type QuoteItem, type QuoteStatus } from '@/lib/quotes';

// Fyll Services invoices. An invoice is a quote row (same table, same public page, same receipt upload and
// "receipt received" alert) that skips the accept step: it is saved as 'accepted', so the customer's link opens
// straight on "Pay deposit". Its number starts with INV-, which is how the public page and the Payments tab
// tell it apart without a database change.
//
// Steps: accepted (waiting for the deposit) → proof_submitted (receipt to check) → deposit_paid → paid.
// proof_rejected sends the customer back to upload again; cancelled closes it.

export const INVOICE_PREFIX = 'INV-';

export const isInvoice = (quote: Pick<Quote, 'quoteNumber'>) => (quote.quoteNumber ?? '').toUpperCase().startsWith(INVOICE_PREFIX);

export const nextInvoiceNumber = (quotes: Pick<Quote, 'quoteNumber'>[]) => {
  const highest = quotes.filter(isInvoice).reduce((max, quote) => {
    const value = Number(/(\d+)$/.exec(quote.quoteNumber)?.[1]);
    return Number.isFinite(value) && value > max ? value : max;
  }, 1000);
  return `${INVOICE_PREFIX}${highest + 1}`;
};

export type InvoiceStage = 'waiting' | 'check' | 'deposit_paid' | 'paid' | 'closed';

export const invoiceStage = (quote: Pick<Quote, 'status' | 'validUntil'> & { paying?: Quote['paying']; voidedAt?: string }): InvoiceStage => {
  // Voided: kept on record, but nothing is collected or owed, so every total leaves it out.
  if (quote.voidedAt) return 'closed';
  const status: QuoteStatus = getQuoteEffectiveStatus(quote);
  if (status === 'proof_submitted') return 'check';
  // A balance receipt that was turned down: the deposit is still in, the balance is still owed.
  if (status === 'proof_rejected' && quote.paying === 'balance') return 'deposit_paid';
  if (status === 'deposit_paid') return 'deposit_paid';
  if (status === 'paid' || status === 'order_created') return 'paid';
  if (status === 'cancelled' || status === 'declined' || status === 'expired') return 'closed';
  return 'waiting';
};

export const INVOICE_STAGE_LABEL: Record<InvoiceStage, string> = {
  waiting: 'Waiting for deposit',
  check: 'Check the receipt',
  deposit_paid: 'Deposit paid',
  paid: 'Paid in full',
  closed: 'Cancelled',
};

export const INVOICE_STAGE_TONE: Record<InvoiceStage, 'awaiting' | 'review' | 'verified' | 'closed'> = {
  waiting: 'awaiting',
  check: 'review',
  deposit_paid: 'verified',
  paid: 'verified',
  closed: 'closed',
};

/** A full payment is a deposit of the whole total, so the receipt step works the same either way. */
export const isPayInFull = (quote: Pick<Quote, 'depositAmount' | 'total'>) => quote.depositAmount >= quote.total;

/** Money the business has confirmed so far on this invoice. */
export const invoiceCollected = (quote: Pick<Quote, 'status' | 'validUntil' | 'depositAmount' | 'total'> & { paying?: Quote['paying']; voidedAt?: string }) => {
  const stage = invoiceStage(quote);
  if (stage === 'paid') return quote.total;
  if (stage === 'deposit_paid' || (stage === 'check' && quote.paying === 'balance')) return quote.depositAmount;
  return 0;
};

/** The balance was already asked for (on WhatsApp or by email), so the next send is a reminder. */
export const balanceAsked = (quote: Pick<Quote, 'activity'>) => (quote.activity ?? []).some((entry) => /^Balance (request|reminder)/.test(entry.text));

/** True while the customer is paying what is left after the deposit. */
export const isBalancePayment = (quote: Pick<Quote, 'status' | 'validUntil'> & { paying?: Quote['paying'] }) => {
  const stage = invoiceStage(quote);
  return stage === 'deposit_paid' || (stage === 'check' && quote.paying === 'balance');
};

/** The amount the customer is paying now: the balance once the deposit is in, else the deposit (or the whole total). */
export const amountDue = (quote: Pick<Quote, 'status' | 'validUntil' | 'depositAmount' | 'balance'> & { paying?: Quote['paying'] }) => (
  isBalancePayment(quote) ? quote.balance : quote.depositAmount
);

export interface InvoiceTotals { total: number; depositAmount: number; balance: number; depositPercent: number }

/** The deposit is a typed amount, not a percentage. Empty or zero means pay in full. */
export const invoiceTotals = (items: Pick<QuoteItem, 'quantity' | 'unitPrice'>[], deposit: number): InvoiceTotals => {
  const total = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const depositAmount = deposit > 0 ? Math.min(Math.round(deposit), total) : total;
  return {
    total,
    depositAmount,
    balance: total - depositAmount,
    depositPercent: total > 0 ? Math.round((depositAmount / total) * 100) : 100,
  };
};

export const checkInvoice = (input: { customerName: string; items: Pick<QuoteItem, 'quantity' | 'unitPrice'>[]; deposit: number; hasBankAccount: boolean }): string => {
  const total = input.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  if (input.customerName.trim().length < 2) return 'Add the customer’s name.';
  if (!input.items.length || total <= 0) return 'Add what you are charging for, with a price.';
  if (input.deposit > total) return 'The deposit cannot be more than the total.';
  if (!input.hasBankAccount) return 'Add the bank account customers pay into first.';
  return '';
};

const firstName = (name: string) => name.trim().split(/\s+/)[0] || 'there';

type LinkBusiness = { businessName?: string | null; businessSlug?: string | null };

export const buildInvoiceMessage = (quote: Pick<Quote, 'id' | 'customerName' | 'total' | 'depositAmount' | 'quoteNumber'>, businessName: string, business: LinkBusiness) => {
  const link = buildQuoteUrl(quote.id, business);
  const amount = isPayInFull(quote)
    ? `${formatCurrency(quote.total)}`
    : `${formatCurrency(quote.total)}. A deposit of ${formatCurrency(quote.depositAmount)} gets us started`;
  return `Hi ${firstName(quote.customerName)}, here is your invoice ${quote.quoteNumber} from ${businessName}: ${amount}. See it and pay here: ${link}`;
};

export const buildInvoiceReminder = (quote: Pick<Quote, 'id' | 'customerName' | 'depositAmount' | 'total' | 'quoteNumber'>, businessName: string, business: LinkBusiness) => {
  const what = isPayInFull(quote) ? 'payment' : 'deposit';
  return `Hi ${firstName(quote.customerName)}, a quick reminder about the ${formatCurrency(quote.depositAmount)} ${what} for invoice ${quote.quoteNumber} from ${businessName}. You can pay here: ${buildQuoteUrl(quote.id, business)}`;
};

export const buildBalanceMessage = (quote: Pick<Quote, 'customerName' | 'balance' | 'quoteNumber'>, businessName: string) => (
  `Hi ${firstName(quote.customerName)}, thank you for your deposit. The balance on invoice ${quote.quoteNumber} from ${businessName} is ${formatCurrency(quote.balance)}.`
);

/** Newest first, with receipts to check on top. */
export const sortInvoices = <T extends Pick<Quote, 'status' | 'validUntil' | 'createdAt'>>(invoices: T[]) => {
  const rank: Record<InvoiceStage, number> = { check: 0, waiting: 1, deposit_paid: 2, paid: 3, closed: 4 };
  return [...invoices].sort((a, b) => rank[invoiceStage(a)] - rank[invoiceStage(b)] || b.createdAt.localeCompare(a.createdAt));
};

const sameMonth = (iso: string | undefined, now: Date) => {
  if (!iso) return false;
  const date = new Date(iso);
  return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
};

/** Money confirmed this month (each deposit on the day it was confirmed, each balance on the day it came) and money still to come. */
export const invoiceMoney = (invoices: Quote[], now = new Date()) => {
  let collected = 0;
  let toCome = 0;
  invoices.forEach((invoice) => {
    const stage = invoiceStage(invoice);
    if (stage === 'closed') return;
    if (sameMonth(invoice.depositPaidAt, now)) collected += invoice.depositAmount;
    if (invoice.balance > 0 && sameMonth(invoice.paidAt, now)) collected += invoice.balance;
    toCome += invoice.total - invoiceCollected(invoice);
  });
  return { collected, toCome };
};
