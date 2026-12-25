import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Mail } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { usePaymentsPalette } from '@/components/payments/payments-ui';
import { ErrorLine, Field, ServicesButton } from '@/components/services/services-ui';
import { useEmailInvoice } from '@/lib/invoices-api';
import type { Quote } from '@/lib/quotes';

/** "Send by email": the customer's address (filled in when the invoice has one) and a button that sends the invoice. */
export function EmailInvoice({ invoice, kind = 'plain' }: { invoice: Quote; kind?: 'primary' | 'plain' }) {
  const palette = usePaymentsPalette();
  const send = useEmailInvoice();
  const [email, setEmail] = useState<string>(invoice.customerEmail ?? '');
  const [sentTo, setSentTo] = useState<string>('');
  const first = invoice.customerName.trim().split(/\s+/)[0] ?? '';
  return (
    <View style={{ gap: 10 }}>
      <Field
        label={`${first ? `${first}'s` : 'Their'} email`}
        value={email}
        onChangeText={(text) => { setEmail(text); setSentTo(''); send.reset(); }}
        placeholder="name@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
      />
      <ServicesButton
        kind={kind}
        label={send.isPending ? 'Sending…' : sentTo && sentTo === email.trim().toLowerCase() ? 'Sent. Send again' : 'Send by email'}
        Icon={Mail}
        busy={send.isPending}
        disabled={!email.trim() || send.isPending}
        onPress={() => send.mutate({ id: invoice.id, toEmail: email }, {
          onSuccess: (to) => { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setSentTo(to); },
        })}
      />
      {sentTo && !send.isPending ? <Text style={{ color: palette.limeOnSurface, fontSize: 14, fontWeight: '600' }}>{`Emailed to ${sentTo}. It has a Pay button that opens the invoice.`}</Text> : null}
      <ErrorLine text={send.error instanceof Error ? send.error.message : ''} />
    </View>
  );
}
