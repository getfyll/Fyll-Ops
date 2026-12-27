import type { ReceiptLine, ReceiptSpec } from '@/lib/receipt-image';
import { formatReceiptDate } from '@/lib/receipt-image';
import { invoiceStage } from '@/lib/invoices';
import { buildQuoteUrl, type InvoicePayment, type Quote } from '@/lib/quotes';

// The receipt for a Fyll Services invoice payment: the same picture as Fyll Ops' payment-link receipt
// (receipt-image.ts and SendReceiptCard), one per payment, so a deposit and the balance each get their own.

/** Every payment on the invoice, oldest first. Invoices from before payments were saved get them from their status. */
export function invoicePaymentList(invoice: Quote): InvoicePayment[] {
  if (invoice.payments?.length) return invoice.payments;
  const stage = invoiceStage(invoice);
  const deposit: InvoicePayment = { id: `${invoice.id}-1`, kind: invoice.depositAmount >= invoice.total ? 'full' : 'deposit', amount: invoice.depositAmount, method: 'Fyll Pay', at: invoice.depositPaidAt ?? invoice.reviewedAt ?? invoice.updatedAt };
  if (stage === 'deposit_paid') return [deposit];
  if (invoice.status === 'paid') {
    if (invoice.depositAmount >= invoice.total || !invoice.depositPaidAt) return [{ ...deposit, kind: 'full', amount: invoice.total, at: invoice.paidAt ?? deposit.at }];
    return [deposit, { id: `${invoice.id}-2`, kind: 'balance', amount: invoice.balance, method: 'Fyll Pay', at: invoice.paidAt ?? invoice.updatedAt }];
  }
  return [];
}

const methodText = (payment: InvoicePayment, invoice: Quote) => {
  if (payment.method === 'Cash') return 'Cash';
  if (payment.method === 'Card') return 'Card or POS';
  const bank = invoice.bankAccount?.bankName?.trim();
  const digits = (invoice.bankAccount?.accountNumber ?? '').replace(/\D/g, '');
  // The business's bank and the last 4 digits only: the picture can be passed around.
  return bank ? `Bank transfer to ${bank}${digits.length >= 4 ? ` ·· ${digits.slice(-4)}` : ''}` : 'Bank transfer';
};

/** What was still owed once this payment was in. */
export const leftAfter = (invoice: Quote, payment: InvoicePayment) => {
  const list = invoicePaymentList(invoice);
  const upTo = list.slice(0, list.findIndex((item) => item.id === payment.id) + 1);
  return Math.max(0, invoice.total - upTo.reduce((sum, item) => sum + item.amount, 0));
};

export function invoiceReceiptSpec(
  invoice: Quote,
  payment: InvoicePayment,
  business: { businessName: string; businessSlug?: string | null; logoUrl: string | null },
  formatMoney: (value: number) => string,
): ReceiptSpec {
  const list = invoicePaymentList(invoice);
  const index = Math.max(0, list.findIndex((item) => item.id === payment.id));
  const itemsTotal = invoice.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const left = leftAfter(invoice, payment);
  const what = invoice.items[0]?.name ?? 'your order';
  // The invoice's own lines when this one payment covers all of it; otherwise what the payment was for.
  const lines: ReceiptLine[] = payment.kind === 'full' && Math.abs(itemsTotal - payment.amount) < 0.005
    ? invoice.items.map((item) => ({ label: item.quantity > 1 ? `${item.name} × ${item.quantity}` : item.name, amount: item.unitPrice * item.quantity }))
    : [{ label: `${payment.kind === 'deposit' ? 'Deposit' : payment.kind === 'balance' ? 'Balance' : 'Payment'} for ${what}`, amount: payment.amount }];
  if (left > 0) lines.push({ label: `Left to pay: ${formatMoney(left)}`, amount: null });
  return {
    businessName: business.businessName.trim() || 'Your seller',
    logoUrl: business.logoUrl,
    amount: payment.amount,
    paidBy: invoice.customerName.trim() || 'Customer',
    date: formatReceiptDate(payment.at),
    method: methodText(payment, invoice),
    orderNumber: invoice.quoteNumber,
    receiptNo: `FR-${invoice.quoteNumber}${list.length > 1 ? `-${index + 1}` : ''}`,
    lines,
    // Scanning it opens the invoice's Fyll Pay page, which shows what is paid.
    verifyUrl: buildQuoteUrl(invoice.id, { businessName: business.businessName, businessSlug: business.businessSlug ?? undefined }),
  };
}

export function invoiceReceiptMessage(invoice: Quote, payment: InvoicePayment, businessName: string, formatMoney: (value: number) => string) {
  const first = invoice.customerName.trim().split(/\s+/)[0] || 'there';
  const left = leftAfter(invoice, payment);
  return `Hi ${first}, thank you! Here is your receipt for ${formatMoney(payment.amount)}${businessName ? ` from ${businessName}` : ''}.${left > 0 ? ` ${formatMoney(left)} is left to pay.` : ' You are all paid up.'}`;
}
