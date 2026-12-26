import React from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronRight } from 'lucide-react-native';
import { InitialsAvatar, isHovered } from '@/components/payments/payments-ui';
import { useLiteTableText } from '@/components/lite/LiteRowList';
import { ListPanel, SectionTitle, firstNameOf, useSimpleColors, wasSent } from '@/components/services/simple-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { useInvoiceActions } from '@/lib/invoice-actions';
import { balanceAsked, invoiceStage } from '@/lib/invoices';
import { buildQuoteUrl, buildWhatsAppUrl, type Quote } from '@/lib/quotes';
import { useServicesSetup } from '@/lib/services-setup';
import useAuthStore from '@/lib/state/auth-store';
import useFyllStore, { type BankAccount } from '@/lib/state/fyll-store';
import { supabaseSettings } from '@/lib/supabase/settings';

const itemOf = (invoice: Quote) => (invoice.items[0]?.name ?? 'your order').toLowerCase();

/** What a customer still owes: the balance after a deposit, or the whole first payment once the invoice was sent. */
const owedOf = (invoice: Quote) => (invoiceStage(invoice) === 'deposit_paid' ? invoice.balance : invoice.depositAmount);

export const owingInvoices = (invoices: Quote[]) => invoices
  .filter((invoice) => {
    const stage = invoiceStage(invoice);
    return stage === 'deposit_paid' || (stage === 'waiting' && wasSent(invoice));
  })
  .sort((a, b) => owedOf(b) - owedOf(a));

function OwedRow({ invoice }: { invoice: Quote }) {
  const c = useSimpleColors();
  const router = useRouter();
  const strong = useLiteTableText();
  const { formatMoney } = useBusinessCurrency();
  const { businessName, businessSlug } = useBusinessSettings();
  const actions = useInvoiceActions(invoice);
  const balance = invoiceStage(invoice) === 'deposit_paid';
  const name = firstNameOf(invoice.customerName);
  const owed = owedOf(invoice);
  const what = balance ? 'Balance' : invoice.depositAmount < invoice.total ? 'Deposit' : 'Payment';

  const remind = () => {
    const link = buildQuoteUrl(invoice.id, { businessName, businessSlug });
    const message = balance
      ? `Hi ${name}, a quick reminder that ${formatMoney(owed)} is left to pay on your ${itemOf(invoice)}. You can pay it here: ${link}`
      : `Hi ${name}, a quick reminder about the ${formatMoney(owed)} ${what.toLowerCase()} for your ${itemOf(invoice)}. You can pay here: ${link}`;
    void Linking.openURL(buildWhatsAppUrl(invoice.customerPhone, message));
    actions.noteSent(balance ? (balanceAsked(invoice) ? 'Balance reminder sent on WhatsApp' : 'Balance request sent on WhatsApp') : 'Reminder sent on WhatsApp');
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${invoice.customerName} owes ${formatMoney(owed)}`}
      onPress={() => router.push(`/invoice/${encodeURIComponent(invoice.id)}` as never)}
      style={(state) => ({ minHeight: 66, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: state.pressed || isHovered(state) ? c.soft : 'transparent' })}
    >
      <InitialsAvatar name={invoice.customerName} palette={c.palette} />
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Text style={[strong, { color: c.text }]} numberOfLines={1}>{invoice.customerName}</Text>
        <Text style={{ color: c.muted, fontSize: strong.fontSize }} numberOfLines={1}>{what} for {itemOf(invoice)}</Text>
      </View>
      <Text style={[strong, { color: c.text, fontVariant: ['tabular-nums'] }]} numberOfLines={1}>{formatMoney(owed)}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Remind ${name} on WhatsApp`}
        hitSlop={6}
        onPress={(event) => { event.stopPropagation?.(); remind(); }}
        style={(state) => ({ height: 32, paddingHorizontal: 13, borderRadius: 999, justifyContent: 'center', backgroundColor: state.pressed || isHovered(state) ? c.softPress : c.soft })}
      >
        <Text style={{ color: c.text, fontSize: 12, fontWeight: '600' }}>Remind</Text>
      </Pressable>
    </Pressable>
  );
}

/** Customers who still owe money, biggest first, each with a one-tap WhatsApp reminder. */
export function StillOwed({ invoices }: { invoices: Quote[] }) {
  const c = useSimpleColors();
  const router = useRouter();
  const { formatMoney } = useBusinessCurrency();
  const owing = owingInvoices(invoices);
  if (!owing.length) return null;
  const total = owing.reduce((sum, invoice) => sum + owedOf(invoice), 0);
  return (
    <View style={{ gap: 10 }}>
      <SectionTitle action={owing.length > 4 ? (
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push('/(tabs)/invoices' as never)}>
          <Text style={{ color: c.lime, fontSize: 14, fontWeight: '600' }}>See all {owing.length}</Text>
        </Pressable>
      ) : undefined}>
        Still owed · {formatMoney(total)}
      </SectionTitle>
      <ListPanel>{owing.slice(0, 4).map((invoice) => <OwedRow key={invoice.id} invoice={invoice} />)}</ListPanel>
    </View>
  );
}

/** Getting started: shown until every step is done, then it goes away. */
export function SetupSteps({ invoices }: { invoices: Quote[] }) {
  const c = useSimpleColors();
  const router = useRouter();
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const customerCount = useFyllStore((s) => s.customers.length);
  const { setup, isReady } = useServicesSetup();
  const accounts = useQuery({
    queryKey: ['invoice-bank-accounts', businessId],
    enabled: Boolean(businessId),
    queryFn: async () => (await supabaseSettings.fetchSettings<BankAccount>('payment_accounts', businessId!)).map((row) => row.data),
  });
  if (!isReady || accounts.isLoading) return null;

  const steps = [
    { key: 'type', title: 'Pick your kind of business', sub: 'So we know what to save about customers', done: Boolean(setup.type), go: '/services-setup?first=1' },
    { key: 'bank', title: 'Add the bank you get paid into', sub: 'Customers see it when they pay', done: (accounts.data?.length ?? 0) > 0, go: '/payment-accounts' },
    { key: 'customer', title: 'Add your first customer', sub: 'Name and phone is enough', done: customerCount > 0 || invoices.length > 0, go: '/(tabs)/customers?add=1' },
    { key: 'invoice', title: 'Send your first invoice', sub: 'They pay on a simple Fyll Pay page', done: invoices.some(wasSent), go: '/invoice/new' },
  ];
  const doneCount = steps.filter((step) => step.done).length;
  if (doneCount === steps.length) return null;
  const next = steps.find((step) => !step.done)?.key;

  return (
    <View style={{ borderRadius: 20, borderWidth: 1, borderColor: c.palette.border, backgroundColor: c.palette.card, overflow: 'hidden' }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>Get set up</Text>
          <Text style={{ color: c.muted, fontSize: 13 }}>{doneCount} of {steps.length} done</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          {steps.map((step) => <View key={step.key} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: step.done ? c.palette.tones.verified.dot : c.soft }} />)}
        </View>
      </View>
      {steps.map((step) => (
        <Pressable
          key={step.key}
          accessibilityRole="button"
          disabled={step.done}
          onPress={() => router.push(step.go as never)}
          style={(state) => ({ minHeight: 60, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: c.palette.hairline, backgroundColor: !step.done && (state.pressed || isHovered(state)) ? c.soft : 'transparent' })}
        >
          <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: step.done ? '#D5E057' : 'transparent', borderWidth: step.done ? 0 : 1.5, borderColor: step.key === next ? c.text : c.palette.border }}>
            {step.done ? <Check size={14} color="#1E1E1E" strokeWidth={3} /> : null}
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
            <Text style={{ color: step.done ? c.muted : c.text, fontSize: 14, fontWeight: '600', textDecorationLine: step.done ? 'line-through' : 'none' }} numberOfLines={1}>{step.title}</Text>
            {step.done ? null : <Text style={{ color: c.muted, fontSize: 12 }} numberOfLines={1}>{step.sub}</Text>}
          </View>
          {step.done ? null : <ChevronRight size={18} color={c.palette.faint} strokeWidth={2.2} />}
        </Pressable>
      ))}
    </View>
  );
}
