import { describe, expect, test } from 'bun:test';
import { planForGoals, toggleGoal } from '../src/lib/start-goals';
import { greetingFor, groupLiteRows, type LiteRow } from '../src/lib/lite-rows';

const now = new Date(2026, 11, 17, 15, 0);
const row = (id: string, date: Date | null, needsAction = false): LiteRow => ({
  id, name: id, amount: 1, detail: '', label: '', tone: 'awaiting', needsAction, createdAtMs: date?.getTime() ?? 0,
});

describe('Fyll Lite lists', () => {
  test('rows sit under the day they were made, newest first, with waiting rows on top', () => {
    const groups = groupLiteRows([
      row('monday', new Date(2026, 11, 14, 9)),
      row('early', new Date(2026, 11, 17, 8)),
      row('unknown', null),
      row('late', new Date(2026, 11, 17, 14)),
      row('yesterday', new Date(2026, 11, 16, 23, 59)),
      row('old', new Date(2025, 4, 2)),
      row('waiting', new Date(2026, 11, 1), true),
    ], 'Needs you', Infinity, now);
    expect(groups.map((group) => [group.title, group.rows.map((entry) => entry.id)])).toEqual([
      ['Needs you', ['waiting']],
      ['Today', ['late', 'early']],
      ['Yesterday', ['yesterday']],
      ['Mon 14 Dec', ['monday']],
      ['2 May 2025', ['old']],
      ['Earlier', ['unknown']],
    ]);
    expect(new Set(groups.map((group) => group.key)).size).toBe(groups.length);
  });

  test('the limit counts rows, not days', () => {
    const groups = groupLiteRows([row('a', now), row('b', now), row('c', new Date(2026, 11, 16))], 'Needs you', 2, now);
    expect(groups.flatMap((group) => group.rows)).toHaveLength(2);
  });

  test('greeting follows the time of day', () => {
    expect([8, 12, 17].map((hour) => greetingFor(new Date(2026, 11, 17, hour)))).toEqual(['Good morning', 'Good afternoon', 'Good evening']);
  });
});

import { composeBillNote, readBill } from '../src/lib/bill-draft';
import { planBillOrder } from '../src/lib/bill-order-plan';
import { parseBill } from '../src/lib/social-checkout-bill';

describe('New bill note', () => {
  const pasted = ['Tola Ade', '0803 123 4567', '2x Gold hoop earrings 8,500', 'Silver chain 6000', 'Delivery Lekki Phase 1 5,000', 'Gift wrap please'].join('\n');

  test('finds the name, number, items and delivery in a pasted chat bill', () => {
    const bill = readBill(pasted, '₦');
    expect([bill.customerName, bill.customerPhone]).toEqual(['Tola Ade', '08031234567']);
    expect(bill.items.map((line) => [line.qty, line.name, line.amount])).toEqual([[2, 'Gold hoop earrings', 17000], [null, 'Silver chain', 6000]]);
    expect([bill.itemsTotal, bill.deliveryMode, bill.deliveryArea, bill.deliveryFee]).toEqual([23000, 'delivery', 'Lekki Phase 1', 5000]);
    expect(bill.body).toBe('2x Gold hoop earrings 8,500\nSilver chain 6000\nGift wrap please');
  });

  test('labels, a name on the same line, and +234 numbers', () => {
    expect(readBill('Name: Chika Obi\nPhone: +234 803 123 4567\nWig 45000', '₦')).toMatchObject({ customerName: 'Chika Obi', customerPhone: '+2348031234567' });
    expect(readBill('Bisi 07012345678\nShoe 20000\npick up', '₦')).toMatchObject({ customerName: 'Bisi', customerPhone: '07012345678', deliveryMode: 'pickup', itemsTotal: 20000 });
  });

  test('never mistakes an address, a product or a bank account for the customer', () => {
    const bill = readBill('Red dress 15000\n12 Admiralty Way\nGTBank 0123456789', '₦');
    expect([bill.customerName, bill.customerPhone]).toEqual(['', '']);
    expect(readBill('Lekki Phase One\nBlue bag 9000', '₦').customerName).toBe('');
  });

  test('the saved bill gives the same total, and Money received the same order', () => {
    const bill = readBill(pasted, '₦');
    const note = composeBillNote(bill.body, { mode: 'delivery', area: bill.deliveryArea, fee: bill.deliveryFee });
    expect(note).toBe('2x Gold hoop earrings 8,500\nSilver chain 6000\nGift wrap please\nDelivery Lekki Phase 1 5,000');
    expect(parseBill(note, '₦').reduce((sum, line) => sum + line.amount, 0)).toBe(28000);
    const plan = planBillOrder(note, 28000, '₦');
    expect(plan.items.map((item) => [item.name, item.quantity, item.unitPrice])).toEqual([['Gold hoop earrings', 2, 8500], ['Silver chain', 1, 6000]]);
    expect([plan.deliveryFee, plan.additionalCharges, plan.discountAmount]).toEqual([5000, 0, 0]);
    expect(composeBillNote('Shoe 20000', { mode: 'pickup', area: '', fee: 0 })).toBe('Shoe 20000\nPickup');
  });
});

describe('receipt picture', () => {
  const { receiptLines, buildReceiptSpec, formatReceiptDate, receiptFileName } = require('../src/lib/receipt-image');

  test('splits a pickup bill into its items, with Pickup as a label', () => {
    const note = 'Duke black 17,000\nPrescription add on: blue light plus antiglare plus photochromic 25,000\nPickup';
    expect(receiptLines(note, 42000, '₦')).toEqual([
      { label: 'Duke black', amount: 17000 },
      { label: 'Prescription add on: blue light plus antiglare plus photochromic', amount: 25000 },
      { label: 'Pickup', amount: null },
    ]);
  });

  test('keeps delivery and quantities, and falls back to one line when it does not add up', () => {
    expect(receiptLines('2x Book 4,000\nDelivery Lekki 3,000', 11000, '₦')).toEqual([
      { label: 'Book × 2', amount: 8000 },
      { label: 'Delivery · Lekki', amount: 3000 },
    ]);
    expect(receiptLines('Book 4,000', 9000, '₦')).toEqual([{ label: 'Book 4,000', amount: 9000 }]);
    expect(receiptLines('', 9000, '₦')).toEqual([{ label: 'Payment', amount: 9000 }]);
  });

  test('shows only the last 4 digits and Lagos time', () => {
    const spec = buildReceiptSpec({ code: '84mr57dgey', amount: 42000, businessName: 'Mint Eyewear', bankName: 'Kuda Bank', accountNumber: '3001717571', paidAt: '2026-12-19T11:22:00Z', currencySymbol: '₦' });
    expect(spec.method).toBe('Bank transfer to Kuda Bank ·· 7571');
    expect(spec.receiptNo).toBe('FR-84MR57DGEY');
    expect(spec.paidBy).toBe('Customer');
    expect(formatReceiptDate('2026-12-19T11:22:00Z')).toBe('19 Dec 2026 · 12:22pm');
    expect(receiptFileName(spec)).toBe('Mint-Eyewear-receipt-FR-84MR57DGEY.png');
  });
});

describe('get started', () => {
  const { normalizeNigerianPhone, isNigerianMobile } = require('../src/lib/nigerian-phone');
  test('reads WhatsApp numbers typed any way', () => {
    expect(normalizeNigerianPhone('0803 555 0142')).toBe('+2348035550142');
    expect(normalizeNigerianPhone('803 555 0142')).toBe('+2348035550142');
    expect(normalizeNigerianPhone('+234 803 555 0142')).toBe('+2348035550142');
    expect(isNigerianMobile('803 555 0142')).toBe(true);
    expect(isNigerianMobile('3001717571')).toBe(false);
  });
});

describe('lite products', () => {
  const { buildLiteProducts, soldLabel } = require('../src/lib/lite-products');
  const product = (id: string, name: string, price: number, extra = {}) => ({ id, name, variants: [{ sellingPrice: price }], ...extra });
  test('most sold first, cancelled orders and services left out', () => {
    const list = buildLiteProducts(
      [product('a', 'Lip balm', 3000), product('b', 'Face serum 30ml', 8500), product('c', 'Facial', 15000, { productType: 'service' })],
      [
        { status: 'Delivered', orderDate: '2026-12-10', items: [{ productId: 'b', quantity: 2 }, { productId: 'a', quantity: 1 }] },
        { status: 'Processing', orderDate: '2026-12-14', items: [{ productId: 'b', quantity: 1 }] },
        { status: 'Cancelled', orderDate: '2026-12-15', items: [{ productId: 'a', quantity: 5 }] },
      ],
    );
    expect(list.map((p: { name: string; timesSold: number }) => `${p.name}:${p.timesSold}`)).toEqual(['Face serum 30ml:3', 'Lip balm:1']);
    expect(soldLabel(0)).toBe('Not sold yet');
    expect(soldLabel(1)).toBe('Sold once');
    expect(soldLabel(14)).toBe('Sold 14×');
  });
});

describe('start goals (Fyll grows with you)', () => {
  test('only "Get paid" starts in Fyll Lite', () => {
    expect(planForGoals(['pay'])).toEqual({ appMode: 'lite', enabledFeatures: {} });
    expect(planForGoals([])).toEqual({ appMode: 'lite', enabledFeatures: {} });
  });
  test('"Run everything" is the full Fyll Ops with every tool on', () => {
    expect(planForGoals(['all'])).toEqual({ appMode: 'full', enabledFeatures: {} });
  });
  test('"Sell online" starts with the storefront on and the extras off', () => {
    const plan = planForGoals(['shop']);
    expect(plan.appMode).toBe('full');
    expect(plan.enabledFeatures.storefront).toBe(true);
    expect(plan.enabledFeatures.delivery).toBe(false);
    expect(plan.enabledFeatures.finance).toBe(false);
  });
  test('"Track stock" hides the storefront too', () => {
    expect(planForGoals(['stock', 'pay']).enabledFeatures.storefront).toBe(false);
  });
  test('"Run everything" and the focused picks exclude each other', () => {
    expect(toggleGoal(['pay', 'shop'], 'all')).toEqual(['all']);
    expect(toggleGoal(['all'], 'stock')).toEqual(['stock']);
    expect(toggleGoal(['pay', 'shop'], 'pay')).toEqual(['shop']);
  });
});

import { pickToolSuggestion } from '../src/lib/tool-suggestions';
import { DEFAULT_BUSINESS_FEATURE_ACCESS } from '../src/lib/feature-access';

describe('turn this on suggestions', () => {
  const all = { ...DEFAULT_BUSINESS_FEATURE_ACCESS };
  const off = { ...all, storefront: false, delivery: false, tasks: false };
  const none = new Set<string>();
  test('suggests nothing for a new business', () => {
    expect(pickToolSuggestion({ orders: 0, products: 0, customers: 0, team: 1 }, off, all, none)).toBeNull();
  });
  test('suggests the shop once there are enough products', () => {
    expect(pickToolSuggestion({ orders: 0, products: 12, customers: 0, team: 1 }, off, all, none)?.key).toBe('storefront');
  });
  test('skips dismissed, already-on and Fyll-blocked tools', () => {
    const stats = { orders: 25, products: 12, customers: 0, team: 1 };
    expect(pickToolSuggestion(stats, off, all, new Set(['storefront']))?.key).toBe('delivery');
    expect(pickToolSuggestion(stats, all, all, none)).toBeNull();
    expect(pickToolSuggestion(stats, off, { ...all, storefront: false, delivery: false }, none)).toBeNull();
  });
});
