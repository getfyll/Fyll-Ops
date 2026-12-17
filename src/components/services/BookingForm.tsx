import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { InitialsAvatar, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { Chip, DayStrip, ErrorLine, Field, Group, ServicesButton, SheetBody, TextButton, parseMoney } from '@/components/services/services-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { DAY_END_MINUTES, DAY_START_MINUTES, DEFAULT_DURATION_MINUTES, formatDuration, formatTime, freeSlots, newBookingId, type Booking } from '@/lib/bookings';
import { errorText, useSaveBooking } from '@/lib/services-api';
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

  const services = useMemo(() => products.map(serviceDetails).filter((item): item is ServiceDetails => item !== null && item.active), [products]);
  const team = useMemo(() => {
    const names = [...new Set(teamMembers.map((member) => member.name?.trim()).filter(Boolean))];
    if (booking?.staffName && !names.includes(booking.staffName)) names.push(booking.staffName);
    return names.length > 1 || booking?.staffName ? names : [];
  }, [teamMembers, booking?.staffName]);

  const [customer, setCustomer] = useState<{ id?: string; name: string; phone: string } | null>(booking ? { id: booking.customerId, name: booking.customerName, phone: booking.customerPhone } : null);
  const [search, setSearch] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [service, setService] = useState<{ id?: string; name: string; duration: number } | null>(booking ? { id: booking.serviceId, name: booking.serviceName, duration: booking.durationMinutes } : null);
  const [price, setPrice] = useState<string>(booking ? String(booking.price) : '');
  const [deposit, setDeposit] = useState<string>(booking?.depositAmount ? String(booking.depositAmount) : '');
  const [staffName, setStaffName] = useState<string>(booking ? booking.staffName : team.find((name) => name === currentUser?.name?.trim()) ?? team[0] ?? '');
  const [date, setDate] = useState<string>(booking?.date ?? startDate);
  const [start, setStart] = useState<number | null>(booking?.startMinutes ?? null);
  const [note, setNote] = useState<string>(booking?.note ?? '');
  const [problem, setProblem] = useState<string>('');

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
    setService({ id: item.id, name: item.name, duration: item.durationMinutes });
    setPrice(item.price ? String(item.price) : '');
    setDeposit(item.deposit ? String(item.deposit) : '');
  };

  const submit = () => {
    const name = customer?.name ?? search.trim();
    if (!name) { setProblem('Add the customer first.'); return; }
    if (!service) { setProblem('Pick a service.'); return; }
    if (chosenStart === null) { setProblem('Pick a time.'); return; }
    if (depositAmount > total) { setProblem('The deposit cannot be more than the price.'); return; }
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
        serviceId: service.id, serviceName: service.name, staffName, date, startMinutes: chosenStart, durationMinutes: duration,
        price: total, depositAmount, note: note.trim(), updatedAt: now,
      }),
    }, {
      onSuccess: (saved) => {
        // Only after the booking is safely saved, so a failed try never leaves duplicate customers behind.
        if (fresh) void addCustomer(fresh, businessId);
        onSaved(saved);
      },
    });
  };

  const footer = (
    <>
      <ErrorLine text={problem || (save.isError ? errorText(save.error) : '')} />
      <ServicesButton label={booking ? 'Save changes' : 'Book it'} onPress={submit} busy={save.isPending} />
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

      <Group title="Service">
        {services.length === 0 && !service ? (
          <View style={{ gap: 4 }}>
            <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>You have no services yet. Add what you do and the price, then come back to book it.</Text>
            <TextButton label="Add a service" onPress={onAddService} />
          </View>
        ) : (
          <View style={{ borderRadius: 18, borderWidth: 1, borderColor: palette.border, overflow: 'hidden' }}>
            {services.map((item, index) => {
              const selected = service?.id === item.id;
              return (
                <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => pickService(item)} style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 14, borderTopWidth: index ? 1 : 0, borderTopColor: palette.hairline, backgroundColor: selected ? palette.nudgeBg : isHovered(state) ? palette.cardHover : 'transparent' })}>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={{ color: palette.text, fontSize: 15, fontWeight: selected ? '600' : '500' }} numberOfLines={1}>{item.name}</Text>
                    <Text style={{ color: palette.muted, fontSize: 13 }}>{formatDuration(item.durationMinutes)}</Text>
                  </View>
                  <Text style={{ color: palette.text, fontSize: 14, fontVariant: ['tabular-nums'] }}>{item.price ? formatMoney(item.price) : 'Set price'}</Text>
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

      {team.length ? (
        <Group title="Who is doing it">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {team.map((name) => <Chip key={name} label={name} selected={staffName === name} onPress={() => setStaffName(name)} />)}
          </View>
        </Group>
      ) : null}

      <Group title="Day and time">
        <DayStrip value={date} onChange={setDate} />
        {times.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {times.map((time) => <Chip key={time} label={formatTime(time)} selected={chosenStart === time} onPress={() => setStart(time)} />)}
          </View>
        ) : <Text style={{ color: palette.muted, fontSize: 14 }}>No free time left on this day. Try another one.</Text>}
      </Group>

      <Field label="Note" value={note} onChangeText={setNote} placeholder="Anything to remember" multiline />
    </SheetBody>
  );
}
