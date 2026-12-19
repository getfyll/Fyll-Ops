import { splitBillNote, type BillLine } from '@/lib/social-checkout-bill';

// The New bill screen is one note: the seller types or pastes the bill the way they would in WhatsApp.
// Fyll reads the customer's name and number, the delivery line and the priced lines out of it, then saves
// plain bill text in the same shape as always ("2x Gold hoop earrings 8,500"), so the customer's payment
// page and "Money received" read it exactly as before.

export type DeliveryMode = 'delivery' | 'pickup';
export type ReadBill = {
  items: BillLine[];
  itemsTotal: number;
  customerName: string;
  customerPhone: string;
  deliveryMode: DeliveryMode | null; // null: the note says nothing about delivery
  deliveryArea: string;
  deliveryFee: number;
  /** The note without the name, number and delivery lines: what is saved for the customer to see. */
  body: string;
};

const DELIVERY_LINE = /^(delivery|shipping|dispatch|waybill|way bill|logistics|rider|transport)\b/i;
const PICKUP_LINE = /^(pick ?up|pickup|collection|collect|self pick)\b/i;
const NAME_LABEL = /^(name|customer|client|recipient|receiver|deliver to|for)\s*[:\-–]\s*/i;
const PHONE_LABEL = /^(phone|number|no|tel|whatsapp|wa|contact|mobile)\.?\s*[:\-–]?\s*/i;
// Nigerian mobile numbers: 080..., 070..., 090..., 081..., or the same with 234 in front. Bank accounts are 10 digits, so they never match.
const PHONE = /(?:\+?234|0)[789][01]\d{8}/;
const NAME_ONLY = /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ.'’-]*(?:\s+[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ.'’-]*){0,3}$/;

const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim();
const plain = (value: number) => value.toLocaleString('en-NG', { maximumFractionDigits: 2 });
export const readMoney = (value: string): number => {
  const amount = Number(value.replace(/[^\d.]/g, ''));
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : 0;
};

const findPhone = (line: string): string | null => {
  const match = line.replace(/[\s().-]/g, '').match(PHONE);
  return match ? match[0] : null;
};
/** A line that is only a phone number, maybe with a label or a name in front ("Tola 0803 123 4567"). */
const splitPhoneLine = (line: string): { phone: string; rest: string } | null => {
  const phone = findPhone(line);
  if (!phone) return null;
  const rest = oneLine(line.replace(/(?:\+?234|0)[\d\s().-]{9,16}\d/, ' ').replace(PHONE_LABEL, '').replace(/[,:;–-]+$/, ''));
  return rest === '' || NAME_ONLY.test(rest) ? { phone, rest } : null;
};

export function readBill(text: string, currencySymbol: string): ReadBill {
  const raw = (text ?? '').split('\n').map((line) => line.trim());
  const used = new Set<number>();
  let customerName = '';
  let customerPhone = '';

  raw.forEach((line, index) => {
    if (customerName || !NAME_LABEL.test(line)) return;
    const value = oneLine(line.replace(NAME_LABEL, ''));
    const phoneLine = splitPhoneLine(value);
    if (phoneLine) { customerPhone ||= phoneLine.phone; customerName = phoneLine.rest; used.add(index); }
    else if (NAME_ONLY.test(value)) { customerName = value; used.add(index); }
  });
  raw.forEach((line, index) => {
    if (customerPhone || used.has(index)) return;
    const phoneLine = splitPhoneLine(line);
    if (!phoneLine) return;
    customerPhone = phoneLine.phone;
    used.add(index);
    if (phoneLine.rest && !customerName) customerName = phoneLine.rest;
    if (customerName) return;
    // An unlabelled name only counts right next to the number, so an address or a product is never taken for one.
    [index - 1, index + 1].some((near) => {
      const candidate = raw[near];
      if (!candidate || used.has(near) || !NAME_ONLY.test(candidate) || DELIVERY_LINE.test(candidate) || PICKUP_LINE.test(candidate)) return false;
      customerName = oneLine(candidate);
      used.add(near);
      return true;
    });
  });

  let deliveryMode: DeliveryMode | null = null;
  let deliveryArea = '';
  let deliveryFee = 0;
  const items: BillLine[] = [];
  const bodyLines: string[] = [];
  const areaFrom = (value: string) => oneLine(value.replace(DELIVERY_LINE, '').replace(/^[\s:–-]+/, '').replace(/\bfee\b/i, ''));
  raw.forEach((line, index) => {
    if (!line || used.has(index)) return;
    const priced = splitBillNote(line, currencySymbol).lines[0];
    if (priced && priced.qty === null && DELIVERY_LINE.test(priced.name)) {
      deliveryMode = 'delivery';
      deliveryFee += priced.amount;
      deliveryArea ||= areaFrom(priced.name);
      return;
    }
    if (!priced && DELIVERY_LINE.test(line)) { deliveryMode = 'delivery'; deliveryArea ||= areaFrom(line); return; }
    if (!priced && PICKUP_LINE.test(line)) { deliveryMode = 'pickup'; return; }
    if (priced) items.push(priced);
    bodyLines.push(line);
  });

  return {
    items,
    itemsTotal: items.reduce((sum, line) => sum + line.amount, 0),
    customerName,
    customerPhone,
    deliveryMode,
    deliveryArea,
    deliveryFee,
    body: bodyLines.join('\n'),
  };
}

/** What is saved and sent: the note's own lines, then one delivery (or pickup) line from the Delivery fields. */
export function composeBillNote(body: string, delivery: { mode: DeliveryMode; area: string; fee: number }): string {
  const lines = body.split('\n').map((line) => line.trim()).filter(Boolean);
  const area = oneLine(delivery.area);
  if (delivery.mode === 'pickup') lines.push('Pickup');
  else if (delivery.fee > 0 || area) lines.push([`Delivery${area ? ` ${area}` : ''}`, delivery.fee > 0 ? plain(delivery.fee) : ''].filter(Boolean).join(' '));
  return lines.join('\n');
}
