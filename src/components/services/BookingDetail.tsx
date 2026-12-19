import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChevronRight, MessageCircle } from 'lucide-react-native';
import { InitialsAvatar, MoneyText, StatusDot, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { Chip, ErrorLine, Group, ServicesButton, SheetBody, TextButton } from '@/components/services/services-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import {
  BOOKING_PAYMENT_METHODS, addPayment, bookingProgress, bookingDepositDue, bookingDue, bookingLabel, bookingPaid, formatTime, formatTimeRange, fromDateKey, nextBookingStep,
  type Booking, type BookingPaymentMethod,
} from '@/lib/bookings';
import { openWhatsApp } from '@/lib/open-whatsapp';
import { errorText, useChangeBooking } from '@/lib/services-api';
import useAuthStore from '@/lib/state/auth-store';

// One booking, with a single main button for whatever comes next.
export function BookingDetail({ booking, onClose, onEdit, onOpenCustomer }: { booking: Booking; onClose: () => void; onEdit: () => void; onOpenCustomer: (id: string) => void }) {
  const palette = usePaymentsPalette();
  const { formatMoney } = useBusinessCurrency();
  const { businessName } = useBusinessSettings();
  const staff = useAuthStore((s) => s.currentUser?.name);
  const change = useChangeBooking();
  const [method, setMethod] = useState<BookingPaymentMethod>('Transfer');
  const [confirming, setConfirming] = useState<string | null>(null); // 'cancelled', 'no_show' or a payment id

  const step = nextBookingStep(booking);
  const label = bookingLabel(booking);
  const paid = bookingPaid(booking);
  const due = bookingDue(booking);
  const depositDue = bookingDepositDue(booking);
  const closed = booking.status === 'cancelled' || booking.status === 'no_show';
  const owesAfterDone = booking.status === 'done' && due > 0;
  const day = fromDateKey(booking.date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  const apply = (update: (current: Booking) => Booking) => { setConfirming(null); change.mutate({ id: booking.id, change: update }); };
  // Amounts come from the freshest saved copy, so two people tapping at once cannot record the same money twice.
  const takeDeposit = () => apply((current) => {
    const amount = bookingDepositDue(current);
    return amount > 0 ? addPayment(current, { kind: 'deposit', amount, method, by: staff }) : current;
  });
  const collect = () => apply((current) => {
    const amount = bookingDue(current);
    return { ...(amount > 0 ? addPayment(current, { kind: 'balance', amount, method, by: staff }) : current), status: 'done' };
  });
  const setStatus = (status: Booking['status']) => apply((current) => ({ ...current, status }));

  const sendMessage = () => {
    const first = booking.customerName.trim().split(/\s+/)[0];
    const money = depositDue > 0 ? ` Please send the ${formatMoney(depositDue)} deposit to hold your time.` : due > 0 ? ` You have ${formatMoney(due)} left to pay.` : '';
    void openWhatsApp(booking.customerPhone, `Hi ${first}, your ${booking.serviceName} with ${businessName || 'us'} is booked for ${day} at ${formatTime(booking.startMinutes)}.${money}`);
  };

  const methods = (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {BOOKING_PAYMENT_METHODS.map((item) => <Chip key={item} label={item} selected={method === item} onPress={() => setMethod(item)} />)}
    </View>
  );
  const busy = change.isPending;
  const footer = (
    <>
      <ErrorLine text={change.isError ? errorText(change.error) : ''} />
      {step === 'deposit' ? (
        <>
          {method === 'Transfer' ? <Text style={{ color: palette.muted, fontSize: 13, lineHeight: 18 }}>Check your bank app first to be sure the money is in.</Text> : null}
          {methods}
          <ServicesButton label={`Deposit received, ${formatMoney(depositDue)}`} onPress={takeDeposit} busy={busy} />
          <View style={{ alignItems: 'center' }}><TextButton label="Check in without a deposit" onPress={() => setStatus('in_progress')} disabled={busy} /></View>
        </>
      ) : step === 'check_in' ? <ServicesButton label="Check in" onPress={() => setStatus('in_progress')} busy={busy} />
        : step === 'collect' || owesAfterDone ? (
          <>
            {methods}
            <ServicesButton label={`Collect ${formatMoney(due)}`} onPress={collect} busy={busy} />
            {owesAfterDone ? null : <View style={{ alignItems: 'center' }}><TextButton label="Finish, they will pay later" onPress={() => setStatus('done')} disabled={busy} /></View>}
          </>
        ) : step === 'finish' ? <ServicesButton label="Mark as done" onPress={() => setStatus('done')} busy={busy} /> : null}
    </>
  );

  const row = (name: string, value: string, strong = false) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 16 }}>
      <Text style={{ color: palette.muted, fontSize: 14 }}>{name}</Text>
      <Text style={{ color: palette.text, fontSize: 14, fontWeight: strong ? '600' : '400', fontVariant: ['tabular-nums'] }}>{value}</Text>
    </View>
  );

  return (
    <SheetBody title={booking.serviceName} onClose={onClose} footer={step || owesAfterDone || change.isError ? footer : undefined}>
      <View style={{ gap: 6 }}>
        <StatusDot tone={label.tone} label={label.label} palette={palette} fontSize={14} />
        <Text style={{ color: palette.text, fontSize: 16 }}>{day}</Text>
        <Text style={{ color: palette.muted, fontSize: 14 }}>{formatTimeRange(booking)}{booking.staffName ? ` with ${booking.staffName}` : ''}</Text>
      </View>

      {closed ? null : (
        <View accessibilityLabel={`Step ${bookingProgress(booking)} of 4`} style={{ flexDirection: 'row', gap: 6 }}>
          {['Booked', 'Deposit', 'Checked in', 'Paid'].map((name, index) => {
            const reached = index < bookingProgress(booking);
            return (
              <View key={name} style={{ flex: 1, gap: 6 }}>
                <View style={{ height: 5, borderRadius: 9, backgroundColor: reached ? palette.limeOnSurface : palette.outline }} />
                <Text style={{ color: reached ? palette.text : palette.faint, fontSize: 12, fontWeight: '600' }} numberOfLines={1}>{name}</Text>
              </View>
            );
          })}
        </View>
      )}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${booking.customerName}'s details`}
        disabled={!booking.customerId}
        onPress={() => booking.customerId && onOpenCustomer(booking.customerId)}
        style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: palette.border, backgroundColor: isHovered(state) || state.pressed ? palette.cardHover : 'transparent' })}
      >
        <InitialsAvatar name={booking.customerName} palette={palette} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={{ color: palette.text, fontSize: 15, fontWeight: '500' }} numberOfLines={1}>{booking.customerName}</Text>
          <Text style={{ color: palette.muted, fontSize: 13 }}>Measurements and saved details</Text>
        </View>
        <ChevronRight size={18} color={palette.faint} />
      </Pressable>

      <View style={{ gap: 10 }}>
        <View style={{ gap: 2 }}>
          <Text style={{ color: palette.muted, fontSize: 13 }}>{closed ? 'Paid' : 'Left to pay'}</Text>
          <MoneyText style={{ color: palette.text, fontSize: 28 }}>{formatMoney(closed ? paid : due)}</MoneyText>
        </View>
        {row('Price', formatMoney(booking.price))}
        {(booking.payments ?? []).map((payment) => (
          <View key={payment.id} style={{ gap: 2 }}>
            {row(`${payment.kind === 'deposit' ? 'Deposit' : 'Paid'}, ${payment.method.toLowerCase()}`, formatMoney(payment.amount))}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ color: palette.faint, fontSize: 13 }}>{new Date(payment.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}{payment.by ? `, ${payment.by}` : ''}</Text>
              <TextButton
                label={confirming === payment.id ? 'Yes, remove it' : 'Remove'}
                danger={confirming === payment.id}
                disabled={busy}
                onPress={() => confirming === payment.id ? apply((current) => ({ ...current, payments: current.payments.filter((item) => item.id !== payment.id) })) : setConfirming(payment.id)}
              />
            </View>
          </View>
        ))}
        {closed && paid > 0 ? <Text style={{ color: palette.muted, fontSize: 13, lineHeight: 18 }}>If you agreed a refund, send it from your bank. Fyll does not move the money.</Text> : null}
      </View>

      {booking.note ? <Group title="Note"><Text style={{ color: palette.textSoft, fontSize: 14, lineHeight: 21 }}>{booking.note}</Text></Group> : null}

      {booking.status === 'booked' ? (
        <View style={{ gap: 10 }}>
          <ServicesButton kind="plain" label="Send on WhatsApp" Icon={MessageCircle} onPress={sendMessage} />
          <ServicesButton kind="plain" label="Change booking" onPress={onEdit} />
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 28 }}>
            <TextButton label={confirming === 'no_show' ? 'Yes, did not come' : 'Did not come'} danger={confirming === 'no_show'} disabled={busy} onPress={() => confirming === 'no_show' ? setStatus('no_show') : setConfirming('no_show')} />
            <TextButton label={confirming === 'cancelled' ? 'Yes, cancel it' : 'Cancel booking'} danger disabled={busy} onPress={() => confirming === 'cancelled' ? setStatus('cancelled') : setConfirming('cancelled')} />
          </View>
        </View>
      ) : booking.status === 'in_progress' ? (
        <View style={{ alignItems: 'center' }}><TextButton label="Undo check in" onPress={() => setStatus('booked')} disabled={busy} /></View>
      ) : booking.status === 'done' ? (
        <View style={{ alignItems: 'center' }}><TextButton label="Reopen this booking" onPress={() => setStatus('in_progress')} disabled={busy} /></View>
      ) : null}
    </SheetBody>
  );
}
