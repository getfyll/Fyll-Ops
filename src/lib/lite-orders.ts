import { addBusinessDays, getFulfillmentEffectiveEta, getFulfillmentStartedAt, getOrderFulfillmentStage, getPublicTrackingStep } from '@/lib/fulfillment';
import { isAwaitingDeliveryStatusName, resolveOrderTrackingStage } from '@/lib/order-status';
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

export type LiteOrderGroup = { key: LiteStep | 'cancelled'; title: string; orders: Order[] };
const MAX_FINISHED = 20;

export const groupLiteOrders = (orders: Order[], statuses: OrderStatus[]): LiteOrderGroup[] => {
  const groups: Record<LiteStep | 'cancelled', Order[]> = { processing: [], 'out-for-delivery': [], delivered: [], cancelled: [] };
  orders.forEach((order) => groups[getLiteStep(order, statuses)].push(order));
  const etaMs = (order: Order) => getFulfillmentEffectiveEta(order).getTime() || 0;
  const updatedMs = (order: Order) => new Date(order.updatedAt ?? order.createdAt).getTime() || 0;
  const newestFirst = (a: Order, b: Order) => updatedMs(b) - updatedMs(a);
  return ([
    { key: 'processing', title: 'To get ready', orders: groups.processing.sort((a, b) => etaMs(a) - etaMs(b)) },
    { key: 'out-for-delivery', title: 'On the way', orders: groups['out-for-delivery'].sort(newestFirst) },
    { key: 'delivered', title: 'Delivered', orders: groups.delivered.sort(newestFirst).slice(0, MAX_FINISHED) },
    { key: 'cancelled', title: 'Cancelled', orders: groups.cancelled.sort(newestFirst).slice(0, MAX_FINISHED) },
  ] as LiteOrderGroup[]).filter((group) => group.orders.length > 0);
};
