import { addBusinessDays, getFulfillmentEffectiveEta, getFulfillmentStartedAt, getOrderFulfillmentStage, getPublicTrackingStep } from '@/lib/fulfillment';
import { isAwaitingDeliveryStatusName, resolveOrderTrackingStage } from '@/lib/order-status';
import type { LiteRow } from '@/lib/lite-rows';
import type { Order, OrderStatus } from '@/lib/state/fyll-store';

// Fyll Lite follows an order in three steps. They sit on top of the business's own order statuses, so the customer's
// tracking page (and Fyll Ops later) sees the same thing.
export type LiteStep = 'processing' | 'out-for-delivery' | 'delivered';
export const LITE_STEPS: { key: LiteStep; label: string }[] = [
  { key: 'processing', label: 'Getting ready' },
  { key: 'out-for-delivery', label: 'On the way' },
  { key: 'delivered', label: 'Delivered' },
];

const PREFERRED_NAMES: Record<LiteStep, string[]> = {
  processing: ['processing', 'preparing'],
  'out-for-delivery': ['out for delivery'],
  delivered: ['delivered'],
};
const FALLBACK_NAME: Record<LiteStep, string> = { processing: 'Processing', 'out-for-delivery': 'Out for delivery', delivered: 'Delivered' };

const normalize = (value?: string) => (value ?? '').trim().toLowerCase();

/** This business's own status name for a step. "Delivery confirmation" is skipped: choosing it emails the customer a question. */
export const statusNameForStep = (step: LiteStep, statuses: OrderStatus[]): string => {
  const candidates = statuses.filter((status) => (
    resolveOrderTrackingStage(status) === step && normalize(status.name) !== 'delivery confirmation'
  ));
  return (
    candidates.find((status) => PREFERRED_NAMES[step].includes(normalize(status.name)))
    ?? candidates.find((status) => !isAwaitingDeliveryStatusName(status.name))
    ?? candidates[0]
  )?.name.trim() ?? FALLBACK_NAME[step];
};

export const getLiteStep = (order: Order, statuses: OrderStatus[]): LiteStep | 'cancelled' => {
  if (getOrderFulfillmentStage(order, statuses) === 'cancelled') return 'cancelled';
  const step = getPublicTrackingStep(order, statuses);
  if (step === 'out-for-delivery') return 'out-for-delivery';
  return step === 'delivered' || step === 'completed' ? 'delivered' : 'processing';
};

/** New ready date, counted in working days from today, with the day count the tracking page needs. */
export const buildReadyDateUpdate = (order: Order, daysFromToday: number, now = new Date()): Partial<Order> => {
  const eta = addBusinessDays(now, daysFromToday);
  const start = getFulfillmentStartedAt(order);
  let timelineDays = 1;
  while (timelineDays < 1000 && addBusinessDays(start, timelineDays).toDateString() !== eta.toDateString() && addBusinessDays(start, timelineDays) < eta) timelineDays += 1;
  const iso = eta.toISOString();
  return { fulfillmentTimelineDays: timelineDays, customReadyDays: timelineDays, fulfillmentOriginalEta: iso, fulfillmentEffectiveEta: iso };
};

const ROW_STATUS: Record<LiteStep | 'cancelled', Pick<LiteRow, 'label' | 'tone'>> = {
  processing: { label: 'Getting ready', tone: 'blue' },
  'out-for-delivery': { label: 'On the way', tone: 'teal' },
  delivered: { label: 'Delivered', tone: 'verified' },
  cancelled: { label: 'Cancelled', tone: 'closed' },
};

/** One plain line per order, the same shape as a bill. Late means still being made after the date the customer was given. */
export const buildLiteOrderRows = (orders: Order[], statuses: OrderStatus[], now = new Date()): LiteRow[] => {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return orders.map((order) => {
    const step = getLiteStep(order, statuses);
    const eta = getFulfillmentEffectiveEta(order);
    const isLate = step === 'processing' && eta < today;
    const count = order.items.reduce((sum, item) => sum + item.quantity, 0) + (order.services?.length ?? 0);
    const items = count === 1 ? '1 item' : `${count} items`;
    return {
      id: order.id,
      name: order.customerName || 'Customer',
      amount: order.totalAmount,
      detail: items,
      ...(isLate ? { label: 'Late', tone: 'rejected' as const } : ROW_STATUS[step]),
      needsAction: false,
      createdAtMs: new Date(order.orderDate || order.createdAt).getTime() || 0,
    };
  });
};
