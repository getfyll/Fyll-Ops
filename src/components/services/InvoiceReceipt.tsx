import React, { useState } from 'react';
import { View } from 'react-native';
import { SendReceiptCard } from '@/components/payments/SendReceiptCard';
import { Chip } from '@/components/services/services-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { invoicePaymentList, invoiceReceiptMessage, invoiceReceiptSpec } from '@/lib/invoice-receipt';
import type { Quote } from '@/lib/quotes';

// Send the customer a receipt for a payment on this invoice. The newest payment is picked; with a deposit and a
// balance, chips switch between their receipts.
export function InvoiceReceipt({ invoice, paymentId }: { invoice: Quote; paymentId?: string }) {
  const { formatMoney } = useBusinessCurrency();
  const { businessName, businessSlug, businessLogo } = useBusinessSettings();
  const payments = invoicePaymentList(invoice);
  const [picked, setPicked] = useState<string | null>(paymentId ?? null);
  if (!payments.length) return null;
  const payment = payments.find((item) => item.id === picked) ?? payments[payments.length - 1];
  const name = (kind: string) => (kind === 'deposit' ? 'Deposit' : kind === 'balance' ? 'Balance' : 'Payment');

  return (
    <View style={{ gap: 10 }}>
      {payments.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {payments.map((item) => <Chip key={item.id} label={`${name(item.kind)} receipt, ${formatMoney(item.amount)}`} selected={item.id === payment.id} onPress={() => setPicked(item.id)} />)}
        </View>
      ) : null}
      <SendReceiptCard
        key={payment.id}
        spec={invoiceReceiptSpec(invoice, payment, { businessName, businessSlug, logoUrl: businessLogo }, formatMoney)}
        message={invoiceReceiptMessage(invoice, payment, businessName, formatMoney)}
        phone={invoice.customerPhone}
        formatMoney={formatMoney}
      />
    </View>
  );
}
