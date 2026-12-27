// Fyll Services bookings: one appointment for one customer. Pure logic only, so it can be tested without the app.
// Stored in the staff-only `service_bookings` table (supabase/migrations/20261217170000_fyll_services.sql).

export type BookingStatus = 'booked' | 'in_progress' | 'done' | 'cancelled' | 'no_show';
export type BookingPaymentMethod = 'Transfer' | 'Cash' | 'Card';

export interface BookingPayment {
  id: string;
  kind: 'deposit' | 'balance';
  amount: number;
  method: BookingPaymentMethod;
  at: string;
  by?: string;
}

export interface Booking {
  id: string;
  businessId: string;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  serviceId?: string;
  /** When more than one service is booked together: all of them, in order. serviceName joins their names. */
  serviceIds?: string[];
  serviceName: string;
  staffName: string; // '' = nobody chosen
  date: string; // YYYY-MM-DD, the business's own calendar day
  startMinutes: number; // minutes after midnight
  durationMinutes: number;
  price: number;
  depositAmount: number; // 0 = no deposit needed
  payments: BookingPayment[];
  status: BookingStatus;
  note?: string;
  /** The Fyll Pay invoice that asks for this booking's money, and how much of it is already recorded here. */
  invoiceId?: string;
  invoicePaid?: number;
  /** What happened, oldest first: check in, done, cancelled and so on. Payments carry their own times. */
  activity?: { id: string; text: string; at: string; tone?: 'good' | 'warn' | 'bad' | 'neutral' }[];
  createdAt: string;
  createdBy?: string;
  updatedAt: string;
}

export const BOOKING_PAYMENT_METHODS: BookingPaymentMethod[] = ['Transfer', 'Cash', 'Card'];
export const DEFAULT_DURATION_MINUTES = 60;
export const DAY_START_MINUTES = 8 * 60;
export const DAY_END_MINUTES = 20 * 60;

export const newBookingId = () => `bkg-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

// ---- Days and times. Dates stay as local YYYY-MM-DD text, so a booking never slips to another day across time zones.
export const toDateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export const fromDateKey = (key: string) => {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, (month ?? 1) - 1, day ?? 1);
};

export const addDays = (key: string, days: number) => {
  const date = fromDateKey(key);
  date.setDate(date.getDate() + days);
  return toDateKey(date);
};

export const formatTime = (minutes: number) => {
  const hours = Math.floor(minutes / 60) % 24;
  return `${hours % 12 === 0 ? 12 : hours % 12}:${String(minutes % 60).padStart(2, '0')}${hours >= 12 ? 'pm' : 'am'}`;
};

export const formatTimeRange = (booking: Pick<Booking, 'startMinutes' | 'durationMinutes'>) =>
  `${formatTime(booking.startMinutes)} to ${formatTime(booking.startMinutes + booking.durationMinutes)}`;

export const formatDuration = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} mins`;
  return `${hours} ${hours === 1 ? 'hr' : 'hrs'}${rest ? ` ${rest} mins` : ''}`;
};

/** Reads the free-text duration on a service: "2 hrs", "1.5 hours", "1 hour 30 mins", "45 mins", "1:30" or "90". */
export const parseDurationMinutes = (value?: string | null): number | null => {
  const text = (value ?? '').trim().toLowerCase();
  if (!text) return null;
  const clock = text.match(/^(\d{1,2}):(\d{2})$/);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]) || null;
  const hours = text.match(/(\d+(?:\.\d+)?)\s*h/);
  const minutes = text.match(/(\d+)\s*m/) ?? (hours ? text.match(/h[a-z]*\s*(?:and\s*)?(\d+)\s*$/) : null);
  if (hours || minutes) return Math.round(Number(hours?.[1] ?? 0) * 60 + Number(minutes?.[1] ?? 0)) || null;
  const plain = text.match(/^\d+$/);
  return plain ? Number(text) || null : null;
};

// ---- Money
export const bookingPaid = (booking: Pick<Booking, 'payments'>) =>
  (booking.payments ?? []).reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);

export const bookingDue = (booking: Pick<Booking, 'payments' | 'price'>) => Math.max(0, booking.price - bookingPaid(booking));

/** The part of the deposit that has not been paid yet. */
export const bookingDepositDue = (booking: Pick<Booking, 'payments' | 'price' | 'depositAmount'>) =>
  Math.max(0, Math.min(booking.depositAmount, booking.price) - bookingPaid(booking));

const isLive = (booking: Pick<Booking, 'status'>) => booking.status !== 'cancelled' && booking.status !== 'no_show';

/** A day's totals. Cancelled and missed bookings keep what was paid but never add to what is booked or still owed. */
export const summarizeDay = (bookings: Booking[]) => {
  const live = bookings.filter(isLive);
  return {
    count: live.length,
    booked: live.reduce((sum, booking) => sum + booking.price, 0),
    paid: bookings.reduce((sum, booking) => sum + bookingPaid(booking), 0),
    due: live.reduce((sum, booking) => sum + bookingDue(booking), 0),
    waiting: live.filter((booking) => booking.status === 'booked' && bookingDepositDue(booking) > 0).length,
  };
};

export const addPayment = (
  booking: Booking,
  payment: { kind: BookingPayment['kind']; amount: number; method: BookingPaymentMethod; by?: string },
  now = new Date(),
): Booking => ({
  ...booking,
  payments: [...(booking.payments ?? []), { ...payment, id: `pay-${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: now.toISOString() }],
});

// ---- What happens next
export type BookingStep = 'deposit' | 'check_in' | 'collect' | 'finish' | null;

/** The single next thing to do for a booking, so each one only ever shows one main button. */
export const nextBookingStep = (booking: Booking): BookingStep => {
  if (booking.status === 'booked') return bookingDepositDue(booking) > 0 ? 'deposit' : 'check_in';
  if (booking.status === 'in_progress') return bookingDue(booking) > 0 ? 'collect' : 'finish';
  return null;
};

export type BookingTone = 'verified' | 'awaiting' | 'review' | 'rejected' | 'closed';

export const bookingLabel = (booking: Booking): { label: string; tone: BookingTone } => {
  if (booking.status === 'cancelled') return { label: 'Cancelled', tone: 'closed' };
  if (booking.status === 'no_show') return { label: 'Did not come', tone: 'rejected' };
  if (booking.status === 'done') return bookingDue(booking) > 0 ? { label: 'Balance owed', tone: 'awaiting' } : { label: 'Done', tone: 'closed' };
  if (booking.status === 'in_progress') return { label: 'Here now', tone: 'review' };
  if (bookingDepositDue(booking) > 0) return { label: 'Deposit needed', tone: 'awaiting' };
  return { label: bookingPaid(booking) > 0 ? 'Deposit paid' : 'Booked', tone: 'verified' };
};

/** How far a booking has got, for the four-step bar: booked, deposit, checked in, paid. */
export const bookingProgress = (booking: Booking) => {
  if (booking.status === 'done') return bookingDue(booking) > 0 ? 3 : 4;
  if (booking.status === 'in_progress') return 3;
  if (booking.status === 'booked') return bookingDepositDue(booking) > 0 ? 1 : 2;
  return 0;
};

/** The next booking today that has not finished: the one in progress, else the next one to start. */
export const nextUp = (bookings: Booking[], now = new Date()) => {
  const today = toDateKey(now);
  const minutes = now.getHours() * 60 + now.getMinutes();
  const open = sortBookings(bookings.filter((booking) => booking.date === today && (booking.status === 'in_progress' || booking.status === 'booked')));
  return open.find((booking) => booking.status === 'in_progress')
    ?? open.find((booking) => booking.startMinutes + booking.durationMinutes > minutes)
    ?? open[0]
    ?? null;
};

/** What needs the owner: deposits still to come for bookings ahead, and balances owed on finished ones. */
export const needsAttention = (bookings: Booking[], now = new Date()) => {
  const today = toDateKey(now);
  return [...bookings]
    .filter((booking) => (booking.status === 'booked' && booking.date >= today && bookingDepositDue(booking) > 0)
      || (booking.status === 'done' && bookingDue(booking) > 0))
    .sort((a, b) => a.date.localeCompare(b.date) || a.startMinutes - b.startMinutes);
};

// ---- Fitting bookings into the day
export const sortBookings = (bookings: Booking[]) =>
  [...bookings].sort((a, b) => a.startMinutes - b.startMinutes || a.customerName.localeCompare(b.customerName));

/** Live bookings for the same person that overlap this time. */
export const findClashes = (
  bookings: Booking[],
  slot: { id?: string; date: string; staffName: string; startMinutes: number; durationMinutes: number },
) => bookings.filter((booking) => (
  isLive(booking)
  && booking.id !== slot.id
  && booking.date === slot.date
  && booking.staffName === slot.staffName
  && slot.startMinutes < booking.startMinutes + booking.durationMinutes
  && slot.startMinutes + slot.durationMinutes > booking.startMinutes
));

/** Free half-hour start times for a person on a day. Times already gone today are left out. */
export const freeSlots = (
  bookings: Booking[],
  slot: { id?: string; date: string; staffName: string; durationMinutes: number },
  now = new Date(),
) => {
  const earliest = slot.date === toDateKey(now) ? now.getHours() * 60 + now.getMinutes() : 0;
  const times: number[] = [];
  for (let start = DAY_START_MINUTES; start + slot.durationMinutes <= DAY_END_MINUTES; start += 30) {
    if (start < earliest) continue;
    if (findClashes(bookings, { ...slot, startMinutes: start }).length === 0) times.push(start);
  }
  return times;
};

/** Side-by-side lanes for bookings that overlap in one calendar column, so none is hidden behind another. */
export const layoutColumn = (bookings: Booking[]) => {
  const placed: { booking: Booking; lane: number; lanes: number }[] = [];
  let group: { booking: Booking; lane: number; lanes: number }[] = [];
  let groupEnd = -1;
  const closeGroup = () => {
    const lanes = group.reduce((max, item) => Math.max(max, item.lane + 1), 1);
    group.forEach((item) => { item.lanes = lanes; });
    placed.push(...group);
    group = [];
  };
  sortBookings(bookings).forEach((booking) => {
    if (booking.startMinutes >= groupEnd) closeGroup();
    const busy = new Set(group.filter((item) => item.booking.startMinutes + item.booking.durationMinutes > booking.startMinutes).map((item) => item.lane));
    let lane = 0;
    while (busy.has(lane)) lane += 1;
    group.push({ booking, lane, lanes: 1 });
    groupEnd = Math.max(group.length === 1 ? -1 : groupEnd, booking.startMinutes + booking.durationMinutes);
  });
  closeGroup();
  return placed;
};
