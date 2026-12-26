import React, { useState } from 'react';
import { ActivityIndicator, Image, Linking, Modal, Pressable, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { X } from 'lucide-react-native';
import { BigButton, KeyValue, Muted, Panel, SimpleScreen, TopBar, firstNameOf, useSimpleColors } from '@/components/services/simple-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { useInvoiceActions } from '@/lib/invoice-actions';
import { amountDue, invoiceStage, isBalancePayment } from '@/lib/invoices';
import { useInvoices } from '@/lib/invoices-api';
import { buildQuoteUrl, buildWhatsAppUrl, formatQuoteTime } from '@/lib/quotes';

// "Did the money arrive?": what to look for in her bank app, the receipt they sent, then confirm.
export default function CheckPaymentScreen() {
  const c = useSimpleColors();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { formatMoney } = useBusinessCurrency();
  const { businessName, businessSlug } = useBusinessSettings();
  const query = useInvoices();
  const invoice = query.invoices.find((item) => item.id === id);
  const actions = useInvoiceActions(invoice);
  const [big, setBig] = useState<boolean>(false);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as never));

  if (!invoice || invoiceStage(invoice) !== 'check') {
    return (
      <SimpleScreen>
        <TopBar title="Check the payment" onBack={back} />
        {query.isLoading ? <ActivityIndicator color={c.text} /> : <Muted>{invoice ? 'There is no receipt to check on this invoice now.' : 'This invoice could not be found.'}</Muted>}
        {invoice ? <BigButton kind="soft" label="Open the invoice" onPress={() => router.replace(`/invoice/${encodeURIComponent(invoice.id)}` as never)} /> : null}
      </SimpleScreen>
    );
  }

  const first = firstNameOf(invoice.customerName);
  const due = amountDue(invoice);
  const amount = formatMoney(due);
  const bank = invoice.bankAccount;
  const into = [bank?.bankName, bank?.accountNumber ? bank.accountNumber.slice(-4) : ''].filter(Boolean).join(', ');
  const link = buildQuoteUrl(invoice.id, { businessName, businessSlug });

  const confirm = () => actions.confirmDeposit(() => router.replace(`/invoice/paid?id=${encodeURIComponent(invoice.id)}&got=${due}` as never));
  const notFound = () => actions.rejectReceipt(() => {
    void Linking.openURL(buildWhatsAppUrl(invoice.customerPhone, `Hi ${first}, I could not find your payment for invoice ${invoice.quoteNumber} yet. Please check the transfer and send the receipt again here: ${link}`));
    router.replace(`/invoice/${encodeURIComponent(invoice.id)}` as never);
  });

  return (
    <SimpleScreen>
      <TopBar title={`Did ${amount} arrive?`} onBack={back} />
      <Muted>Open your bank app and look for it before you confirm. A receipt alone is not proof.</Muted>

      <Panel>
        <KeyValue label="From" value={invoice.customerName} />
        <KeyValue label="Look for" value={invoice.quoteNumber} />
        <KeyValue label="For" value={`${isBalancePayment(invoice) ? 'Balance on ' : ''}${invoice.items.map((item) => item.name).join(', ')}`} />
        {into ? <KeyValue label="Into" value={into} /> : null}
      </Panel>

      {invoice.proofImageUrl ? (
        <Pressable accessibilityRole="button" accessibilityLabel="See the receipt big" onPress={() => setBig(true)} style={(state) => ({ borderRadius: 22, overflow: 'hidden', backgroundColor: c.card, borderWidth: 1, borderColor: c.line, opacity: state.pressed ? 0.9 : 1 })}>
          <Image source={{ uri: invoice.proofImageUrl }} resizeMode="cover" style={{ width: '100%', height: 260 }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingHorizontal: 16, paddingVertical: 12 }}>
            <Text style={{ color: c.text, fontSize: 15, fontWeight: '600' }}>{first}’s receipt</Text>
            <Muted style={{ fontSize: 13 }}>{formatQuoteTime(invoice.submittedAt)} · tap to see it big</Muted>
          </View>
        </Pressable>
      ) : (
        <View style={{ borderRadius: 22, backgroundColor: '#F4F4EF', padding: 22, alignItems: 'center', gap: 6 }}>
          <Text style={{ color: '#55564E', fontSize: 15 }}>{first} says they paid</Text>
          <Text style={{ color: '#1E1E1E', fontSize: 34, fontWeight: '600', letterSpacing: -1, fontVariant: ['tabular-nums'] }}>{amount}</Text>
          <Text style={{ color: '#55564E', fontSize: 15 }}>{formatQuoteTime(invoice.submittedAt)}</Text>
        </View>
      )}

      {actions.problem ? <Text accessibilityRole="alert" style={{ color: c.warn, fontSize: 15, fontWeight: '600' }}>{actions.problem}</Text> : null}
      <BigButton label="Yes, the money is in" busy={actions.busy} onPress={confirm} />
      <BigButton kind="soft" label="Not yet" disabled={actions.busy} onPress={back} />
      <Pressable accessibilityRole="button" disabled={actions.busy} onPress={notFound} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: c.muted, fontSize: 14, textDecorationLine: 'underline' }}>I can’t find it. Ask {first} to send it again</Text>
      </Pressable>

      <Modal visible={big} transparent animationType="fade" onRequestClose={() => setBig(false)}>
        <Pressable accessibilityLabel="Close" onPress={() => setBig(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.88)', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          {invoice.proofImageUrl ? <Image source={{ uri: invoice.proofImageUrl }} style={{ width: '100%', height: '82%' }} resizeMode="contain" /> : null}
          <View style={{ position: 'absolute', top: 48, right: 20, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)' }}>
            <X size={20} color="#FFFFFF" strokeWidth={2.4} />
          </View>
        </Pressable>
      </Modal>
    </SimpleScreen>
  );
}
