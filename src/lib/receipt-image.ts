import { readBill } from '@/lib/bill-draft';
import { buildReceiptUrl } from '@/lib/fyll-pay-receipt';

// What goes on the receipt picture a seller sends their customer. It follows the Fyll Pay receipt
// (pay.fyll.app/r/{code}) so both look and read the same: same rows, same wording, same item rules.

export type ReceiptLine = { label: string; amount: number | null };

export type ReceiptSpec = {
  businessName: string;
  logoUrl: string | null;
  amount: number;
  paidBy: string;
  date: string;
  method: string;
  orderNumber: string | null;
  receiptNo: string;
  lines: ReceiptLine[];
  verifyUrl: string; // '' = no live receipt to check (credit receipts): no QR
  // Fyll Lite credit receipts use the same picture with their own words. Left out, a paid receipt reads as always.
  pill?: string; // default "Paid · confirmed by {business}"
  paidByLabel?: string; // default "Paid by"
  totalLabel?: string; // default "Total paid"
  afterTotal?: [string, string][]; // rows under the total, e.g. Now owes / Due
  brand?: string; // the word beside the fyll mark, default "Pay"
};

export type ReceiptInput = {
  code: string;
  amount: number;
  businessName: string;
  logoUrl?: string | null;
  customerName?: string | null;
  paidAt?: string | null;
  bankName?: string | null;
  accountNumber?: string | null;
  orderNumber?: string | null;
  billNote?: string | null;
  currencySymbol: string;
};

// "19 Dec 2026 · 12:22pm" in Lagos time, whatever the reader's time zone (as Fyll Pay does).
export function formatReceiptDate(iso: string | null | undefined, timeZone = 'Africa/Lagos'): string {
  const date = iso ? new Date(iso) : new Date();
  if (!Number.isFinite(date.getTime())) return '';
  const day = new Intl.DateTimeFormat('en-GB', { timeZone, day: 'numeric', month: 'short', year: 'numeric' }).format(date);
  const time = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit', hour12: true })
    .format(date)
    .replace(/\s/g, '')
    .toLowerCase();
  return `${day} · ${time}`;
}

const sameMoney = (a: number, b: number) => Math.abs(a - b) < 0.005;

/**
 * The bill's lines, only when they add up to what was paid (Fyll Pay's rule). A bare "Pickup" line is a label,
 * not an item. Otherwise one line: the note, or "Payment".
 */
export function receiptLines(billNote: string, amount: number, currencySymbol: string): ReceiptLine[] {
  const bill = readBill(billNote ?? '', currencySymbol);
  const delivery = bill.deliveryMode === 'delivery' ? bill.deliveryFee : 0;
  if (bill.items.length > 0 && sameMoney(bill.itemsTotal + delivery, amount)) {
    const lines: ReceiptLine[] = bill.items.map((item) => ({
      label: item.qty && item.qty > 1 ? `${item.name} × ${item.qty}` : item.name,
      amount: item.amount,
    }));
    if (bill.deliveryMode === 'delivery' && delivery > 0) lines.push({ label: bill.deliveryArea ? `Delivery · ${bill.deliveryArea}` : 'Delivery', amount: delivery });
    if (bill.deliveryMode === 'pickup') lines.push({ label: 'Pickup', amount: null });
    return lines;
  }
  const note = (billNote ?? '').replace(/\s+/g, ' ').trim();
  return [{ label: note || 'Payment', amount }];
}

export function buildReceiptSpec(input: ReceiptInput): ReceiptSpec {
  const digits = (input.accountNumber ?? '').replace(/\D/g, '');
  const bank = input.bankName?.trim();
  return {
    businessName: input.businessName.trim() || 'Your seller',
    logoUrl: input.logoUrl ?? null,
    amount: input.amount,
    paidBy: input.customerName?.trim() || 'Customer',
    date: formatReceiptDate(input.paidAt),
    // The business's bank and the last 4 digits only: the picture can be passed around.
    method: bank ? `Bank transfer to ${bank}${digits.length >= 4 ? ` ·· ${digits.slice(-4)}` : ''}` : 'Bank transfer',
    orderNumber: input.orderNumber?.trim() || null,
    receiptNo: `FR-${input.code.trim().toUpperCase()}`,
    lines: receiptLines(input.billNote ?? '', input.amount, input.currencySymbol),
    verifyUrl: buildReceiptUrl(input.code),
  };
}

export const receiptFileName = (spec: ReceiptSpec) =>
  `${spec.businessName.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'Fyll'}-receipt-${spec.receiptNo}.png`;
