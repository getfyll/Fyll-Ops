import React from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Check } from 'lucide-react-native';
import { FYLL_LIME, FYLL_LIME_INK } from '@/components/payments/payments-ui';
import { BigButton, KeyValue, Muted, Panel, SimpleScreen, Title, firstNameOf, useSimpleColors } from '@/components/services/simple-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { amountDue, invoiceCollected, invoiceStage } from '@/lib/invoices';
import { useInvoices } from '@/lib/invoices-api';
import { useServicesSetup } from '@/lib/services-setup';
import { InvoiceReceipt } from '@/components/services/InvoiceReceipt';
import useFyllStore from '@/lib/state/fyll-store';

const detailWord = (setup: { details: string[]; customKinds: { kind: string; name: string }[] }) => {
  const kind = setup.details[0] ?? '';
  if (kind === 'measurements') return 'measurements';
  if (kind === 'dietary') return 'food and diet';
  if (kind === 'hair') return 'hair details';
  if (kind === 'nails') return 'nail details';
  return setup.customKinds.find((item) => item.kind === kind)?.name.toLowerCase() ?? '';
};

// After she confirms a payment: how much came in, what is left, and the customer it saved.
export default function PaymentReceivedScreen() {
  const c = useSimpleColors();
  const router = useRouter();
  const { id, got } = useLocalSearchParams<{ id?: string; got?: string }>();
  const { formatMoney } = useBusinessCurrency();
  const { setup } = useServicesSetup();
  const customers = useFyllStore((s) => s.customers);
  const query = useInvoices();
  const invoice = query.invoices.find((item) => item.id === id);
  const nextToCheck = query.invoices.find((item) => item.id !== id && invoiceStage(item) === 'check');
  const goHome = () => router.replace('/(tabs)' as never);

  const amount = Number(got) || 0;
  const first = invoice ? firstNameOf(invoice.customerName) : '';
  const left = invoice ? invoice.total - invoiceCollected(invoice) : 0;
  const customer = invoice?.customerId ? customers.find((item) => item.id === invoice.customerId) : undefined;
  const word = setup.type ? detailWord(setup) : '';
  const notAdded = 'Not added';

  return (
    <SimpleScreen>
      <View style={{ paddingTop: 34, alignItems: 'center', gap: 14 }}>
        <View style={{ width: 108, height: 108, borderRadius: 54, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(213,224,87,0.16)' }}>
          <View style={{ width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: FYLL_LIME }}>
            <Check size={40} color={FYLL_LIME_INK} strokeWidth={2.8} />
          </View>
        </View>
        <Title style={{ marginTop: 10, textAlign: 'center' }}>{formatMoney(amount)} received</Title>
        <Muted style={{ textAlign: 'center' }}>{left > 0 ? `${formatMoney(left)} is left to collect.` : 'Nothing left to pay.'}</Muted>
      </View>

      {/* Straight after the money comes in: send them their receipt. */}
      {invoice ? <InvoiceReceipt invoice={invoice} /> : null}

      {invoice ? (
        <Panel>
          <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>Saved to your customers</Text>
          <KeyValue label="Name" value={invoice.customerName} />
          <KeyValue label="WhatsApp" value={customer?.phone || invoice.customerPhone || notAdded} />
          <KeyValue label="Email" value={customer?.email || invoice.customerEmail || notAdded} />
          <KeyValue label="Delivery" value={customer?.defaultAddress || notAdded} />
        </Panel>
      ) : null}

      {invoice?.customerId ? (
        <BigButton label={word ? `Add ${first}’s ${word}` : `Open ${first}’s page`} onPress={() => router.replace(`/customer/${encodeURIComponent(invoice.customerId!)}` as never)} />
      ) : null}
      {nextToCheck ? (
        <BigButton kind="soft" label={`Check next: ${firstNameOf(nextToCheck.customerName)}, ${formatMoney(amountDue(nextToCheck))}`} onPress={() => router.replace(`/invoice/check?id=${encodeURIComponent(nextToCheck.id)}` as never)} />
      ) : null}
      <BigButton kind="ghost" label="Done" onPress={goHome} />
    </SimpleScreen>
  );
}
