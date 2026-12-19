import type { StatusTone } from '@/components/payments/payments-ui';

// Bills and orders in Fyll Lite are the same kind of list: one plain line each, under the date it was made.
/** Each status has its own colour: the payment tones, plus blue, teal and purple for the order and bill steps that need one. */
export type LiteTone = StatusTone | 'blue' | 'teal' | 'purple';
export type LiteRow = { id: string; name: string; amount: number; detail: string; label: string; tone: LiteTone; needsAction: boolean; createdAtMs: number };
export type LiteRowGroup = { key: string; title: string; rows: LiteRow[] };

export const shortLiteDate = (value?: string | Date): string => {
  const date = value instanceof Date ? value : new Date(value ?? '');
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
};

const dayTitle = (ms: number, now: Date): string => {
  if (!ms) return 'Earlier';
  const date = new Date(ms);
  if (date.toDateString() === now.toDateString()) return 'Today';
  if (date.toDateString() === new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toDateString()) return 'Yesterday';
  return date.getFullYear() === now.getFullYear()
    ? shortLiteDate(date)
    : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

/** Newest day first. Anything waiting on the seller sits above the dates, so an old bill that was just paid is not buried. */
export function groupLiteRows(rows: LiteRow[], actionTitle: string, limit = Infinity, now = new Date()): LiteRowGroup[] {
  const sorted = [...rows].sort((a, b) => Number(b.needsAction) - Number(a.needsAction) || b.createdAtMs - a.createdAtMs);
  const groups: LiteRowGroup[] = [];
  sorted.slice(0, limit).forEach((row) => {
    const key = row.needsAction ? 'action' : row.createdAtMs ? new Date(row.createdAtMs).toDateString() : 'none';
    const last = groups[groups.length - 1];
    if (last?.key === key) last.rows.push(row);
    else groups.push({ key, title: row.needsAction ? actionTitle : dayTitle(row.createdAtMs, now), rows: [row] });
  });
  return groups;
}

export const greetingFor = (now = new Date()): string => {
  const hour = now.getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
};
