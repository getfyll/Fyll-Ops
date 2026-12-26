import { getSocialCheckoutEffectiveStatus, type Order, type SocialCheckoutDraft } from '@/lib/state/fyll-store';
import { shortLiteDate, type LiteRow } from '@/lib/lite-rows';

/** One plain line per bill: who, how much, and what happens next. */
export function buildLiteBillRows(drafts: SocialCheckoutDraft[], orders: Order[]): LiteRow[] {
  const ordersById = new Map(orders.map((order) => [order.id, order] as const));
  return drafts.map((draft): LiteRow => {
    const status = getSocialCheckoutEffectiveStatus(draft);
    const order = draft.convertedOrderId ? ordersById.get(draft.convertedOrderId) : undefined;
    const base = {
      id: draft.id,
      name: draft.customerName?.trim() || draft.billNote?.trim().split('\n')[0] || 'Customer',
      amount: draft.amount,
      createdAtMs: new Date(draft.createdAt).getTime() || 0,
    };
    if (status === 'payment_submitted') return { ...base, detail: 'Receipt added, check your bank', label: 'To check', tone: 'review', needsAction: true };
    if (status === 'verified' && draft.voidedAt) return { ...base, detail: 'Voided, not counted in your totals', label: 'Voided', tone: 'closed', needsAction: false };
    if (status === 'verified') {
      if (!draft.convertedOrderId) return { ...base, detail: 'Paid, make the order', label: 'To do', tone: 'purple', needsAction: true };
      const finished = /deliver|complete|collect|cancel|refund/i.test(order?.status ?? '') && !/out for delivery|delivery confirmation/i.test(order?.status ?? '');
      const ready = shortLiteDate(order?.fulfillmentEffectiveEta);
      return { ...base, detail: !order ? 'Order made' : finished || !ready ? order.status : `Ready by ${ready}`, label: 'Paid', tone: 'verified', needsAction: false };
    }
    if (status === 'awaiting_payment') return { ...base, detail: (draft.customerName?.trim() && draft.billNote?.trim().split('\n')[0]) || 'Not paid yet', label: 'Waiting', tone: 'awaiting', needsAction: false };
    if (status === 'expired') return { ...base, detail: 'The payment link ran out', label: 'Expired', tone: 'closed', needsAction: false };
    if (status === 'rejected') return { ...base, detail: 'Payment not found', label: 'Not found', tone: 'rejected', needsAction: false };
    return { ...base, detail: 'Link turned off', label: 'Closed', tone: 'closed', needsAction: false };
  });
}

/** Money confirmed since Monday. */
export function sumReceivedThisWeek(drafts: SocialCheckoutDraft[], now = new Date()): number {
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)).getTime();
  return drafts.reduce((sum, draft) => {
    if (draft.status !== 'verified' || draft.voidedAt) return sum;
    const receivedAt = new Date(draft.reviewedAt ?? draft.updatedAt).getTime();
    return receivedAt >= monday ? sum + (Number(draft.amount) || 0) : sum;
  }, 0);
}
