// Fyll Lite's credit book: customers who buy now and pay later (often at month end, after salary).
// Every credit sale and every payment is its own row in credit_entries. A customer's balance is what they took minus
// what they paid; payments clear their oldest sales first, so the date to chase is the due date of the oldest sale
// that isn't fully paid yet.

export type CreditItem = { name: string; quantity: number; price: number };

export interface CreditEntry {
  id: string;
  kind: 'sale' | 'payment';
  customerId: string; // the saved customer (customers collection)
  customerName: string;
  customerPhone: string;
  items: CreditItem[]; // sales only
  amount: number; // a sale's total, or the amount paid
  dueDate?: string; // sales: YYYY-MM-DD, when they said they'd pay
  date: string; // ISO, when it happened
  note?: string;
  number: string; // the receipt number, CR-1001
  createdBy: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  voidedAt?: string; // a mistake set aside: it stays on record but leaves every total
  voidedBy?: string;
}

export type CreditStanding = 'overdue' | 'due_soon' | 'open' | 'settled';

export interface CreditAccount {
  customerId: string;
  name: string;
  phone: string;
  owed: number;
  taken: number; // everything they've taken on credit
  paid: number;
  dueDate: string | null; // the oldest open sale's due date
  standing: CreditStanding;
  lastActivity: string; // ISO
  openItems: CreditItem[]; // what the money still owed is for (open sales' items)
  entries: CreditEntry[]; // newest first
}

const round = (n: number) => Math.round(n * 100) / 100;

export const itemsTotal = (items: CreditItem[]) => round(items.reduce((sum, it) => sum + (Number(it.quantity) || 0) * (Number(it.price) || 0), 0));

// Dates are plain calendar days (YYYY-MM-DD) in the seller's own time.
export const toDay = (d: Date) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};
const fromDay = (day: string) => new Date(`${day}T12:00:00`);
export const daysBetween = (fromDayStr: string, toDayStr: string) => Math.round((fromDay(toDayStr).getTime() - fromDay(fromDayStr).getTime()) / 86400000);

// Due date shortcuts. Month end is the default: most credit customers pay after salary.
export const monthEnd = (today: Date = new Date()) => {
  const last = new Date(today.getFullYear(), today.getMonth() + 1, 0, 12);
  // On the last day itself, "month end" means next month's.
  return toDay(last) === toDay(today) ? toDay(new Date(today.getFullYear(), today.getMonth() + 2, 0, 12)) : toDay(last);
};
export const nextFriday = (today: Date = new Date()) => {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12);
  const add = ((5 - d.getDay() + 7) % 7) || 7;
  d.setDate(d.getDate() + add);
  return toDay(d);
};
export const inDays = (days: number, today: Date = new Date()) => {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + days, 12);
  return toDay(d);
};

export const isLive = (e: CreditEntry) => !e.voidedAt;

export function buildCreditAccounts(entries: CreditEntry[], today: Date = new Date()): CreditAccount[] {
  const todayDay = toDay(today);
  const byCustomer = new Map<string, CreditEntry[]>();
  entries.forEach((e) => {
    const list = byCustomer.get(e.customerId) ?? [];
    list.push(e);
    byCustomer.set(e.customerId, list);
  });

  const accounts: CreditAccount[] = [];
  byCustomer.forEach((list, customerId) => {
    const ordered = [...list].sort((a, b) => a.date.localeCompare(b.date));
    const live = ordered.filter(isLive);
    const sales = live.filter((e) => e.kind === 'sale');
    const taken = round(sales.reduce((s, e) => s + e.amount, 0));
    const paid = round(live.filter((e) => e.kind === 'payment').reduce((s, e) => s + e.amount, 0));
    const owed = round(Math.max(0, taken - paid));

    // Payments clear the oldest sales first; what's left open is what they still owe for.
    let credit = paid;
    const open: CreditEntry[] = [];
    sales.forEach((sale) => {
      if (credit >= sale.amount - 0.005) { credit = round(credit - sale.amount); return; }
      credit = 0;
      open.push(sale);
    });
    const dueDate = owed > 0 ? open.map((s) => s.dueDate).filter((d): d is string => Boolean(d)).sort()[0] ?? null : null;
    const standing: CreditStanding = owed <= 0 ? 'settled'
      : dueDate && dueDate < todayDay ? 'overdue'
      : dueDate && daysBetween(todayDay, dueDate) <= 7 ? 'due_soon'
      : 'open';
    const latest = ordered[ordered.length - 1];
    // The newest name and phone they were saved with.
    accounts.push({
      customerId,
      name: latest?.customerName ?? 'Customer',
      phone: [...ordered].reverse().find((e) => e.customerPhone)?.customerPhone ?? '',
      owed,
      taken,
      paid,
      dueDate,
      standing,
      lastActivity: latest?.date ?? '',
      openItems: open.flatMap((s) => s.items),
      entries: [...ordered].reverse(),
    });
  });

  const rank: Record<CreditStanding, number> = { overdue: 0, due_soon: 1, open: 2, settled: 3 };
  return accounts.sort((a, b) => rank[a.standing] - rank[b.standing]
    || (a.dueDate && b.dueDate ? a.dueDate.localeCompare(b.dueDate) : 0)
    || b.lastActivity.localeCompare(a.lastActivity));
}

export const totalOwed = (accounts: CreditAccount[]) => round(accounts.reduce((s, a) => s + a.owed, 0));

// Receipt numbers run on from the highest one the business has: CR-1001, CR-1002…
export const nextCreditNumber = (entries: CreditEntry[]) => {
  const top = entries.reduce((max, e) => {
    const n = Number(/^CR-(\d+)$/.exec(e.number)?.[1] ?? 0);
    return n > max ? n : max;
  }, 1000);
  return `CR-${top + 1}`;
};

const DAY_FMT: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' };
export const formatDay = (day: string) => fromDay(day).toLocaleDateString('en-GB', DAY_FMT);
export const formatLongDay = (day: string) => fromDay(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

// "Overdue 3 days", "Due today", "Due Fri 31 Dec"…
export const dueLabel = (dueDate: string | null, today: Date = new Date()) => {
  if (!dueDate) return 'No date set';
  const diff = daysBetween(toDay(today), dueDate);
  if (diff < 0) return `Overdue ${-diff} ${-diff === 1 ? 'day' : 'days'}`;
  if (diff === 0) return 'Due today';
  if (diff === 1) return 'Due tomorrow';
  return `Due ${formatDay(dueDate)}`;
};

export const describeItems = (items: CreditItem[]) => {
  const named = items.filter((it) => it.name.trim());
  if (!named.length) return 'items';
  const parts = named.map((it) => (it.quantity > 1 ? `${it.quantity} ${it.name.trim()}` : it.name.trim()));
  return parts.length <= 2 ? parts.join(' and ') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
};

// What goes on WhatsApp. Plain text, so it reads the same on any phone.
export function buildCreditReceiptText(input: {
  entry: CreditEntry;
  owedAfter: number;
  dueDate: string | null;
  businessName: string;
  money: (n: number) => string;
}) {
  const { entry, owedAfter, dueDate, businessName, money } = input;
  const first = entry.customerName.trim().split(/\s+/)[0] || 'there';
  const lines: string[] = [];
  if (entry.kind === 'sale') {
    lines.push(`Hi ${first}, here's your receipt from ${businessName}.`, '');
    entry.items.filter((it) => it.name.trim()).forEach((it) => {
      lines.push(`• ${it.name.trim()}${it.quantity > 1 ? ` × ${it.quantity}` : ''}: ${money(it.quantity * it.price)}`);
    });
    lines.push('', `This purchase: ${money(entry.amount)}`);
  } else {
    lines.push(`Hi ${first}, thank you! ${businessName} has received your payment of ${money(entry.amount)}.`);
  }
  lines.push(owedAfter > 0 ? `You now owe: ${money(owedAfter)}` : 'You are all paid up. Thank you!');
  if (owedAfter > 0 && dueDate) lines.push(`Due: ${formatLongDay(dueDate)}`);
  lines.push('', `Receipt ${entry.number} · ${formatLongDay(entry.date.slice(0, 10))}`);
  return lines.join('\n');
}

export function buildCreditReminderText(input: { account: CreditAccount; businessName: string; money: (n: number) => string; today?: Date }) {
  const { account, businessName, money } = input;
  const first = account.name.trim().split(/\s+/)[0] || 'there';
  const forWhat = account.openItems.length ? ` for ${describeItems(account.openItems)}` : '';
  const when = account.dueDate
    ? account.standing === 'overdue' ? `, which was due on ${formatLongDay(account.dueDate)}` : ` and is due on ${formatLongDay(account.dueDate)}`
    : '';
  return `Hi ${first}, a gentle reminder from ${businessName}: your balance of ${money(account.owed)}${forWhat}${when}. Thank you!`;
}

// What the customer owed right after this entry (for its receipt): their live entries up to and including it.
export const balanceAfter = (entries: CreditEntry[], entryId: string) => {
  const target = entries.find((e) => e.id === entryId);
  if (!target) return 0;
  const upTo = entries.filter((e) => e.customerId === target.customerId && isLive(e) && (e.date < target.date || e.id === target.id));
  const total = upTo.reduce((s, e) => s + (e.kind === 'sale' ? e.amount : -e.amount), 0);
  return round(Math.max(0, total));
};

// The bill text for a credit statement, in the same shape as any bill ("2x Bone straight wig 20,000"), so the
// Fyll Pay page lists what they still owe for. A part already paid is a note line (no price at the end, so it
// isn't read as an item). "Pickup": they already have the items, so the page asks for no delivery address.
export function buildCreditStatementNote(account: Pick<CreditAccount, 'openItems' | 'owed'>, money: (n: number) => string) {
  const plain = (n: number) => n.toLocaleString('en-NG', { maximumFractionDigits: 2 });
  const lines = account.openItems
    .filter((it) => it.name.trim() && it.price > 0)
    .map((it) => `${it.quantity > 1 ? `${it.quantity}x ` : ''}${it.name.trim()} ${plain(it.price)}`);
  const listed = itemsTotal(account.openItems);
  if (listed > account.owed + 0.005) lines.push(`Already paid ${money(round(listed - account.owed))} of this, thank you`);
  lines.push('Pickup');
  return lines.join('\n');
}

// How long a statement link stays open: until a few days after they said they'd pay, at least a week, at most 60 days.
export const statementExpiry = (dueDate: string | null, now: Date = new Date()) => {
  const week = now.getTime() + 7 * 86400000;
  const afterDue = dueDate ? new Date(`${dueDate}T23:59:59`).getTime() + 3 * 86400000 : week;
  return new Date(Math.min(Math.max(week, afterDue), now.getTime() + 60 * 86400000)).toISOString();
};

export function buildCreditStatementText(input: { account: CreditAccount; businessName: string; money: (n: number) => string; url: string }) {
  const { account, businessName, money, url } = input;
  const first = account.name.trim().split(/\s+/)[0] || 'there';
  const due = account.dueDate ? ` (due ${formatLongDay(account.dueDate)})` : '';
  return `Hi ${first}, here's your updated statement from ${businessName}. You owe ${money(account.owed)}${due}${account.openItems.length ? ` for ${describeItems(account.openItems)}` : ''}.\n\nSee the details, and pay here whenever you're ready:\n${url}`;
}
