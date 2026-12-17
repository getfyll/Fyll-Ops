import { splitBillNote } from '@/lib/social-checkout-bill';

// Turns the free text of a bill into order lines. The order total always equals the amount on the payment link:
// whatever the lines do not explain becomes an extra charge (or a discount when the lines add up to more).

export type BillOrderItem = { name: string; quantity: number; unitPrice: number };

export type BillOrderPlan = {
  items: BillOrderItem[];
  deliveryFee: number;
  additionalCharges: number;
  discountAmount: number;
  subtotal: number;
  totalAmount: number;
};

export const READY_DAY_CHOICES = [1, 3, 5, 7] as const;
export const DEFAULT_READY_DAYS = 3;
export const MAX_READY_DAYS = 120;

/** Whole working days from what the seller typed, or null when it is not a usable number. */
export const parseReadyDays = (value: string): number | null => {
  const trimmed = value.trim();
  if (!/^\d{1,3}$/.test(trimmed)) return null;
  const days = Number(trimmed);
  return days >= 1 && days <= MAX_READY_DAYS ? days : null;
};

const DELIVERY_LINE = /^(delivery|shipping|dispatch|waybill|way bill|logistics|rider|transport)\b/i;
// "Call 08012345678" or an account number would otherwise read as a very large price.
const PHONE_OR_ACCOUNT_NUMBER = /(^|\D)(0\d{9,}|\+?234\d{9,})\s*$/;
const FALLBACK_ITEM_NAME = 'Custom order';
const MAX_NAME_LENGTH = 80;

const roundMoney = (value: number) => Math.round(value * 100) / 100;
const cleanName = (value: string) => value.replace(/\s+/g, ' ').replace(/^[-–•*.\s]+|[\s:–-]+$/g, '').slice(0, MAX_NAME_LENGTH).trim();

export function planBillOrder(billNote: string, amount: number, currencySymbol: string): BillOrderPlan {
  const total = roundMoney(Math.max(0, Number(amount) || 0));
  const readable = (billNote ?? '').split('\n').filter((line) => !PHONE_OR_ACCOUNT_NUMBER.test(line)).join('\n');
  const { lines, note } = splitBillNote(readable, currencySymbol);

  let deliveryFee = 0;
  const items: BillOrderItem[] = [];
  lines.forEach((line) => {
    if (line.qty === null && DELIVERY_LINE.test(line.name)) {
      deliveryFee = roundMoney(deliveryFee + line.amount);
      return;
    }
    const quantity = Math.max(1, line.qty ?? 1);
    items.push({ name: cleanName(line.name) || FALLBACK_ITEM_NAME, quantity, unitPrice: roundMoney(line.amount / quantity) });
  });

  if (items.length === 0) {
    // No priced lines ("Red dress for Tola"): one item, worth the whole payment less any delivery.
    if (deliveryFee >= total) deliveryFee = 0;
    const firstLine = cleanName(note.split('\n')[0] ?? '');
    items.push({ name: firstLine || FALLBACK_ITEM_NAME, quantity: 1, unitPrice: roundMoney(total - deliveryFee) });
  }

  const subtotal = roundMoney(items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0));
  const difference = roundMoney(total - subtotal - deliveryFee);
  return {
    items,
    deliveryFee,
    additionalCharges: difference > 0 ? difference : 0,
    discountAmount: difference < 0 ? -difference : 0,
    subtotal,
    totalAmount: total,
  };
}
