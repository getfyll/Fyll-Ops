import React from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { usePaymentsPalette } from '@/components/payments/payments-ui';
import { InvoiceRow } from '@/components/services/invoices-ui';
import { ServicesButton } from '@/components/services/services-ui';
import { useInvoices } from '@/lib/invoices-api';
import { useServicesSetup } from '@/lib/services-setup';

// A customer's invoices on their page, and a quick way to send them a new one. Hidden while bookings are on.
export function CustomerInvoicesCard({ customerId }: { customerId: string }) {
  const palette = usePaymentsPalette();
  const router = useRouter();
  const { setup } = useServicesSetup();
  const { invoices } = useInvoices();
  if (setup.bookings) return null;
  const theirs = invoices.filter((invoice) => invoice.customerId === customerId).slice(0, 5);
  return (
    <View style={{ backgroundColor: palette.card, borderRadius: 18, padding: 18, borderWidth: 1, borderColor: palette.border, gap: 12 }}>
      <Text style={{ color: palette.text, fontSize: 16, fontWeight: '600' }}>Invoices</Text>
      {theirs.map((invoice) => <InvoiceRow key={invoice.id} invoice={invoice} onPress={() => router.push(`/invoice/${encodeURIComponent(invoice.id)}` as never)} />)}
      <ServicesButton kind={theirs.length ? 'plain' : 'primary'} label="Send an invoice" Icon={Plus} onPress={() => router.push(`/invoice/new?customerId=${encodeURIComponent(customerId)}` as never)} />
    </View>
  );
}
