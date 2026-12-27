import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { FYLL_LIME, FYLL_LIME_INK, InitialsAvatar, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { Chip, DayStrip, ErrorLine, Field, Group, ServicesButton, SheetBody, TextButton, parseMoney } from '@/components/services/services-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { DAY_END_MINUTES, DAY_START_MINUTES, DEFAULT_DURATION_MINUTES, formatDuration, formatTime, freeSlots, fromDateKey, newBookingId, type Booking } from '@/lib/bookings';
import { errorText, useSaveBooking } from '@/lib/services-api';
import { useCreateBookingInvoice, wantsInvoice } from '@/lib/booking-invoice';
import { serviceDetails, type ServiceDetails } from '@/lib/simple-services';
import useAuthStore from '@/lib/state/auth-store';
import useFyllStore, { type Customer } from '@/lib/state/fyll-store';

// One form for a new booking and for changing one.
export function BookingForm({ booking, date: startDate, bookings, onSaved, onAddService, onClose }: {
  booking?: Booking; date: string; bookings: Booking[]; onSaved: (booking: Booking) => void; onAddService: () => void; onClose: () => void;
}) {
  const palette = usePaymentsPalette();
  const { formatMoney, currencySymbol } = useBusinessCurrency();
  const customers = useFyllStore((s) => s.customers);
  const products = useFyllStore((s) => s.products);
  const addCustomer = useFyllStore((s) => s.addCustomer);
  const teamMembers = useAuthStore((s) => s.teamMembers);
  const currentUser = useAuthStore((s) => s.currentUser);
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const save = useSaveBooking();
  const makeInvoice = useCreateBookingInvoice();

  const services = useMemo(() => products.map(serviceDetails).filter((item): item is ServiceDetails => item !== null && item.active), [products]);
  const team = useMemo(() => {
    const names = [...new Set(teamMembers.map((member) => member.name?.trim()).filter(Boolean))];
    if (booking?.staffName && !names.includes(booking.staffName)) names.push(booking.staffName);
    return names.length > 1 || booking?.staffName ? names : [];
  }, [teamMembers, booking?.staffName]);

  const [customer, setCustomer] = useState<{ id?: string; name: string; phone: string } | null>(booking ? { id: booking.customerId, name: booking.customerName, phone: booking.customerPhone } : null);
  const [search, setSearch] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  // One or more services, booked back to back: names joined, times and prices added up.
  type Picked = { id?: string; name: string; duration: number; price: number; deposit: number };
  const [picked, setPicked] = useState<Picked[]>(() => {
    if (!booking) return [];
    const ids = booking.serviceIds?.length ? booking.serviceIds : [];
    const found = ids.map((id) => services.find((item) => item.id === id)).filter((item): item is ServiceDetails => Boolean(item));
    return found.length === ids.length && found.length > 1
      ? found.map((item) => ({ id: item.id, name: item.name, duration: item.durationMinutes, price: item.price, deposit: item.deposit }))
      : [{ id: booking.serviceId, name: booking.serviceName, duration: booking.durationMinutes, price: booking.price, deposit: booking.depositAmount }];
  });
  const service = picked.length ? { id: picked[0].id, name: picked.map((item) => item.name).join(' + '), duration: picked.reduce((sum, item) => sum + item.duration, 0) } : null;
  const [price, setPrice] = useState<string>(booking ? String(booking.price) : '');
  const [deposit, setDeposit] = useState<string>(booking?.depositAmount ? String(booking.depositAmount) : '');
  const [staffName, setStaffName] = useState<string>(booking ? booking.staffName : team.find((name) => name === currentUser?.name?.trim()) ?? team[0] ?? '');
  const [date, setDate] = useState<string>(booking?.date ?? startDate);
  const [start, setStart] = useState<number | null>(booking?.startMinutes ?? null);
  const [note, setNote] = useState<string>(booking?.note ?? '');
  const [problem, setProblem] = useState<string>('');
  // Two steps: who and what, then the day and time on their own screen.
  const [step, setStep] = useState<'details' | 'when'>('details');

  const term = search.trim().toLowerCase();
  const digits = term.replace(/\D/g, '');
  const matches = term ? customers.filter((item) => item.fullName.toLowerCase().includes(term) || (digits.length > 3 && item.phone.replace(/\D/g, '').includes(digits))).slice(0, 5) : [];
  const duration = Math.min(service?.duration ?? DEFAULT_DURATION_MINUTES, DAY_END_MINUTES - DAY_START_MINUTES);
  const slots = freeSlots(bookings, { id: booking?.id, date, staffName, durationMinutes: duration });
  // Keep a booking's own time on offer while its day, person and length are unchanged, even if it has already started.
  const ownTime = booking && booking.date === date && booking.staffName === staffName && booking.durationMinutes === duration ? booking.startMinutes : null;
  const times = ownTime !== null && !slots.includes(ownTime) ? [...slots, ownTime].sort((a, b) => a - b) : slots;
  const chosenStart = start !== null && times.includes(start) ? start : null;
  const total = parseMoney(price);
  const depositAmount = parseMoney(deposit);

  const pickService = (item: ServiceDetails) => {
    const on = picked.some((entry) => entry.id === item.id);
    const next = on ? picked.filter((entry) => entry.id !== item.id) : [...picked, { id: item.id, name: item.name, duration: item.durationMinutes, price: item.price, deposit: item.deposit }];
    setPicked(next);
    const nextPrice = next.reduce((sum, entry) => sum + (entry.price || 0), 0);
    const nextDeposit = next.reduce((sum, entry) => sum + (entry.deposit || 0), 0);
    setPrice(nextPrice ? String(nextPrice) : '');
    setDeposit(nextDeposit ? String(nextDeposit) : '');
    setStart(null);
  };

  const detailsProblem = () => {
    if (!(customer?.name ?? search.trim())) return 'Add the customer first.';
    if (!service) return 'Pick a service.';
    if (depositAmount > total) return 'The deposit cannot be more than the price.';
    return '';
  };
  const toWhen = () => {
    const issue = detailsProblem();
    setProblem(issue);
    if (!issue) setStep('when');
  };

  const submit = () => {
    const name = customer?.name ?? search.trim();
    const issue = detailsProblem();
    if (issue || !service) { setProblem(issue || 'Pick a service.'); setStep('details'); return; }
    if (chosenStart === null) { setProblem('Pick a time.'); return; }
    setProblem('');

    const typedPhone = phone.trim();
    const typedDigits = typedPhone.replace(/\D/g, '');
    const known = customer ?? (typedDigits ? customers.map((item) => ({ id: item.id, name: item.fullName, phone: item.phone })).find((item) => item.phone.replace(/\D/g, '') === typedDigits) : undefined);
    const fresh: Customer | null = known ? null : {
      id: Math.random().toString(36).substring(2, 15), fullName: name, email: '', phone: typedPhone, defaultAddress: '', defaultState: '', createdAt: new Date().toISOString(),
    };
    const who = known ?? { id: fresh!.id, name: fresh!.fullName, phone: fresh!.phone };
    const now = new Date().toISOString();
    save.mutate({
      id: booking?.id ?? newBookingId(),
      build: (current) => ({
        id: '', businessId: '', payments: [], status: 'booked', createdAt: now, createdBy: currentUser?.name,
        ...(current ?? {}),
        customerId: who.id, customerName: who.name, customerPhone: who.phone,
        serviceId: service.id, serviceIds: picked.length > 1 ? picked.map((item) => item.id).filter((id): id is string => Boolean(id)) : undefined, serviceName: service.name, staffName, date, startMinutes: chosenStart, durationMinutes: duration,
        price: total, depositAmount, note: note.trim(), updatedAt: now,
      }),
    }, {
      onSuccess: (saved) => {
        // Only after the booking is safely saved, so a failed try never leaves duplicate customers behind.
        if (fresh) void addCustomer(fresh, businessId);
        // Its invoice is made straight away, so its money shows in Invoices. No bank account yet: made later.
        if (wantsInvoice(saved)) makeInvoice.mutate(saved, { onError: () => undefined });
        onSaved(saved);
      },
    });
  };

  if (step === 'when' && service) {
    const dayText = fromDateKey(date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    const whenFooter = (
      <>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
          <Text style={{ color: palette.muted, fontSize: 13 }}>{chosenStart !== null ? `${dayText}, ${formatTime(chosenStart)}` : 'Pick a time'}</Text>
          <Text style={{ color: palette.text, fontSize: 13, fontWeight: '600' }}>{depositAmount > 0 ? `${formatMoney(depositAmount)} deposit` : 'No deposit'}</Text>
        </View>
        <ErrorLine text={problem || (save.isError ? errorText(save.error) : '')} />
        <ServicesButton label={booking ? 'Save changes' : 'Book it'} onPress={submit} busy={save.isPending} disabled={chosenStart === null} />
      </>
    );
    return (
      <SheetBody
        title={service.name}
        sub={[formatDuration(duration), total ? formatMoney(total) : '', customer?.name ?? search.trim()].filter(Boolean).join(' · ')}
        onBack={() => { setProblem(''); setStep('details'); }}
        onClose={onClose}
        footer={whenFooter}
      >
        <DayStrip value={date} onChange={(next) => { setDate(next); setStart(null); }} />
        <View style={{ gap: 10 }}>
          <Text style={{ color: palette.text, fontSize: 17, fontWeight: '600' }}>Time</Text>
          {times.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {times.map((time) => {
                const selected = chosenStart === time;
                return (
                  <Pressable
                    key={time}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => { setStart(time); setProblem(''); }}
                    style={(state) => ({ flexBasis: '48%', flexGrow: 1, minHeight: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: selected ? FYLL_LIME : palette.border, backgroundColor: selected ? FYLL_LIME : isHovered(state) || state.pressed ? palette.cardHover : palette.card })}
                  >
                    <Text style={{ color: selected ? FYLL_LIME_INK : palette.text, fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{formatTime(time)}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : <Text style={{ color: palette.muted, fontSize: 14 }}>No free time left on this day. Try another one.</Text>}
        </View>
        {team.length ? (
          <View style={{ gap: 10 }}>
            <Text style={{ color: palette.text, fontSize: 17, fontWeight: '600' }}>With</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {team.map((name) => <Chip key={name} label={name} selected={staffName === name} onPress={() => { setStaffName(name); setStart(null); }} />)}
            </View>
          </View>
        ) : null}
      </SheetBody>
    );
  }

  const footer = (
    <>
      <ErrorLine text={problem} />
      <ServicesButton label="Choose day and time" onPress={toWhen} />
    </>
  );

  return (
    <SheetBody title={booking ? 'Change booking' : 'New booking'} onClose={onClose} footer={footer}>
      <Group title="Customer">
        {customer ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <InitialsAvatar name={customer.name} palette={palette} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: palette.text, fontSize: 15, fontWeight: '500' }} numberOfLines={1}>{customer.name}</Text>
              {customer.phone ? <Text style={{ color: palette.muted, fontSize: 13 }}>{customer.phone}</Text> : null}
            </View>
            {booking ? null : <TextButton label="Change" onPress={() => setCustomer(null)} />}
          </View>
        ) : (
          <>
            <Field label="Name" value={search} onChangeText={setSearch} placeholder="Type a name or phone number" autoCapitalize="words" />
            {matches.map((item) => (
              <Pressable key={item.id} accessibilityRole="button" onPress={() => setCustomer({ id: item.id, name: item.fullName, phone: item.phone })} style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, borderRadius: 14, paddingHorizontal: 8, backgroundColor: isHovered(state) || state.pressed ? palette.softFill : 'transparent' })}>
                <InitialsAvatar name={item.fullName} palette={palette} size={34} />
                <Text style={{ flex: 1, color: palette.text, fontSize: 15 }} numberOfLines={1}>{item.fullName}</Text>
                <Text style={{ color: palette.muted, fontSize: 13 }}>{item.phone}</Text>
              </Pressable>
            ))}
            {term ? <Field label="Phone number, for a new customer" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="Optional" /> : null}
          </>
        )}
      </Group>

      <Group title="Services">
        {services.length === 0 && !service ? (
          <View style={{ gap: 4 }}>
            <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>You have no services yet. Add what you do and the price, then come back to book it.</Text>
            <TextButton label="Add a service" onPress={onAddService} />
          </View>
        ) : (
          <View style={{ borderRadius: 18, borderWidth: 1, borderColor: palette.border, overflow: 'hidden' }}>
            {services.map((item, index) => {
              const selected = picked.some((entry) => entry.id === item.id);
              return (
                <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => pickService(item)} style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 14, borderTopWidth: index ? 1 : 0, borderTopColor: palette.hairline, backgroundColor: selected ? palette.nudgeBg : isHovered(state) ? palette.cardHover : 'transparent' })}>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={{ color: palette.text, fontSize: 15, fontWeight: selected ? '600' : '500' }} numberOfLines={1}>{item.name}</Text>
                    <Text style={{ color: palette.muted, fontSize: 13 }}>{formatDuration(item.durationMinutes)}</Text>
                  </View>
                  <Text style={{ color: palette.text, fontSize: 14, fontVariant: ['tabular-nums'] }}>{item.price ? formatMoney(item.price) : 'Set price'}</Text>
                  <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: selected ? 0 : 1.5, borderColor: palette.border, backgroundColor: selected ? FYLL_LIME : 'transparent' }}>
                    {selected ? <Check size={14} color={FYLL_LIME_INK} strokeWidth={3} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
        {service ? (
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1 }}><Field label={`Price (${currencySymbol})`} value={price} onChangeText={setPrice} keyboardType="numeric" placeholder="0" /></View>
            <View style={{ flex: 1 }}><Field label={`Deposit (${currencySymbol})`} value={deposit} onChangeText={setDeposit} keyboardType="numeric" placeholder="None" /></View>
          </View>
        ) : null}
      </Group>

      <Field label="Note" value={note} onChangeText={setNote} placeholder="Anything to remember" multiline />
    </SheetBody>
  );
}
