import React, { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { ChevronRight, FileText } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BigButton, BackCircle, Divider, KeyValue, ListPanel, Muted, Panel, SectionTitle, SimpleScreen, StatusChip, Title, TopBar, firstNameOf, invoiceChip, useSimpleColors, wasSent } from '@/components/services/simple-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { useInvoiceActions } from '@/lib/invoice-actions';
import { balanceAsked, invoiceCollected, invoiceStage } from '@/lib/invoices';
import { useInvoices } from '@/lib/invoices-api';
import { formatQuoteDate, formatQuoteTime } from '@/lib/quotes';
import useAuthStore from '@/lib/state/auth-store';
import useFyllStore from '@/lib/state/fyll-store';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { InvoiceReceipt } from '@/components/services/InvoiceReceipt';

const SENT_TEXT: Record<string, string> = { whatsapp: 'Sent on WhatsApp', email: 'Sent by email' };

// One invoice: who, what, what is paid and left, and the next thing to do.
export default function InvoiceScreen() {
  const c = useSimpleColors();
  const router = useRouter();
  const { id, sent } = useLocalSearchParams<{ id?: string; sent?: string }>();
  const { formatMoney } = useBusinessCurrency();
  const customers = useFyllStore((s) => s.customers);
  const query = useInvoices();
  const invoice = query.invoices.find((item) => item.id === id);
  const actions = useInvoiceActions(invoice);
  const [confirmCancel, setConfirmCancel] = useState<boolean>(false);
  const { isDesktop } = useBreakpoint();
  const [confirmVoid, setConfirmVoid] = useState<boolean>(false);
  const isAdmin = useAuthStore((s) => (s.currentUser?.role ?? 'staff') === 'admin');
  const back = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as never));

  if (!invoice) {
    return (
      <SimpleScreen>
        <TopBar title="Invoice" onBack={back} />
        {query.isLoading ? <ActivityIndicator color={c.text} /> : <Muted>This invoice could not be found.</Muted>}
      </SimpleScreen>
    );
  }

  const stage = invoiceStage(invoice);
  const chip = invoiceChip(invoice);
  const first = firstNameOf(invoice.customerName);
  const paid = invoiceCollected(invoice);
  const savedCustomer = invoice.customerId ? customers.find((item) => item.id === invoice.customerId) : undefined;
  const sentText = sent && SENT_TEXT[sent] ? `${SENT_TEXT[sent]}. We’ll tell you when ${first} pays.` : '';
  // Newest first, ending with when the invoice was made.
  const activity = [
    ...[...(invoice.activity ?? [])].sort((x, y) => new Date(y.at).getTime() - new Date(x.at).getTime()),
    { id: 'made', text: `Invoice ${invoice.quoteNumber} made${invoice.createdBy ? ` by ${invoice.createdBy}` : ''}`, tone: 'neutral' as const, at: invoice.createdAt },
  ];
  const TONE_DOT: Record<string, string> = { good: c.lime, warn: c.warn, bad: c.palette.danger, neutral: c.muted };
  const open = (path: string) => router.push(`${path}?id=${encodeURIComponent(invoice.id)}` as never);
  const toPaid = (got: number) => router.replace(`/invoice/paid?id=${encodeURIComponent(invoice.id)}&got=${got}` as never);

  const canCancel = stage === 'waiting' || stage === 'check';
  const voided = Boolean(invoice.voidedAt);
  // Money came in (a deposit or the lot): an admin can void it, for a test or a mistake.
  const canVoid = isAdmin && (voided || stage === 'deposit_paid' || stage === 'paid');

  const moneyPanel = (
    <>
      <Panel>
        {invoice.items.map((item) => (
          <View key={item.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 14 }}>
            <Text style={{ flex: 1, color: c.muted, fontSize: 15 }}>{item.quantity > 1 ? `${item.quantity} × ` : ''}{item.name}</Text>
            <Text style={{ color: c.text, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{formatMoney(item.unitPrice * item.quantity)}</Text>
          </View>
        ))}
        <Divider />
        <KeyValue label="Total" value={formatMoney(invoice.total)} />
        <KeyValue label="Paid" value={formatMoney(paid)} />
        <KeyValue strong label="Left to pay" value={formatMoney(stage === 'closed' ? 0 : invoice.total - paid)} />
      </Panel>

    </>
  );
  const pdfCard = (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Invoice PDF. Preview, share or save"
        onPress={() => open('/invoice/pdf')}
        style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 22, borderWidth: 1, borderColor: c.line, backgroundColor: state.pressed ? c.soft : c.card })}
      >
        <View style={{ width: 46, height: 58, borderRadius: 8, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E6E6E0', padding: 6, gap: 3 }}>
          <View style={{ width: 14, height: 4, borderRadius: 2, backgroundColor: '#D5E057' }} />
          <View style={{ width: '80%', height: 2, borderRadius: 1, backgroundColor: '#D8D8D2' }} />
          <View style={{ width: '60%', height: 2, borderRadius: 1, backgroundColor: '#D8D8D2' }} />
          <View style={{ marginTop: 4, width: '100%', height: 2, borderRadius: 1, backgroundColor: '#ECECE6' }} />
          <View style={{ width: '100%', height: 2, borderRadius: 1, backgroundColor: '#ECECE6' }} />
          <View style={{ alignSelf: 'flex-end', width: '45%', height: 3, borderRadius: 1, backgroundColor: '#9A9A92', marginTop: 3 }} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <FileText size={15} color={c.muted} strokeWidth={2} />
            <Text style={{ color: c.text, fontSize: 15, fontWeight: '600' }}>Invoice PDF</Text>
          </View>
          <Muted style={{ fontSize: 13, lineHeight: 18 }}>Preview, share on WhatsApp or save it</Muted>
        </View>
        <ChevronRight size={18} color={c.muted} strokeWidth={2} />
      </Pressable>
  );
  const buttons = (
    <>
      {sentText ? <Text accessibilityRole="alert" style={{ color: c.lime, fontSize: 15, fontWeight: '600' }}>{sentText}</Text> : null}

      {stage === 'check' ? <BigButton label="Check the receipt" onPress={() => open('/invoice/check')} /> : null}
      {stage === 'waiting' ? <BigButton label={wasSent(invoice) ? 'Send it again' : 'Send it'} onPress={() => open('/invoice/send')} /> : null}
      {stage === 'deposit_paid' ? (
        <>
          <BigButton label={balanceAsked(invoice) ? `Remind ${first} about the ${formatMoney(invoice.balance)} balance` : `Ask for the ${formatMoney(invoice.balance)} balance`} onPress={() => open('/invoice/send')} />
          {/* Fyll Pay first: marking it by hand is only for money that came another way. */}
          <Pressable accessibilityRole="button" disabled={actions.busy} onPress={() => actions.balanceReceived(() => toPaid(invoice.balance))} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: c.muted, fontSize: 14, textDecorationLine: 'underline' }}>{first} paid the balance another way. Mark {formatMoney(invoice.balance)} as paid</Text>
          </Pressable>
        </>
      ) : null}
      {invoice.bookingId ? <BigButton kind="soft" label="Open the booking" onPress={() => router.push(`/(tabs)/bookings?open=${encodeURIComponent(invoice.bookingId ?? '')}` as never)} /> : null}
      {savedCustomer ? <BigButton kind="soft" label="Open customer" onPress={() => router.push(`/customer/${encodeURIComponent(savedCustomer.id)}` as never)} /> : null}

      {canVoid && !voided && confirmVoid ? (
        <Panel>
          <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>Void this payment?</Text>
          <Muted>{`The ${formatMoney(paid)} stays on record as Voided but leaves your totals. Use it for test payments or mistakes. You can undo it.`}</Muted>
          <BigButton label="Yes, void it" busy={actions.busy} onPress={() => actions.setVoided(true, () => setConfirmVoid(false))} />
          <BigButton kind="ghost" label="Keep it" onPress={() => setConfirmVoid(false)} />
        </Panel>
      ) : null}
      {voided ? (
        <Panel>
          <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>Voided</Text>
          <Muted>This payment is kept on record but left out of your totals.</Muted>
          {isAdmin ? <BigButton kind="soft" label="Undo void" busy={actions.busy} onPress={() => actions.setVoided(false)} /> : null}
        </Panel>
      ) : null}

      {actions.problem ? <Text accessibilityRole="alert" style={{ color: c.warn, fontSize: 15, fontWeight: '600' }}>{actions.problem}</Text> : null}

      {stage === 'waiting' ? (
        <Pressable accessibilityRole="button" disabled={actions.busy} onPress={() => actions.confirmDeposit(() => toPaid(invoice.depositAmount))} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: c.muted, fontSize: 14, textDecorationLine: 'underline' }}>{first} paid another way. Mark {formatMoney(invoice.depositAmount)} as paid</Text>
        </Pressable>
      ) : null}
      {canVoid && !voided && !confirmVoid ? (
        <Pressable accessibilityRole="button" onPress={() => setConfirmVoid(true)} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: c.palette.danger, fontSize: 14, textDecorationLine: 'underline' }}>Void this payment</Text>
        </Pressable>
      ) : null}

    </>
  );
  const activityList = (
    <>
      <SectionTitle>Activity</SectionTitle>
      <ListPanel>
        {activity.map((item) => (
          <View key={item.id} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 13 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: TONE_DOT[item.tone] ?? c.muted }} />
            <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
              <Text style={{ color: c.text, fontSize: 14 }}>{item.text}</Text>
              <Text style={{ color: c.muted, fontSize: 12 }}>{formatQuoteTime(item.at)}</Text>
            </View>
          </View>
        ))}
      </ListPanel>
    </>
  );

  // On a computer: left-aligned like the other pages, the invoice on the left and what to do on the right.
  return (
    <SimpleScreen wide={isDesktop}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <BackCircle onPress={back} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {canCancel && !confirmCancel ? (
            <Pressable accessibilityRole="button" hitSlop={6} onPress={() => setConfirmCancel(true)} style={(state) => ({ height: 36, paddingHorizontal: 14, borderRadius: 999, justifyContent: 'center', backgroundColor: state.pressed ? c.palette.dangerBg : 'transparent', borderWidth: 1, borderColor: c.palette.dangerBorder })}>
              <Text style={{ color: c.palette.danger, fontSize: 13, fontWeight: '600' }}>Cancel invoice</Text>
            </Pressable>
          ) : null}
          <StatusChip big label={chip.label} tone={chip.tone} />
        </View>
      </View>
      {canCancel && confirmCancel ? (
        <Panel>
          <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>Cancel this invoice?</Text>
          <Muted>The link stops taking payments. You can make a new invoice any time.</Muted>
          <BigButton label="Yes, cancel it" busy={actions.busy} onPress={() => actions.cancel(() => setConfirmCancel(false))} />
          <BigButton kind="ghost" label="Keep it" onPress={() => setConfirmCancel(false)} />
        </Panel>
      ) : null}
      <View style={{ gap: 6 }}>
        <Title>{invoice.customerName}</Title>
        <Muted>{invoice.quoteNumber}, made {formatQuoteDate(invoice.createdAt)}</Muted>
      </View>
      {isDesktop ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 24 }}>
          <View style={{ flex: 1, minWidth: 0, gap: 18 }}>
            {moneyPanel}
            {activityList}
          </View>
          <View style={{ width: 380, gap: 14 }}>
            {pdfCard}
            {buttons}
            <InvoiceReceipt invoice={invoice} />
          </View>
        </View>
      ) : (
        <>
          {moneyPanel}
          {pdfCard}
          {buttons}
          <InvoiceReceipt invoice={invoice} />
          {activityList}
        </>
      )}
    </SimpleScreen>
  );
}
