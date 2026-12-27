import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Banknote, Check, ChevronRight, CreditCard, Landmark, MoreVertical, type LucideIcon } from 'lucide-react-native';
import { InitialsAvatar, MoneyText, StatusDot, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { ErrorLine, Group, ServicesButton, SheetBody, TextButton } from '@/components/services/services-ui';
import { invoiceChip, wasSent } from '@/components/services/simple-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import {
  BOOKING_PAYMENT_METHODS, addPayment, bookingProgress, bookingDepositDue, bookingDue, bookingLabel, bookingPaid, formatTime, formatTimeRange, fromDateKey, nextBookingStep,
  type Booking, type BookingPaymentMethod,
} from '@/lib/bookings';
import { useBookingInvoice } from '@/lib/booking-invoice';
import { openWhatsApp } from '@/lib/open-whatsapp';
import { balanceAsked } from '@/lib/invoices';
import { useInvoiceActions } from '@/lib/invoice-actions';
import { invoicePaymentList } from '@/lib/invoice-receipt';
import { formatQuoteTime } from '@/lib/quotes';
import { errorText, useChangeBooking } from '@/lib/services-api';
import useAuthStore from '@/lib/state/auth-store';

type Tone = 'good' | 'warn' | 'bad' | 'neutral';
const note = (current: Booking, text: string, tone: Tone = 'neutral'): Booking => ({
  ...current,
  activity: [...(current.activity ?? []), { id: `act-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, text, at: new Date().toISOString(), tone }],
});

// One booking: when, who, the money and what happened. One main button for what comes next sits at the bottom;
// everything else (change, send details, did not come, cancel) is in the ⋮ menu.
export function BookingDetail({ booking, onClose, onEdit, onOpenCustomer }: { booking: Booking; onClose: () => void; onEdit: () => void; onOpenCustomer: (id: string) => void }) {
  const palette = usePaymentsPalette();
  const router = useRouter();
  const { formatMoney } = useBusinessCurrency();
  const { businessName } = useBusinessSettings();
  const staff = useAuthStore((s) => s.currentUser?.name);
  const change = useChangeBooking();
  const payLink = useBookingInvoice(booking);
  const invoiceActions = useInvoiceActions(payLink.openInvoice);
  const [method, setMethod] = useState<BookingPaymentMethod>('Cash');
  const [recording, setRecording] = useState<boolean>(false);
  const [menu, setMenu] = useState<boolean>(false);
  const [confirming, setConfirming] = useState<string | null>(null); // 'cancelled', 'no_show' or a payment id

  const step = nextBookingStep(booking);
  const label = bookingLabel(booking);
  const paid = bookingPaid(booking);
  const due = bookingDue(booking);
  const depositDue = bookingDepositDue(booking);
  const closed = booking.status === 'cancelled' || booking.status === 'no_show';
  const owesAfterDone = booking.status === 'done' && due > 0;
  const day = fromDateKey(booking.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const first = booking.customerName.trim().split(/\s+/)[0] || 'them';
  const busy = change.isPending || invoiceActions.busy;

  const apply = (update: (current: Booking) => Booking) => { setConfirming(null); setMenu(false); setRecording(false); change.mutate({ id: booking.id, change: update }); };
  // Money is saved on the booking's invoice (so it shows in Invoices and on the receipt); the booking copies it.
  // Only a booking with no invoice yet (no bank account added) keeps the money on the booking alone.
  const linkStage = payLink.stage;
  const onInvoice = Boolean(payLink.openInvoice);
  const takeDeposit = () => {
    if (onInvoice && linkStage === 'waiting') { setRecording(false); invoiceActions.confirmDeposit(undefined, method); return; }
    // Amounts come from the freshest saved copy, so two people tapping at once cannot record the same money twice.
    apply((current) => {
      const amount = bookingDepositDue(current);
      return amount > 0 ? addPayment(current, { kind: 'deposit', amount, method, by: staff }) : current;
    });
  };
  const collect = () => {
    if (onInvoice && (linkStage === 'waiting' || linkStage === 'deposit_paid')) {
      if (linkStage === 'waiting') invoiceActions.paidInFull(method); else invoiceActions.balanceReceived(undefined, method);
      apply((current) => note({ ...current, status: 'done' }, 'Done', 'good'));
      return;
    }
    apply((current) => {
      const amount = bookingDue(current);
      return note({ ...(amount > 0 ? addPayment(current, { kind: 'balance', amount, method, by: staff }) : current), status: 'done' }, 'Done', 'good');
    });
  };
  const STATUS_TEXT: Record<Booking['status'], [string, Tone]> = {
    booked: ['Moved back to booked', 'neutral'], in_progress: ['Checked in', 'good'], done: ['Done', 'good'], cancelled: ['Booking cancelled', 'bad'], no_show: ['Did not come', 'bad'],
  };
  const setStatus = (status: Booking['status']) => {
    // Cancelled or missed before anything was paid: the invoice is cancelled too, so it is not still owed.
    if ((status === 'cancelled' || status === 'no_show') && linkStage === 'waiting' && !(payLink.openInvoice?.payments ?? []).length) invoiceActions.cancel();
    changeStatus(status);
  };
  const changeStatus = (status: Booking['status']) => apply((current) => note({ ...current, status }, `${STATUS_TEXT[status][0]}${staff ? ` by ${staff}` : ''}`, STATUS_TEXT[status][1]));
  const askToPay = () => payLink.create.mutate(undefined, {
    onSuccess: (id) => { onClose(); router.push(`/invoice/send?id=${encodeURIComponent(id)}` as never); },
  });
  const sendDetails = () => {
    setMenu(false);
    const money = depositDue > 0 ? ` Please send the ${formatMoney(depositDue)} deposit to hold your time.` : due > 0 ? ` You have ${formatMoney(due)} left to pay.` : '';
    void openWhatsApp(booking.customerPhone, `Hi ${first}, your ${booking.serviceName} with ${businessName || 'us'} is booked for ${day} at ${formatTime(booking.startMinutes)}.${money}`);
  };

  // ---- Footer: only the next step ----
  // Money paid on the Fyll Pay link records itself once the receipt is confirmed, so there is nothing to tap.
  // "Received" is only for money that came another way: cash, a card, or a transfer outside the link.
  const moneyStep = step === 'deposit' || step === 'collect' || owesAfterDone;
  const owed = step === 'deposit' ? depositDue : due;
  // Waiting on Fyll Pay only once the link was actually sent (or the balance asked for).
  const sent = payLink.openInvoice ? (linkStage === 'deposit_paid' ? balanceAsked(payLink.openInvoice) : wasSent(payLink.openInvoice)) : false;
  const waitingOnLink = moneyStep && sent && (linkStage === 'waiting' || linkStage === 'deposit_paid');
  const main = moneyStep && linkStage === 'check'
    ? { label: `Check ${first}'s receipt`, run: () => { onClose(); router.push(`/invoice/check?id=${encodeURIComponent(payLink.openInvoice?.id ?? '')}` as never); }, kind: 'primary' as const }
    // Collecting goes through Fyll Pay: the send page has WhatsApp, email and a QR code to scan.
    : moneyStep ? { label: sent ? `Collect ${formatMoney(owed)}, send again or show QR` : `Collect ${formatMoney(owed)}`, run: askToPay, kind: 'primary' as const }
      : step === 'check_in' ? { label: 'Check in', run: () => setStatus('in_progress'), kind: 'primary' as const }
        : step === 'finish' ? { label: 'Mark as done', run: () => setStatus('done'), kind: 'primary' as const } : null;
  const footer = main || change.isError || payLink.create.isError ? (
    <>
      <ErrorLine text={change.isError ? errorText(change.error) : invoiceActions.problem} />
      {waitingOnLink ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center' }}>
          <StatusDot tone="awaiting" label={`Waiting for ${first} to pay ${formatMoney(owed)} on Fyll Pay`} palette={palette} fontSize={13} />
        </View>
      ) : null}
      {main ? <ServicesButton label={main.label} kind={main.kind} onPress={main.run} busy={busy || payLink.create.isPending} /> : null}
      {moneyStep && linkStage !== 'check' ? (
        <View style={{ alignItems: 'center' }}>
          <TextButton label={`${first} paid another way? Record cash or card`} onPress={() => setRecording(true)} disabled={busy} />
        </View>
      ) : null}
      <ErrorLine text={payLink.create.error instanceof Error ? payLink.create.error.message : ''} />
    </>
  ) : undefined;

  const METHOD: Record<BookingPaymentMethod, { label: string; Icon: LucideIcon }> = {
    Cash: { label: 'Cash', Icon: Banknote }, Transfer: { label: 'Bank transfer', Icon: Landmark }, Card: { label: 'Card or POS', Icon: CreditCard },
  };

  // ---- The ⋮ menu: everything that is not the next step ----
  type Item = { key: string; label: string; run: () => void; danger?: boolean };
  const items: Item[] = [
    ...(booking.status === 'booked' ? [{ key: 'edit', label: 'Change booking', run: () => { setMenu(false); onEdit(); } }] : []),
    ...(booking.status === 'booked' && booking.customerPhone ? [{ key: 'details', label: 'Send details on WhatsApp', run: sendDetails }] : []),
    ...(step === 'deposit' ? [{ key: 'nodeposit', label: 'Check in without a deposit', run: () => setStatus('in_progress') }] : []),
    ...(step === 'collect' && !owesAfterDone ? [{ key: 'later', label: 'Finish, they will pay later', run: () => setStatus('done') }] : []),
    ...(booking.status === 'in_progress' ? [{ key: 'undo', label: 'Undo check in', run: () => setStatus('booked') }] : []),
    ...(booking.status === 'done' ? [{ key: 'reopen', label: 'Reopen this booking', run: () => setStatus('in_progress') }] : []),
    ...(closed ? [{ key: 'restore', label: 'Book it again', run: () => setStatus('booked') }] : []),
    ...(booking.status === 'booked' ? [
      { key: 'no_show', label: confirming === 'no_show' ? `Yes, ${first} did not come` : 'Did not come', danger: true, run: () => (confirming === 'no_show' ? setStatus('no_show') : setConfirming('no_show')) },
      { key: 'cancelled', label: confirming === 'cancelled' ? 'Yes, cancel this booking' : 'Cancel booking', danger: true, run: () => (confirming === 'cancelled' ? setStatus('cancelled') : setConfirming('cancelled')) },
    ] : []),
  ];
  const menuButton = items.length ? (
    <Pressable accessibilityRole="button" accessibilityLabel="More actions" onPress={() => { setConfirming(null); setMenu((open) => !open); }} hitSlop={6} style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: menu ? palette.outline : palette.softFill }}>
      <MoreVertical size={17} color={palette.text} strokeWidth={2.2} />
    </Pressable>
  ) : null;

  // ---- Activity: newest first ----
  const TONE: Record<Tone, string> = { good: palette.limeOnSurface, warn: palette.tones.awaiting.dot, bad: palette.danger, neutral: palette.faint };
  const activity = [
    ...(booking.activity ?? []).map((entry) => ({ id: entry.id, text: entry.text, at: entry.at, tone: (entry.tone ?? 'neutral') as Tone })),
    ...(booking.payments ?? []).map((payment) => ({ id: payment.id, text: `${payment.kind === 'deposit' ? 'Deposit' : 'Payment'} of ${formatMoney(payment.amount)}, ${payment.method.toLowerCase()}${payment.by ? `, ${payment.by}` : ''}`, at: payment.at, tone: 'good' as Tone })),
    ...(payLink.invoice?.activity ?? []).filter((entry) => !/confirmed$/.test(entry.text)).map((entry) => ({ id: `inv-${entry.id}`, text: `${payLink.invoice?.quoteNumber}: ${entry.text}`, at: entry.at, tone: (entry.tone ?? 'neutral') as Tone })),
    { id: 'made', text: `Booked${booking.createdBy ? ` by ${booking.createdBy}` : ''}`, at: booking.createdAt, tone: 'neutral' as Tone },
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

  const row = (name: string, value: string) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 16 }}>
      <Text style={{ color: palette.muted, fontSize: 14 }}>{name}</Text>
      <Text style={{ color: palette.text, fontSize: 14, fontVariant: ['tabular-nums'] }}>{value}</Text>
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <SheetBody title={booking.serviceName} sub={`${day}, ${formatTimeRange(booking)}${booking.staffName ? ` · ${booking.staffName}` : ''}`} onClose={onClose} actions={menuButton} footer={footer}>
        <View style={{ gap: 12 }}>
          <StatusDot tone={label.tone} label={label.label} palette={palette} fontSize={14} />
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
        </View>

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
            <Text style={{ color: palette.muted, fontSize: 13 }}>{booking.customerPhone || 'Saved details'}</Text>
          </View>
          <ChevronRight size={18} color={palette.faint} />
        </Pressable>

        <View style={{ gap: 10, padding: 16, borderRadius: 20, borderWidth: 1, borderColor: palette.border }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
            <View style={{ gap: 2 }}>
              <Text style={{ color: palette.muted, fontSize: 13 }}>{closed ? 'Paid' : 'Left to pay'}</Text>
              <MoneyText style={{ color: palette.text, fontSize: 28 }}>{formatMoney(closed ? paid : due)}</MoneyText>
            </View>
          </View>
          {row('Price', formatMoney(booking.price))}
          {booking.depositAmount > 0 ? row('Deposit', `${formatMoney(Math.min(booking.depositAmount, booking.price))}${depositDue > 0 ? ' to pay' : ', paid'}`) : null}
          {payLink.invoice ? (
            <Pressable accessibilityRole="link" onPress={() => { onClose(); router.push(`/invoice/${encodeURIComponent(payLink.invoice?.id ?? '')}` as never); }} hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={{ color: palette.muted, fontSize: 13 }}>Invoice {payLink.invoice.quoteNumber} · {invoiceChip(payLink.invoice).label}</Text>
              <ChevronRight size={14} color={palette.faint} />
            </Pressable>
          ) : null}
          {payLink.invoice && invoicePaymentList(payLink.invoice).length ? (
            <TextButton label="Send receipt" onPress={() => { onClose(); router.push(`/invoice/${encodeURIComponent(payLink.invoice?.id ?? '')}` as never); }} />
          ) : null}
          {closed && paid > 0 ? <Text style={{ color: palette.muted, fontSize: 13, lineHeight: 18 }}>If you agreed a refund, send it from your bank. Fyll does not move the money.</Text> : null}
        </View>

        {booking.note ? <Group title="Note"><Text style={{ color: palette.textSoft, fontSize: 14, lineHeight: 21 }}>{booking.note}</Text></Group> : null}

        <View style={{ gap: 10 }}>
          <Text style={{ color: palette.text, fontSize: 17, fontWeight: '600' }}>Activity</Text>
          <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, overflow: 'hidden' }}>
            {activity.map((entry, index) => {
              // Payments saved on the invoice are changed there, not here.
              const payment = (booking.payments ?? []).find((item) => item.id === entry.id && !item.id.startsWith('ip-') && item.by !== 'Fyll Pay');
              return (
                <View key={entry.id} style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: index ? 1 : 0, borderTopColor: palette.hairline }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: TONE[entry.tone] }} />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={{ color: palette.text, fontSize: 14 }}>{entry.text}</Text>
                    <Text style={{ color: palette.faint, fontSize: 12 }}>{formatQuoteTime(entry.at)}</Text>
                  </View>
                  {payment ? (
                    <TextButton
                      label={confirming === payment.id ? 'Yes, remove' : 'Remove'}
                      danger={confirming === payment.id}
                      disabled={busy}
                      onPress={() => (confirming === payment.id ? apply((current) => note({ ...current, payments: current.payments.filter((item) => item.id !== payment.id) }, `Removed a payment of ${formatMoney(payment.amount)}`, 'warn')) : setConfirming(payment.id))}
                    />
                  ) : null}
                </View>
              );
            })}
          </View>
        </View>
      </SheetBody>

      {recording ? (
        <View style={{ position: 'absolute', top: -40, left: -40, right: -40, bottom: -40, alignItems: 'center', justifyContent: 'center', padding: 40, backgroundColor: 'rgba(0,0,0,0.45)' }}>
          <Pressable accessibilityLabel="Close" onPress={() => setRecording(false)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
          <View style={{ width: '100%', maxWidth: 400, borderRadius: 26, padding: 20, gap: 16, backgroundColor: palette.card, borderWidth: 1, borderColor: palette.border }}>
            <View style={{ gap: 4 }}>
              <Text style={{ color: palette.muted, fontSize: 14 }}>{step === 'deposit' ? 'Deposit' : 'Payment'} from {first}</Text>
              <MoneyText style={{ color: palette.text, fontSize: 30 }}>{formatMoney(owed)}</MoneyText>
            </View>
            <Text style={{ color: palette.text, fontSize: 16, fontWeight: '600' }}>How did they pay?</Text>
            <View style={{ gap: 8 }}>
              {BOOKING_PAYMENT_METHODS.map((item) => {
                const { label: name, Icon } = METHOD[item];
                const selected = method === item;
                return (
                  <Pressable
                    key={item}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    onPress={() => setMethod(item)}
                    style={(state) => ({ minHeight: 54, paddingHorizontal: 14, borderRadius: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: selected ? 2 : 1, borderColor: selected ? palette.limeOnSurface : palette.border, backgroundColor: isHovered(state) || state.pressed ? palette.softFill : 'transparent' })}
                  >
                    <Icon size={19} color={palette.text} strokeWidth={2} />
                    <Text style={{ flex: 1, color: palette.text, fontSize: 15, fontWeight: '500' }}>{name}</Text>
                    {selected ? <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.limeOnSurface }}><Check size={14} color="#0B0B0B" strokeWidth={3} /></View> : null}
                  </Pressable>
                );
              })}
            </View>
            <Text style={{ color: palette.muted, fontSize: 13, lineHeight: 19 }}>
              {payLink.openInvoice
                ? `Saved on invoice ${payLink.openInvoice.quoteNumber} too, so it shows in Invoices. Paid on the Fyll Pay link? No need for this: confirm their receipt instead.`
                : 'Paid on a Fyll Pay link? No need for this. It is added here by itself once you confirm the receipt.'}
            </Text>
            <ServicesButton label={`Record ${formatMoney(owed)}, ${METHOD[method].label.toLowerCase()}`} onPress={step === 'deposit' ? takeDeposit : collect} busy={busy} />
            <TextButton label="Not now" onPress={() => setRecording(false)} />
          </View>
        </View>
      ) : null}

      {menu ? (
        <>
          <Pressable accessibilityLabel="Close menu" onPress={() => { setMenu(false); setConfirming(null); }} style={{ position: 'absolute', top: 0, left: -40, right: -40, bottom: -40 }} />
          <View style={{ position: 'absolute', top: 50, right: 0, width: 250, borderRadius: 18, paddingVertical: 6, backgroundColor: palette.card, borderWidth: 1, borderColor: palette.border, shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 10 }}>
            {items.map((item, index) => (
              <Pressable
                key={item.key}
                accessibilityRole="button"
                disabled={busy}
                onPress={item.run}
                style={(state) => ({ minHeight: 48, paddingHorizontal: 16, justifyContent: 'center', borderTopWidth: item.danger && !items[index - 1]?.danger ? 1 : 0, borderTopColor: palette.hairline, backgroundColor: state.pressed || isHovered(state) ? palette.softFill : 'transparent' })}
              >
                <Text style={{ color: item.danger ? palette.danger : palette.text, fontSize: 15, fontWeight: confirming === item.key ? '700' : '500' }}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}
