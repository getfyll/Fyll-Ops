import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { isHovered } from '@/components/payments/payments-ui';
import { MoneyCard } from '@/components/services/SimpleInvoiceHome';
import { ListPanel, Muted, ProgressBar, SectionTitle, SimpleScreen, TopBar, useSimpleColors } from '@/components/services/simple-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { invoiceCollected, invoiceStage } from '@/lib/invoices';
import { useInvoices } from '@/lib/invoices-api';
import type { Quote } from '@/lib/quotes';

// Money: the totals, who still owes her (most first), and who has paid.
export default function MoneyScreen() {
  const c = useSimpleColors();
  const router = useRouter();
  const { formatMoney } = useBusinessCurrency();
  const query = useInvoices();
  const open = query.invoices.filter((invoice) => invoiceStage(invoice) !== 'closed');
  const owing = open.filter((invoice) => invoice.total > invoiceCollected(invoice)).sort((a, b) => (b.total - invoiceCollected(b)) - (a.total - invoiceCollected(a)));
  const paidIn = open.filter((invoice) => invoiceCollected(invoice) > 0);
  const what = (invoice: Quote) => invoice.items.map((item) => item.name).join(', ');
  const go = (invoice: Quote) => router.push((invoiceStage(invoice) === 'check' ? `/invoice/check?id=${encodeURIComponent(invoice.id)}` : `/invoice/${encodeURIComponent(invoice.id)}`) as never);
  const rowStyle = (state: Parameters<typeof isHovered>[0]) => ({ paddingHorizontal: 16, paddingVertical: 14, gap: 9, backgroundColor: state.pressed || isHovered(state) ? c.soft : 'transparent' });

  return (
    <SimpleScreen>
      <TopBar title="Money" />
      <MoneyCard invoices={query.invoices} />

      <SectionTitle>Still to pay you</SectionTitle>
      {owing.length ? (
        <ListPanel>
          {owing.map((invoice) => {
            const paid = invoiceCollected(invoice);
            return (
              <Pressable key={invoice.id} accessibilityRole="button" onPress={() => go(invoice)} style={rowStyle}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                  <Text style={{ flex: 1, color: c.text, fontSize: 16, fontWeight: '600' }} numberOfLines={1}>{invoice.customerName}</Text>
                  <Text style={{ color: c.text, fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{formatMoney(invoice.total - paid)} left</Text>
                </View>
                <ProgressBar height={6} percent={invoice.total ? (paid / invoice.total) * 100 : 0} />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                  <Text style={{ flex: 1, color: c.muted, fontSize: 13 }} numberOfLines={1}>{what(invoice)}</Text>
                  <Text style={{ color: c.muted, fontSize: 13, fontVariant: ['tabular-nums'] }}>{formatMoney(paid)} of {formatMoney(invoice.total)} paid</Text>
                </View>
              </Pressable>
            );
          })}
        </ListPanel>
      ) : <Muted>Everyone has paid you.</Muted>}

      <SectionTitle>Paid to you</SectionTitle>
      {paidIn.length ? (
        <ListPanel>
          {paidIn.map((invoice) => {
            const paid = invoiceCollected(invoice);
            return (
              <Pressable key={invoice.id} accessibilityRole="button" onPress={() => go(invoice)} style={(state) => ({ ...rowStyle(state), minHeight: 64, gap: 10, flexDirection: 'row', alignItems: 'center' })}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }} numberOfLines={1}>{invoice.customerName}</Text>
                  <Text style={{ color: c.muted, fontSize: 13 }}>{paid >= invoice.total ? 'Paid in full' : `Deposit, ${formatMoney(invoice.total - paid)} left`}</Text>
                </View>
                <Text style={{ color: c.lime, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{formatMoney(paid)}</Text>
              </Pressable>
            );
          })}
        </ListPanel>
      ) : <Muted>Nothing paid yet.</Muted>}
    </SimpleScreen>
  );
}
