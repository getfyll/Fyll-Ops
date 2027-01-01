import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { Order, OrderItem, Product } from '@/lib/state/fyll-store';
import { buildOrderItemProductResolver } from '@/lib/order-item-product-match';
import { findOrderTrackingStageByName } from '@/lib/order-status';

// Pre-orders in Ops. The shop (Fyll Store) works out every promised date and saves it on each ordered item:
//   preorder: true, preorderLabel "Delivered Sunday, 10 Jan", preorderDetail "Order by Thu 7 Jan, 6pm",
//   expectedDeliveryDate "2027-01-10", expectedDeliveryLatestDate "2027-01-10" (Lagos calendar days).
// Ops only reads those, groups orders by delivery day and adds up what to make. Orders entered by hand
// (Instagram, WhatsApp) get the same fields from the Delivery day picker in New order.
//
// The schedule code below matches Fyll Store's src/lib/preorder-schedule.ts: it is needed here for the
// open/closed cutoff and for offering delivery days on hand-entered orders.

export type PreorderSchedule =
  | { type: 'weekly'; days: number[]; cutoffDaysBefore: number; cutoffTime: string }
  | { type: 'leadTime'; minDays: number; maxDays: number; workingDays: boolean }
  | { type: 'date'; date: string };

export type PreorderItemFields = {
  preorder: true;
  preorderLabel: string;
  preorderDetail?: string;
  expectedDeliveryDate?: string;
  expectedDeliveryLatestDate?: string;
};

// One choice the seller can give a hand-entered order: the same fields the shop saves.
export type PreorderChoice = PreorderItemFields & { key: string; short: string };

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LAGOS_OFFSET_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const clampInt = (value: unknown, min: number, max: number, fallback: number) => {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, Math.round(number)));
};

export const isDateKey = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

const isTime = (value: unknown): value is string =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

export function normalizePreorderSchedule(value: unknown): PreorderSchedule | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (raw.type === 'weekly') {
    const days = Array.isArray(raw.days)
      ? Array.from(new Set(raw.days.map((day) => Number(day)).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))).sort()
      : [];
    if (days.length === 0) return null;
    return {
      type: 'weekly',
      days,
      cutoffDaysBefore: clampInt(raw.cutoffDaysBefore, 0, 6, 1),
      cutoffTime: isTime(raw.cutoffTime) ? raw.cutoffTime : '18:00',
    };
  }
  if (raw.type === 'leadTime') {
    const minDays = clampInt(raw.minDays, 1, 180, 7);
    const maxDays = Math.max(minDays, clampInt(raw.maxDays, 1, 180, minDays));
    return { type: 'leadTime', minDays, maxDays, workingDays: raw.workingDays !== false };
  }
  if (raw.type === 'date') return isDateKey(raw.date) ? { type: 'date', date: raw.date } : null;
  return null;
}

// ── Lagos calendar ───────────────────────────────────────────────────────────

const lagosDay = (nowMs: number) => {
  const shifted = new Date(nowMs + LAGOS_OFFSET_MS);
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()));
};
const addDays = (day: Date, days: number) => new Date(day.getTime() + days * DAY_MS);
const toDateKey = (day: Date) => day.toISOString().slice(0, 10);
const fromDateKey = (key: string) => new Date(`${key}T00:00:00Z`);
export const lagosTodayKey = (nowMs: number = Date.now()) => toDateKey(lagosDay(nowMs));

const FIXED_HOLIDAYS = ['01-01', '05-01', '06-12', '10-01', '12-25', '12-26'];
const MOVING_HOLIDAYS = new Set([
  '2027-03-10', '2027-03-11', '2027-05-17', '2027-05-18', '2027-08-15',
  '2028-02-27', '2028-02-28', '2028-05-05', '2028-05-06', '2028-08-03',
]);

function easterSunday(year: number) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function isNigerianPublicHoliday(day: Date) {
  const key = toDateKey(day);
  if (FIXED_HOLIDAYS.includes(key.slice(5)) || MOVING_HOLIDAYS.has(key)) return true;
  const easter = easterSunday(day.getUTCFullYear());
  return key === toDateKey(addDays(easter, -2)) || key === toDateKey(addDays(easter, 1));
}

const isWorkingDay = (day: Date) => {
  const weekday = day.getUTCDay();
  return weekday !== 0 && weekday !== 6 && !isNigerianPublicHoliday(day);
};

function addLeadDays(start: Date, count: number, workingDays: boolean) {
  if (!workingDays) return addDays(start, count);
  let day = start;
  let added = 0;
  while (added < count) {
    day = addDays(day, 1);
    if (isWorkingDay(day)) added += 1;
  }
  return day;
}

// ── Formatting ───────────────────────────────────────────────────────────────

function formatTime(time: string) {
  const [hourText, minuteText] = time.split(':');
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (hour === 0 && minute === 0) return 'midnight';
  if (hour === 12 && minute === 0) return 'noon';
  const suffix = hour >= 12 ? 'pm' : 'am';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return minute ? `${hour12}:${String(minute).padStart(2, '0')}${suffix}` : `${hour12}${suffix}`;
}

const dayMonth = (day: Date) => `${day.getUTCDate()} ${MONTH_SHORT[day.getUTCMonth()]}`;
const longDay = (day: Date) => `${WEEKDAY_NAMES[day.getUTCDay()]}, ${dayMonth(day)}`;
const shortDay = (day: Date) => `${WEEKDAY_SHORT[day.getUTCDay()]} ${dayMonth(day)}`;

/** "Sun 10 Jan" for a 'YYYY-MM-DD' key. */
export const formatDeliveryDay = (key: string) => (isDateKey(key) ? shortDay(fromDateKey(key)) : key);
/** "Sunday, 10 Jan" for a 'YYYY-MM-DD' key. */
export const formatDeliveryDayLong = (key: string) => (isDateKey(key) ? longDay(fromDateKey(key)) : key);

/** "14–19 Jan" or "28 Jan – 3 Feb". */
export function formatDayRange(fromKey: string, toKey: string) {
  if (!isDateKey(fromKey) || !isDateKey(toKey)) return fromKey || toKey;
  const from = fromDateKey(fromKey);
  const to = fromDateKey(toKey);
  if (fromKey === toKey) return dayMonth(from);
  if (from.getUTCMonth() === to.getUTCMonth()) return `${from.getUTCDate()}–${dayMonth(to)}`;
  return `${dayMonth(from)} – ${dayMonth(to)}`;
}

/** When orders close for a weekly delivery day (ms since epoch). */
export function weeklyCutoffAt(schedule: Extract<PreorderSchedule, { type: 'weekly' }>, dayKey: string) {
  const [hour, minute] = schedule.cutoffTime.split(':').map(Number);
  const cutoffDay = addDays(fromDateKey(dayKey), -schedule.cutoffDaysBefore);
  return cutoffDay.getTime() + (hour * 60 + minute) * 60 * 1000 - LAGOS_OFFSET_MS;
}

// ── Delivery-day choices for hand-entered orders ─────────────────────────────

/** The delivery days a seller can give a DM order, from the store's (or the products') pre-order timing. */
export function getPreorderChoices(schedules: PreorderSchedule[], nowMs: number = Date.now()): PreorderChoice[] {
  const today = lagosDay(nowMs);
  const choices: PreorderChoice[] = [];
  const seen = new Set<string>();
  const push = (choice: PreorderChoice) => {
    if (seen.has(choice.key)) return;
    seen.add(choice.key);
    choices.push(choice);
  };

  schedules.forEach((schedule) => {
    if (schedule.type === 'weekly') {
      let found = 0;
      for (let offset = 0; offset <= 35 && found < 4; offset += 1) {
        const day = addDays(today, offset);
        if (!schedule.days.includes(day.getUTCDay())) continue;
        const key = toDateKey(day);
        // A hand-entered order can still go on a day whose cutoff has passed (the seller decides), but
        // today's delivery has already gone out.
        if (offset === 0 && nowMs >= weeklyCutoffAt(schedule, key)) continue;
        found += 1;
        push(dateChoice(key, 'Delivered'));
      }
    } else if (schedule.type === 'leadTime') {
      const earliest = toDateKey(addLeadDays(today, schedule.minDays, schedule.workingDays));
      const latest = toDateKey(addLeadDays(today, schedule.maxDays, schedule.workingDays));
      const span = schedule.minDays === schedule.maxDays ? `${schedule.minDays}` : `${schedule.minDays}–${schedule.maxDays}`;
      const unit = schedule.workingDays ? 'working days' : 'days';
      push({
        key: `mto:${earliest}:${latest}`,
        preorder: true,
        preorderLabel: `Made to order · ready ${formatDayRange(earliest, latest)}`,
        preorderDetail: `Made in ${span} ${schedule.maxDays === 1 ? unit.replace(/s$/, '') : unit}, plus delivery`,
        expectedDeliveryDate: earliest,
        expectedDeliveryLatestDate: latest,
        short: `Made to order · ${formatDayRange(earliest, latest)}`,
      });
    } else if (schedule.date >= toDateKey(today)) {
      push(dateChoice(schedule.date, 'Ships'));
    }
  });

  return choices;
}

/** A choice for one delivery date: "Delivered Sunday, 10 Jan" (or "Ships …" for a drop). */
export function dateChoice(key: string, verb: 'Delivered' | 'Ships' = 'Delivered'): PreorderChoice {
  return {
    key,
    preorder: true,
    preorderLabel: `${verb} ${formatDeliveryDayLong(key)}`,
    expectedDeliveryDate: key,
    expectedDeliveryLatestDate: key,
    short: formatDeliveryDay(key),
  };
}

// ── Reading pre-order items ──────────────────────────────────────────────────

type LooseItem = OrderItem & Partial<PreorderItemFields> & Record<string, unknown>;
type LooseOrder = Order & Record<string, unknown>;

export const isPreorderItem = (item: OrderItem) => (item as LooseItem).preorder === true;

/** The pre-order fields an item carries, if any (used when editing an order). */
export function readPreorderFields(item: OrderItem): PreorderItemFields | null {
  const loose = item as LooseItem;
  if (loose.preorder !== true) return null;
  return {
    preorder: true,
    preorderLabel: typeof loose.preorderLabel === 'string' ? loose.preorderLabel : '',
    ...(typeof loose.preorderDetail === 'string' && loose.preorderDetail ? { preorderDetail: loose.preorderDetail } : {}),
    ...(isDateKey(loose.expectedDeliveryDate) ? { expectedDeliveryDate: loose.expectedDeliveryDate } : {}),
    ...(isDateKey(loose.expectedDeliveryLatestDate) ? { expectedDeliveryLatestDate: loose.expectedDeliveryLatestDate } : {}),
  };
}

/** Takes the pre-order fields off an item. */
export function stripPreorderFields(item: OrderItem): OrderItem {
  const { preorder: _p, preorderLabel: _l, preorderDetail: _d, expectedDeliveryDate: _e, expectedDeliveryLatestDate: _x, ...rest } = item as LooseItem;
  return rest as OrderItem;
}

export type PreorderKind = 'weekly' | 'leadTime' | 'date';

const itemKind = (fields: PreorderItemFields): PreorderKind => {
  const label = fields.preorderLabel.trim().toLowerCase();
  if (label.startsWith('made to order')) return 'leadTime';
  if (fields.expectedDeliveryDate && fields.expectedDeliveryLatestDate && fields.expectedDeliveryDate !== fields.expectedDeliveryLatestDate) return 'leadTime';
  if (label.startsWith('ships')) return 'date';
  return 'weekly';
};

export type OrderPreorderInfo = {
  // The item that sets the order's delivery: the one with the latest date. Ready items wait for it.
  kind: PreorderKind;
  label: string;
  earliest?: string;
  latest?: string;
};

/**
 * An order's pre-order delivery, or null if it isn't a pre-order. An order's delivery day is the latest
 * expectedDeliveryLatestDate among its items. Hand-entered orders with the status "Pre-order" but no
 * date come back undated, so they still show up and can be given a day.
 */
export function getOrderPreorderInfo(order: Order): OrderPreorderInfo | null {
  const preorderItems = (order.items ?? []).map(readPreorderFields).filter((fields): fields is PreorderItemFields => Boolean(fields));
  const dated = preorderItems.filter((fields) => fields.expectedDeliveryLatestDate || fields.expectedDeliveryDate);
  if (dated.length > 0) {
    const latestOf = (fields: PreorderItemFields) => fields.expectedDeliveryLatestDate ?? fields.expectedDeliveryDate ?? '';
    const lead = dated.reduce((best, fields) => (latestOf(fields) > latestOf(best) ? fields : best));
    return {
      kind: itemKind(lead),
      label: lead.preorderLabel,
      earliest: lead.expectedDeliveryDate ?? lead.expectedDeliveryLatestDate,
      latest: latestOf(lead),
    };
  }
  if (preorderItems.length > 0) return { kind: 'weekly', label: preorderItems[0].preorderLabel };
  if (/^pre[\s-]?order$/i.test((order.status ?? '').trim())) return { kind: 'weekly', label: '' };
  return null;
}

// ── Payment state ────────────────────────────────────────────────────────────

export type PreorderPaymentRecord = {
  id: string;
  status?: string;
  linkedOrderId?: string;
  linkedOrderNumber?: string;
  sourceOrderId?: string;
  unlinkedOrderId?: string;
};

export type PreorderPaymentState = 'paid' | 'check';

const norm = (value: unknown) => String(value ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ');

/**
 * Paid, Check receipt (a payment proof still to check), or null when the order is out of the pre-order
 * list: cancelled, refunded, or its payment was rejected.
 */
export function getPreorderPaymentState(
  order: Order,
  payment: PreorderPaymentRecord | undefined,
): PreorderPaymentState | null {
  const status = norm(order.status);
  if (/cancel|refund|payment failed|rejected/.test(status)) return null;
  if (payment) {
    const paymentStatus = norm(payment.status);
    if (['rejected', 'failed', 'refunded'].includes(paymentStatus)) return null;
    if (['verified', 'confirmed', 'paid', 'payment confirmed'].includes(paymentStatus)) return 'paid';
    return 'check';
  }
  if (/awaiting payment|pending payment|payment pending|unpaid|proof submitted|needs review/.test(status)) return 'check';
  return 'paid';
}

export function buildPaymentLookup(payments: PreorderPaymentRecord[]) {
  const byKey = new Map<string, PreorderPaymentRecord>();
  payments.forEach((payment) => {
    [payment.linkedOrderId, payment.linkedOrderNumber, payment.sourceOrderId, payment.unlinkedOrderId]
      .map((value) => String(value ?? '').trim())
      .filter(Boolean)
      .forEach((key) => {
        if (!byKey.has(key)) byKey.set(key, payment);
      });
  });
  return (order: Order) => byKey.get(order.id) ?? byKey.get(order.orderNumber) ?? (order.websiteOrderReference ? byKey.get(order.websiteOrderReference) : undefined);
}

// ── Grouping by delivery day ─────────────────────────────────────────────────

export type PreorderEntry = {
  order: Order;
  info: OrderPreorderInfo;
  payment: PreorderPaymentState;
  finished: boolean;
};

export type PreorderGroup = {
  key: string; // 'YYYY-MM-DD', 'mto' or 'undated'
  kind: 'day' | 'mto' | 'undated';
  title: string; // "Sun 10 Jan", "Made to order", "No day yet"
  entries: PreorderEntry[];
  // Day groups: open until the cutoff passes.
  open?: boolean;
  cutoffAt?: number;
  // Made to order: "Due 14–19 Jan".
  due?: string;
};

export function buildPreorderGroups(
  orders: Order[],
  paymentFor: (order: Order) => PreorderPaymentRecord | undefined,
  schedules: { store: PreorderSchedule | null },
  statusList: Parameters<typeof findOrderTrackingStageByName>[1],
  nowMs: number = Date.now(),
): PreorderGroup[] {
  const todayKey = lagosTodayKey(nowMs);
  const buckets = new Map<string, PreorderEntry[]>();

  orders.forEach((order) => {
    const info = getOrderPreorderInfo(order);
    if (!info) return;
    const payment = getPreorderPaymentState(order, paymentFor(order));
    if (!payment) return;
    const stage = findOrderTrackingStageByName(order.status, statusList);
    if (stage === 'cancelled') return;
    const finished = stage === 'delivered' || stage === 'completed';
    const key = info.kind === 'leadTime' ? 'mto' : info.latest ?? 'undated';
    const list = buckets.get(key) ?? [];
    list.push({ order, info, payment, finished });
    buckets.set(key, list);
  });

  const groups: PreorderGroup[] = [];
  buckets.forEach((entries, key) => {
    if (key === 'mto') {
      const open = entries.filter((entry) => !entry.finished);
      if (open.length === 0) return;
      const earliest = open.map((entry) => entry.info.earliest ?? entry.info.latest ?? '').filter(Boolean).sort()[0] ?? '';
      const latest = open.map((entry) => entry.info.latest ?? '').filter(Boolean).sort().pop() ?? earliest;
      groups.push({ key, kind: 'mto', title: 'Made to order', entries: open, due: earliest ? formatDayRange(earliest, latest) : undefined });
      return;
    }
    if (key === 'undated') {
      const open = entries.filter((entry) => !entry.finished);
      if (open.length) groups.push({ key, kind: 'undated', title: 'No day yet', entries: open });
      return;
    }
    // Past days drop off once every order on them is delivered.
    if (key < todayKey && entries.every((entry) => entry.finished)) return;
    const weekly = schedules.store?.type === 'weekly' && schedules.store.days.includes(fromDateKey(key).getUTCDay()) ? schedules.store : null;
    const kind = entries[0]?.info.kind;
    const cutoffAt = weekly && kind === 'weekly'
      ? weeklyCutoffAt(weekly, key)
      // No weekly timing to go by: the day closes when it starts.
      : fromDateKey(key).getTime() - LAGOS_OFFSET_MS;
    groups.push({ key, kind: 'day', title: formatDeliveryDay(key), entries, cutoffAt, open: nowMs < cutoffAt });
  });

  const rank = (group: PreorderGroup) => (group.kind === 'day' ? 0 : group.kind === 'mto' ? 1 : 2);
  return groups.sort((a, b) => rank(a) - rank(b) || a.key.localeCompare(b.key));
}

/** The day to show first: the next delivery day from today, else the first group. */
export function pickDefaultGroup(groups: PreorderGroup[], nowMs: number = Date.now()) {
  const todayKey = lagosTodayKey(nowMs);
  return groups.find((group) => group.kind === 'day' && group.key >= todayKey) ?? groups[0] ?? null;
}

// ── Prep list ────────────────────────────────────────────────────────────────

export type PrepLine = {
  key: string;
  name: string;
  quantity: number;
  // "500ml × 12 · 1L × 4" when a product comes in more than one option.
  variants: { label: string; quantity: number }[];
};

const variantLabelOf = (item: LooseItem, product: Product | null) => {
  const direct = [item.variantName, item.selectedVariantLabel].find((value) => typeof value === 'string' && value.trim());
  if (typeof direct === 'string') return direct.trim();
  const options = item.selectedOptions && typeof item.selectedOptions === 'object' ? Object.values(item.selectedOptions).filter(Boolean) : [];
  if (options.length) return options.join(' / ');
  const variant = product?.variants.find((candidate) => candidate.id === item.variantId);
  const values = variant ? Object.values(variant.variableValues ?? {}).filter(Boolean) : [];
  return values.join(' / ');
};

/**
 * Builds a resolver that finds the Ops product for any order line. Shop products synced from WooCommerce
 * (ids like woo_48015) point at their Ops product through Products → Linking (data.linkedProductId), so the
 * same juice from the shop and from a DM adds up as one line.
 */
export function buildPrepProductResolver(products: Product[]) {
  const byId = new Map(products.map((product) => [product.id, product]));
  const fallback = buildOrderItemProductResolver(products);
  return (item: OrderItem): Product | null => {
    const direct = byId.get(item.productId);
    const linkedId = direct ? (direct as Product & { linkedProductId?: string }).linkedProductId : undefined;
    if (linkedId && byId.has(linkedId)) return byId.get(linkedId) ?? null;
    if (direct) return direct;
    const viaLinkedId = (item as LooseItem).linkedProductId;
    if (typeof viaLinkedId === 'string' && byId.has(viaLinkedId)) return byId.get(viaLinkedId) ?? null;
    return fallback(item);
  };
}

/** Total quantity per product across the paid orders of a day, pre-order items only, biggest first. */
export function buildPrepList(entries: PreorderEntry[], resolveProduct: (item: OrderItem) => Product | null): PrepLine[] {
  const lines = new Map<string, PrepLine>();
  entries.filter((entry) => entry.payment === 'paid').forEach(({ order }) => {
    const items = order.items ?? [];
    // Hand-entered orders with the "Pre-order" status but no item marked: everything in them is to make.
    const toMake = items.some(isPreorderItem) ? items.filter(isPreorderItem) : items;
    toMake.forEach((rawItem) => {
      const item = rawItem as LooseItem;
      if (item.serviceId) return;
      const quantity = Number(item.quantity) || 0;
      if (quantity <= 0) return;
      const product = resolveProduct(rawItem);
      const name = product?.name ?? (typeof item.productName === 'string' && item.productName.trim() ? item.productName.trim() : 'Item');
      const key = product?.id ?? `name:${name.toLowerCase()}`;
      const line = lines.get(key) ?? { key, name, quantity: 0, variants: [] };
      line.quantity += quantity;
      const variantLabel = variantLabelOf(item, product);
      if (variantLabel && variantLabel.toLowerCase() !== name.toLowerCase()) {
        const existing = line.variants.find((variant) => variant.label === variantLabel);
        if (existing) existing.quantity += quantity;
        else line.variants.push({ label: variantLabel, quantity });
      }
      lines.set(key, line);
    });
  });
  return Array.from(lines.values())
    .map((line) => ({ ...line, variants: line.variants.sort((a, b) => b.quantity - a.quantity) }))
    .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
}

/** "Lekki", "Pickup", or the delivery state. */
export function getOrderArea(order: Order) {
  const loose = order as LooseOrder;
  if (order.fulfillmentMethod === 'pickup' || order.fulfillmentType === 'pickup') return 'Pickup';
  const zone = typeof loose.deliveryZoneName === 'string' ? loose.deliveryZoneName.trim() : '';
  return zone || order.deliveryState?.trim() || '';
}

// ── Settings ─────────────────────────────────────────────────────────────────

export type PreorderSettings = {
  store: PreorderSchedule | null;
};

/** The store's pre-order timing (businesses.data.storefrontPreorderSchedule), set in the shop's admin. */
export function usePreorderSettings(businessId: string | null | undefined) {
  return useQuery({
    queryKey: ['preorder-settings', businessId],
    enabled: Boolean(businessId),
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<PreorderSettings> => {
      const { data, error } = await supabase.from('businesses').select('data').eq('id', businessId!).maybeSingle();
      if (error) throw error;
      const raw = (data?.data ?? {}) as Record<string, unknown>;
      return { store: normalizePreorderSchedule(raw.storefrontPreorderSchedule) };
    },
  });
}

/** A product's own pre-order timing, when the shop turned pre-order on for it (products.data). */
export function getProductPreorder(product: Product | undefined): { enabled: boolean; schedule: PreorderSchedule | null } {
  const loose = (product ?? {}) as Record<string, unknown>;
  return {
    enabled: loose.storefrontPreorderEnabled === true,
    schedule: normalizePreorderSchedule(loose.storefrontPreorderSchedule),
  };
}

/**
 * Whether an Ops product is sold as a pre-order in the shop, directly or through a shop product linked to
 * it, and the timing that applies (the product's own, or null for the store's).
 */
export function getLinkedProductPreorder(productId: string, products: Product[]) {
  const own = getProductPreorder(products.find((product) => product.id === productId));
  if (own.enabled) return own;
  const linked = products.find((product) => (
    (product as Product & { linkedProductId?: string }).linkedProductId === productId && getProductPreorder(product).enabled
  ));
  return linked ? getProductPreorder(linked) : own;
}
