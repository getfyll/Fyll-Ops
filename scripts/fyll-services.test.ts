import { describe, expect, test } from 'bun:test';
import {
  addDays, addPayment, bookingDepositDue, bookingDue, bookingLabel, findClashes, formatDuration, formatTime, freeSlots, layoutColumn, nextBookingStep,
  bookingProgress, needsAttention, nextUp, parseDurationMinutes, summarizeDay, toDateKey, type Booking,
} from '../src/lib/bookings';
import { isOverAYearOld, makeRecordKind, recordKinds, saveVersion, showValue, valueChange, type CustomerRecord } from '../src/lib/customer-records';

const booking = (patch: Partial<Booking> = {}): Booking => ({
  id: 'b1', businessId: 'biz', customerName: 'Tomi Lawal', customerPhone: '', serviceName: 'Fitting', staffName: 'Kemi', date: '2026-12-17',
  startMinutes: 600, durationMinutes: 60, price: 35000, depositAmount: 10000, payments: [], status: 'booked', createdAt: '', updatedAt: '', ...patch,
});

describe('bookings', () => {
  test('reads the durations people actually type', () => {
    const cases: [string, number | null][] = [['2 hrs', 120], ['1.5 hours', 90], ['1 hour 30 mins', 90], ['1hr 30', 90], ['1h30m', 90], ['45 mins', 45], ['1:30', 90], ['90', 90], ['', null], ['soon', null]];
    cases.forEach(([text, minutes]) => expect(parseDurationMinutes(text)).toBe(minutes));
  });

  test('times and days', () => {
    expect([formatTime(0), formatTime(690), formatTime(720), formatTime(1020)]).toEqual(['12:00am', '11:30am', '12:00pm', '5:00pm']);
    expect(formatDuration(150)).toBe('2 hrs 30 mins');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  test('walks from deposit to done, one step at a time', () => {
    let item = booking();
    expect(nextBookingStep(item)).toBe('deposit');
    item = addPayment(item, { kind: 'deposit', amount: 10000, method: 'Transfer' });
    expect([nextBookingStep(item), bookingDepositDue(item), bookingDue(item)]).toEqual(['check_in', 0, 25000]);
    item = { ...item, status: 'in_progress' };
    expect(nextBookingStep(item)).toBe('collect');
    item = addPayment(item, { kind: 'balance', amount: 25000, method: 'Cash' });
    expect(nextBookingStep(item)).toBe('finish');
    expect(nextBookingStep({ ...item, status: 'done' })).toBe(null);
  });

  test('no deposit goes straight to check in, and a deposit never exceeds the price', () => {
    expect(nextBookingStep(booking({ depositAmount: 0 }))).toBe('check_in');
    expect(bookingDepositDue(booking({ price: 5000, depositAmount: 10000 }))).toBe(5000);
  });

  test('cancelled bookings keep money received but owe nothing', () => {
    const paid = addPayment(booking({ id: 'b2' }), { kind: 'deposit', amount: 10000, method: 'Transfer' });
    expect(summarizeDay([booking(), { ...paid, status: 'cancelled' }])).toEqual({ count: 1, booked: 35000, paid: 10000, due: 35000, waiting: 1 });
    expect(bookingLabel({ ...paid, status: 'cancelled' }).label).toBe('Cancelled');
  });

  test('clashes are per person, touching times are fine, and cancelled ones free the slot', () => {
    const slot = { date: '2026-12-17', staffName: 'Kemi', startMinutes: 630, durationMinutes: 60 };
    expect(findClashes([booking()], slot).length).toBe(1);
    expect(findClashes([booking()], { ...slot, id: 'b1' }).length).toBe(0);
    expect(findClashes([booking()], { ...slot, startMinutes: 660 }).length).toBe(0);
    expect(findClashes([booking()], { ...slot, staffName: 'Tobi' }).length).toBe(0);
    expect(findClashes([booking({ status: 'cancelled' })], slot).length).toBe(0);
  });

  test('free times skip busy hours and the part of today that has gone', () => {
    const now = new Date(2026, 11, 17, 9, 10);
    const today = freeSlots([booking()], { date: toDateKey(now), staffName: 'Kemi', durationMinutes: 60 }, now);
    expect(today[0]).toBe(660);
    expect(today.includes(600)).toBe(false);
    expect(freeSlots([], { date: '2026-12-18', staffName: 'Kemi', durationMinutes: 60 }, now)[0]).toBe(480);
  });

  test('home: next up and what needs you', () => {
    const now = new Date(2026, 11, 17, 11, 5);
    const done = { ...addPayment(booking({ id: 'd' }), { kind: 'deposit', amount: 10000, method: 'Cash' }), status: 'done' as const };
    const later = booking({ id: 'l', startMinutes: 900, depositAmount: 0 });
    const past = booking({ id: 'p', startMinutes: 540, durationMinutes: 60, depositAmount: 0 });
    const here = booking({ id: 'h', startMinutes: 480, status: 'in_progress' });
    expect(nextUp([past, later], now)?.id).toBe('l');
    expect(nextUp([past, later, here], now)?.id).toBe('h');
    expect(nextUp([booking({ date: '2026-12-18' })], now)).toBeNull();
    expect(needsAttention([done, later, booking({ id: 'old', date: '2026-12-01' }), booking({ id: 'soon', date: '2026-12-20' })], now).map((b) => b.id)).toEqual(['d', 'soon']);
    expect([booking(), later, here, done, { ...done, payments: [{ id: 'x', kind: 'balance' as const, amount: 35000, method: 'Cash' as const, at: '' }] }].map(bookingProgress)).toEqual([1, 2, 3, 3, 4]);
  });

  test('overlapping bookings sit side by side', () => {
    const items = layoutColumn([booking(), booking({ id: 'b2', startMinutes: 630 }), booking({ id: 'b3', startMinutes: 720 })]);
    expect(items.map((item) => [item.booking.id, item.lane, item.lanes])).toEqual([['b1', 0, 2], ['b2', 1, 2], ['b3', 0, 1]]);
  });

  test('a short booking inside a long one does not hide a later overlap', () => {
    const items = layoutColumn([booking({ durationMinutes: 180 }), booking({ id: 'b2', startMinutes: 610, durationMinutes: 20 }), booking({ id: 'b3', startMinutes: 700 })]);
    expect(items.map((item) => item.lanes)).toEqual([2, 2, 2]);
  });
});

describe('customer records', () => {
  const measurements = recordKinds([])[0];
  const first = saveVersion({ businessId: 'biz', customerId: 'c1', kind: measurements, unit: 'in', values: { Waist: '28', Hip: '39.5' }, now: new Date('2026-06-03') });
  const record = (first as { record: CustomerRecord }).record;

  test('an update adds a version and keeps the old one', () => {
    const second = saveVersion({ record, businessId: 'biz', customerId: 'c1', kind: measurements, unit: 'in', values: { Waist: '29', Hip: '39.5' }, now: new Date('2026-12-12') }) as { record: CustomerRecord };
    expect(second.record.versions.map((version) => version.values.Waist)).toEqual(['29', '28']);
    expect(valueChange('Waist', second.record.versions[0], second.record.versions[1], 'in')).toBe('+1');
    expect(valueChange('Hip', second.record.versions[0], second.record.versions[1], 'in')).toBe('');
  });

  test('saving in centimetres without changes does not drift', () => {
    const shown = { Waist: showValue('28', 'in', 'cm'), Hip: showValue('39.5', 'in', 'cm') };
    expect(shown).toEqual({ Waist: '71.1', Hip: '100.3' });
    const second = saveVersion({ record, businessId: 'biz', customerId: 'c1', kind: measurements, unit: 'cm', values: shown }) as { record: CustomerRecord };
    expect(showValue(second.record.versions[0].values.Waist, 'cm', 'in')).toBe('28');
    expect(showValue(second.record.versions[0].values.Hip, 'cm', 'in')).toBe('39.5');
    expect(valueChange('Waist', second.record.versions[0], second.record.versions[1], 'in')).toBe('');
  });

  test('bad and empty entries are refused, a decimal comma is accepted', () => {
    const save = (values: Record<string, string>) => saveVersion({ businessId: 'biz', customerId: 'c1', kind: measurements, unit: 'in', values });
    expect(save({ Waist: 'abc' })).toEqual({ error: 'Use numbers only for Waist.' });
    expect(save({ Waist: ' ' })).toEqual({ error: 'Fill in at least one box.' });
    expect((save({ Waist: '28,5' }) as { record: CustomerRecord }).record.versions[0].values.Waist).toBe('28.5');
  });

  test('text records keep commas', () => {
    const hair = recordKinds([])[1];
    const saved = saveVersion({ businessId: 'biz', customerId: 'c1', kind: hair, unit: 'in', values: { Scalp: 'Dry, sensitive' } }) as { record: CustomerRecord };
    expect(saved.record.versions[0].values.Scalp).toBe('Dry, sensitive');
    expect(saved.record.versions[0].unit).toBeUndefined();
  });

  test('rows and kinds a business adds show up for every customer', () => {
    const lashes = makeRecordKind('Eyelashes', 'Curl, Length, Curl', recordKinds([]));
    expect(lashes).toEqual({ kind: 'eyelashes', name: 'Eyelashes', numeric: false, fields: ['Curl', 'Length'] });
    expect(makeRecordKind('Hair', 'x', recordKinds([]))).toEqual({ error: 'You already have Hair.' });
    const withNeck = { ...record, versions: [{ ...record.versions[0], values: { ...record.versions[0].values, Neck: '13' } }] };
    expect(recordKinds([withNeck])[0].fields.at(-1)).toBe('Neck');
    expect(recordKinds([])[0].fields.includes('Neck')).toBe(false);
  });

  test('flags measurements over a year old', () => {
    expect(isOverAYearOld('2025-09-30T00:00:00Z', new Date('2026-12-17'))).toBe(true);
    expect(isOverAYearOld('2026-06-03T00:00:00Z', new Date('2026-12-17'))).toBe(false);
  });
});
