import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowRow, BackCircle, DocRow, ListPanel, Muted, SectionTitle, SimpleInput, SimpleScreen } from '@/components/services/simple-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { invoiceStage } from '@/lib/invoices';
import { useInvoices } from '@/lib/invoices-api';
import useFyllStore from '@/lib/state/fyll-store';

// Search customers and invoices by name, phone, number or item.
export default function ServicesSearchScreen() {
  const router = useRouter();
  const { formatMoney } = useBusinessCurrency();
  const customers = useFyllStore((s) => s.customers);
  const query = useInvoices();
  const [q, setQ] = useState<string>('');
  const term = q.trim().toLowerCase();
  const digits = term.replace(/\D/g, '');
  const people = useMemo(() => customers.filter((item) => item.fullName.toLowerCase().includes(term) || (digits.length > 2 && item.phone.replace(/\D/g, '').includes(digits))).slice(0, 8), [customers, term, digits]);
  const docs = useMemo(() => query.invoices.filter((invoice) => [invoice.customerName, invoice.quoteNumber, ...invoice.items.map((item) => item.name)].join(' ').toLowerCase().includes(term)).slice(0, 12), [query.invoices, term]);

  return (
    <SimpleScreen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <BackCircle />
        <SimpleInput autoFocus style={{ flex: 1, minWidth: 0, borderRadius: 999, paddingHorizontal: 18 }} accessibilityLabel="Search customers and invoices" placeholder="Name, number or item" value={q} onChangeText={setQ} returnKeyType="search" />
      </View>
      {people.length ? (
        <>
          <SectionTitle>Customers</SectionTitle>
          <ListPanel>{people.map((item) => <ArrowRow key={item.id} title={item.fullName} sub={item.phone} onPress={() => router.push(`/customer/${encodeURIComponent(item.id)}` as never)} />)}</ListPanel>
        </>
      ) : null}
      {docs.length ? (
        <>
          <SectionTitle>Invoices</SectionTitle>
          <ListPanel>{docs.map((invoice) => <DocRow key={invoice.id} invoice={invoice} formatMoney={formatMoney} onPress={() => router.push((invoiceStage(invoice) === 'check' ? `/invoice/check?id=${encodeURIComponent(invoice.id)}` : `/invoice/${encodeURIComponent(invoice.id)}`) as never)} />)}</ListPanel>
        </>
      ) : null}
      {!people.length && !docs.length ? <Muted style={{ fontSize: 17 }}>Nothing found. Try a name or phone number.</Muted> : null}
    </SimpleScreen>
  );
}
