import { describe, expect, test } from 'bun:test';
import {
  buildCreditAccounts, buildCreditReceiptText, buildCreditReminderText, dueLabel, itemsTotal, monthEnd, nextCreditNumber, nextFriday,
  type CreditEntry,
} from '../src/lib/credit';

const base = { customerPhone: '08035550142', createdBy: 'Ada', createdByUserId: 'u1', createdAt: '', updatedAt: '', items: [] };
const sale = (id: string, customerId: string, amount: number, date: string, dueDate?: string, extra: Partial<CreditEntry> = {}): CreditEntry => ({
  ...base, id, kind: 'sale', customerId, customerName: customerId === 'c1' ? 'Tolu Bello' : 'Kemi Ade', amount, date, dueDate, number: `CR-${id}`,
  items: [{ name: 'Wig', quantity: 1, price: amount }], ...extra,
});
const payment = (id: string, customerId: string, amount: number, date: string, extra: Partial<CreditEntry> = {}): CreditEntry => ({
  ...base, id, kind: 'payment', customerId, customerName: 'Tolu Bello', amount, date, number: `CR-${id}`, ...extra,
});
const TODAY = new Date(2026, 11, 20, 10); // 20 Dec 2026
const money = (n: number) => `₦${n.toLocaleString('en-NG')}`;

describe('credit balances', () => {
  test('owed is sales minus payments, and payments clear the oldest sale first', () => {
    const [a] = buildCreditAccounts([
      sale('1', 'c1', 20000, '2026-11-25T10:00:00Z', '2026-11-30'),
      sale('2', 'c1', 15000, '2026-12-05T10:00:00Z', '2026-12-31'),
      payment('3', 'c1', 20000, '2026-12-01T10:00:00Z'),
    ], TODAY);
    expect(a.owed).toBe(15000);
    expect(a.dueDate).toBe('2026-12-31'); // the November sale is paid, so December's date is the one to chase
    expect(a.standing).toBe('open');
    expect(a.openItems).toHaveLength(1);
  });

  test('a part payment leaves the oldest sale open with its date', () => {
    const [a] = buildCreditAccounts([
      sale('1', 'c1', 20000, '2026-11-25T10:00:00Z', '2026-11-30'),
      payment('2', 'c1', 5000, '2026-12-01T10:00:00Z'),
    ], TODAY);
    expect(a.owed).toBe(15000);
    expect(a.dueDate).toBe('2026-11-30');
    expect(a.standing).toBe('overdue');
  });

  test('voided entries leave the totals', () => {
    const [a] = buildCreditAccounts([
      sale('1', 'c1', 20000, '2026-12-01T10:00:00Z', '2026-12-31'),
      sale('2', 'c1', 9000, '2026-12-02T10:00:00Z', '2026-12-31', { voidedAt: '2026-12-02T11:00:00Z' }),
    ], TODAY);
    expect(a.owed).toBe(20000);
  });

  test('settled, due soon and overdue sort overdue first, settled last', () => {
    const accounts = buildCreditAccounts([
      sale('1', 'c1', 1000, '2026-12-01T10:00:00Z', '2026-12-25'),
      payment('2', 'c1', 1000, '2026-12-02T10:00:00Z'),
      sale('3', 'c2', 5000, '2026-12-01T10:00:00Z', '2026-12-10'),
      sale('4', 'c3', 7000, '2026-12-01T10:00:00Z', '2026-12-24', { customerName: 'Ngozi' }),
    ], TODAY);
    expect(accounts.map((a) => [a.customerId, a.standing])).toEqual([['c2', 'overdue'], ['c3', 'due_soon'], ['c1', 'settled']]);
  });
});

describe('credit dates and numbers', () => {
  test('month end is the last day of this month, or next month on the last day', () => {
    expect(monthEnd(new Date(2026, 11, 20))).toBe('2026-12-31');
    expect(monthEnd(new Date(2026, 11, 31))).toBe('2027-01-31');
    expect(monthEnd(new Date(2027, 0, 15))).toBe('2027-01-31');
  });
  test('next Friday is never today', () => {
    expect(nextFriday(new Date(2026, 11, 20))).toBe('2026-12-25'); // Sunday → Friday
    expect(nextFriday(new Date(2026, 11, 25))).toBe('2027-01-01'); // Friday → the next one
  });
  test('due labels', () => {
    expect(dueLabel('2026-12-17', TODAY)).toBe('Overdue 3 days');
    expect(dueLabel('2026-12-20', TODAY)).toBe('Due today');
    expect(dueLabel('2026-12-21', TODAY)).toBe('Due tomorrow');
    expect(dueLabel(null, TODAY)).toBe('No date set');
  });
  test('receipt numbers run on from the highest', () => {
    expect(nextCreditNumber([])).toBe('CR-1001');
    expect(nextCreditNumber([{ number: 'CR-1004' } as CreditEntry, { number: 'CR-1002' } as CreditEntry])).toBe('CR-1005');
  });
  test('items total', () => {
    expect(itemsTotal([{ name: 'A', quantity: 2, price: 1500 }, { name: 'B', quantity: 1, price: 999.5 }])).toBe(3999.5);
  });
});

describe('credit messages', () => {
  test('a sale receipt lists the items, what they now owe and when', () => {
    const entry = sale('1001', 'c1', 45000, '2026-12-20T10:00:00Z', '2026-12-31', {
      number: 'CR-1001', items: [{ name: 'Bone straight wig', quantity: 2, price: 20000 }, { name: 'Bonnet', quantity: 1, price: 5000 }],
    });
    const text = buildCreditReceiptText({ entry, owedAfter: 60000, dueDate: '2026-12-31', businessName: 'Amaka Hair', money });
    expect(text).toContain("Hi Tolu, here's your receipt from Amaka Hair.");
    expect(text).toContain('• Bone straight wig × 2: ₦40,000');
    expect(text).toContain('This purchase: ₦45,000');
    expect(text).toContain('You now owe: ₦60,000');
    expect(text).toContain('Due: 31 December 2026');
    expect(text).toContain('Receipt CR-1001');
  });
  test('a payment that clears the balance says so', () => {
    const text = buildCreditReceiptText({ entry: payment('9', 'c1', 15000, '2026-12-20T10:00:00Z'), owedAfter: 0, dueDate: null, businessName: 'Amaka Hair', money });
    expect(text).toContain('received your payment of ₦15,000');
    expect(text).toContain('all paid up');
    expect(text).not.toContain('Due:');
  });
  test('the reminder names what it is for and the date', () => {
    const [account] = buildCreditAccounts([
      sale('1', 'c1', 40000, '2026-12-01T10:00:00Z', '2026-12-31', { items: [{ name: 'wigs', quantity: 2, price: 20000 }] }),
      sale('2', 'c1', 5000, '2026-12-02T10:00:00Z', '2026-12-31', { items: [{ name: 'bonnet', quantity: 1, price: 5000 }] }),
    ], TODAY);
    expect(buildCreditReminderText({ account, businessName: 'Amaka Hair', money }))
      .toBe('Hi Tolu, a gentle reminder from Amaka Hair: your balance of ₦45,000 for 2 wigs and bonnet and is due on 31 December 2026. Thank you!');
  });
});

describe('balance after an entry', () => {
  test('counts only that customer, up to that entry', async () => {
    const { balanceAfter } = await import('../src/lib/credit');
    const list = [
      sale('1', 'c1', 20000, '2026-12-01T10:00:00Z', '2026-12-31'),
      sale('2', 'c2', 9000, '2026-12-01T11:00:00Z', '2026-12-31'),
      payment('3', 'c1', 5000, '2026-12-02T10:00:00Z'),
      sale('4', 'c1', 3000, '2026-12-03T10:00:00Z', '2026-12-31'),
    ];
    expect(balanceAfter(list, '1')).toBe(20000);
    expect(balanceAfter(list, '3')).toBe(15000);
    expect(balanceAfter(list, '4')).toBe(18000);
  });
});

describe('credit statements', () => {
  test('lists open items as bill lines, notes a part already paid, and ends with Pickup', async () => {
    const { buildCreditStatementNote } = await import('../src/lib/credit');
    const note = buildCreditStatementNote({ owed: 30000, openItems: [{ name: 'Bone straight wig', quantity: 2, price: 15000 }, { name: 'Bonnet', quantity: 1, price: 5000 }] }, money);
    expect(note.split('\n')).toEqual(['2x Bone straight wig 15,000', 'Bonnet 5,000', 'Already paid ₦5,000 of this, thank you', 'Pickup']);
  });
  test('the bill reader sees the items and not the paid line', async () => {
    const { buildCreditStatementNote } = await import('../src/lib/credit');
    const { parseBill } = await import('../src/lib/social-checkout-bill');
    const note = buildCreditStatementNote({ owed: 30000, openItems: [{ name: 'Wig', quantity: 2, price: 15000 }, { name: 'Bonnet', quantity: 1, price: 5000 }] }, money);
    expect(parseBill(note, '₦').map((l) => [l.name, l.amount])).toEqual([['Wig', 30000], ['Bonnet', 5000]]);
  });
  test('a statement stays open until a few days after the due date, between a week and 60 days', async () => {
    const { statementExpiry } = await import('../src/lib/credit');
    const now = new Date('2026-12-20T10:00:00');
    expect(statementExpiry('2026-12-31', now).slice(0, 10)).toBe(new Date('2027-01-03T23:59:59').toISOString().slice(0, 10));
    expect(new Date(statementExpiry('2026-12-21', now)).getTime()).toBe(now.getTime() + 7 * 86400000);
    expect(new Date(statementExpiry('2027-06-01', now)).getTime()).toBe(now.getTime() + 60 * 86400000);
  });
});
