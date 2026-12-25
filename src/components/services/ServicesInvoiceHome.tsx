import React, { useMemo } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ChevronRight, Plus, Sparkles } from 'lucide-react-native';
import { BusinessConsoleCard } from '@/components/home/BusinessConsoleCard';
import { StatStrip } from '@/components/services/simple-ui';
import { InvoiceTable } from '@/components/services/InvoicesScreen';
import { SkeletonBox } from '@/components/SkeletonLoader';
import { FYLL_LIME, MoneyText, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { InvoiceRow } from '@/components/services/invoices-ui';
import { ServicesButton, TextButton } from '@/components/services/services-ui';
import { SimpleInvoiceHome } from '@/components/services/SimpleInvoiceHome';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { invoiceMoney, invoiceStage } from '@/lib/invoices';
import { useInvoices } from '@/lib/invoices-api';
import { useServicesSetup } from '@/lib/services-setup';
import useAuthStore from '@/lib/state/auth-store';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useTabBarHeight } from '@/lib/useTabBarHeight';

const greeting = (hour: number) => (hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening');

/** Shown until the business says what it does, which picks what it saves about customers. */
export function ServicesSetupPrompt() {
  const palette = usePaymentsPalette();
  const router = useRouter();
  const { setup, isReady } = useServicesSetup();
  if (!isReady || setup.type) return null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push('/services-setup?first=1' as never)}
      style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, borderRadius: 22, borderWidth: 1.5, borderColor: FYLL_LIME, backgroundColor: isHovered(state) || state.pressed ? palette.cardHover : palette.nudgeBg })}
    >
      <Sparkles size={22} color={palette.limeOnSurface} strokeWidth={2.2} />
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={{ color: palette.text, fontSize: 16, fontWeight: '600' }}>What kind of business is this?</Text>
        <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>Pick one and we set up what you save about customers, like measurements.</Text>
      </View>
      <ChevronRight size={18} color={palette.faint} strokeWidth={2.2} />
    </Pressable>
  );
}

// Fyll Services' Home when bookings are off, laid out like Fyll Pay's: a plain title, three money tiles
// (paid, still to collect, and one dark tile for what is waiting on her), then the lists.
// One Home for phones and computers (SimpleInvoiceHome). The older computer Home below is kept, unused, until it is removed.
export function ServicesInvoiceHome() {
  return <SimpleInvoiceHome />;
}

export function DesktopInvoiceHome() {
  const palette = usePaymentsPalette();
  const router = useRouter();
  const { isMobile, isDesktop } = useBreakpoint();
  const tabBarHeight = useTabBarHeight();
  const { formatMoney } = useBusinessCurrency();
  const firstName = useAuthStore((s) => s.currentUser?.name?.trim().split(/\s+/)[0] ?? '');
  const query = useInvoices();
  const now = new Date();
  const money = useMemo(() => invoiceMoney(query.invoices), [query.invoices]);
  const toCheck = query.invoices.filter((invoice) => invoiceStage(invoice) === 'check');
  const owing = query.invoices.filter((invoice) => ['waiting', 'deposit_paid'].includes(invoiceStage(invoice)));
  const checkTotal = toCheck.reduce((sum, invoice) => sum + invoice.depositAmount, 0);
  const paidCount = query.invoices.filter((invoice) => {
    const month = (iso?: string) => Boolean(iso) && new Date(iso!).getMonth() === now.getMonth() && new Date(iso!).getFullYear() === now.getFullYear();
    return month(invoice.depositPaidAt) || month(invoice.paidAt);
  }).length;
  const owingPeople = new Set(owing.map((invoice) => invoice.customerId ?? invoice.customerName)).size;
  const open = (id: string) => router.push(`/invoice/${encodeURIComponent(id)}` as never);
  const newInvoice = () => router.push('/invoice/new' as never);
  const monthName = now.toLocaleDateString('en-GB', { month: 'long' });

  const tile = (input: { label: string; value: string; caption: string; dark?: boolean; good?: boolean; onPress?: () => void; wide?: boolean }) => {
    const content = (
      <>
        <Text style={{ color: input.dark ? 'rgba(255,255,255,0.72)' : palette.muted, fontSize: 13.5 }} numberOfLines={1}>{input.label}</Text>
        <MoneyText style={{ color: input.dark ? '#FFFFFF' : palette.text, fontSize: isMobile ? 26 : 32, lineHeight: isMobile ? 32 : 38, letterSpacing: -0.8, marginTop: 6 }} numberOfLines={1} adjustsFontSizeToFit>{input.value}</MoneyText>
        <Text style={{ color: input.dark ? (input.good ? FYLL_LIME : 'rgba(255,255,255,0.72)') : input.good ? palette.limeOnSurface : palette.muted, fontSize: 13.5, fontWeight: '600', marginTop: 8 }} numberOfLines={1}>{input.caption}</Text>
      </>
    );
    const style = { flexGrow: 1, flexBasis: input.wide ? '100%' as const : isMobile ? '44%' as const : 0, minWidth: 0, borderRadius: 22, padding: isMobile ? 16 : 22, backgroundColor: input.dark ? '#1E1E1E' : palette.card, borderWidth: 1, borderColor: input.dark ? '#1E1E1E' : palette.border };
    return input.onPress
      ? <Pressable key={input.label} accessibilityRole="button" onPress={input.onPress} style={(state) => ({ ...style, opacity: state.pressed ? 0.9 : 1 })}>{content}</Pressable>
      : <View key={input.label} style={style}>{content}</View>;
  };
  const section = (heading: string, action?: React.ReactNode) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <Text style={{ color: palette.text, fontSize: 18, fontWeight: '600', letterSpacing: -0.2 }}>{heading}</Text>
      {action}
    </View>
  );

  const paidTile = tile({ label: 'Paid to you', value: formatMoney(money.collected), caption: paidCount ? `${paidCount} ${paidCount === 1 ? 'payment' : 'payments'} in ${monthName}` : `Nothing yet in ${monthName}`, good: paidCount > 0 });
  const collectTile = tile({ label: 'Still to collect', value: formatMoney(money.toCome), caption: owingPeople ? `From ${owingPeople} ${owingPeople === 1 ? 'customer' : 'customers'}` : 'Nobody owes you' });
  const confirmTile = tile({
    label: 'Waiting for you to confirm',
    value: formatMoney(checkTotal),
    caption: toCheck.length ? `${toCheck.length} ${toCheck.length === 1 ? 'receipt' : 'receipts'} to check` : 'All caught up',
    good: !toCheck.length,
    dark: true,
    wide: isMobile,
    onPress: toCheck.length === 1 ? () => open(toCheck[0].id) : undefined,
  });

  const body = query.isLoading ? (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 12 }}>{[0, 1].map((key) => <View key={key} style={{ flex: 1 }}><SkeletonBox width="100%" height={118} /></View>)}</View>
      <SkeletonBox width="100%" height={72} />
    </View>
  ) : query.isError && !query.data ? (
    <View style={{ gap: 12, alignItems: 'flex-start' }}>
      <Text style={{ color: palette.text, fontSize: 15 }}>Could not load your invoices. Check your connection.</Text>
      <ServicesButton kind="plain" label="Try again" onPress={() => { void query.refetch(); }} />
    </View>
  ) : (
    <>
      {isMobile ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{paidTile}{collectTile}{confirmTile}</View>
      ) : (
        <StatStrip tiles={[
          { label: 'Paid to you', value: formatMoney(money.collected), money: true, sub: paidCount ? `${paidCount} ${paidCount === 1 ? 'payment' : 'payments'} in ${monthName}` : `Nothing yet in ${monthName}` },
          { label: 'To check', value: formatMoney(checkTotal), money: true, dot: palette.tones.review.dot, sub: toCheck.length ? `${toCheck.length} ${toCheck.length === 1 ? 'receipt' : 'receipts'} waiting` : 'All caught up', onPress: toCheck.length === 1 ? () => open(toCheck[0].id) : undefined },
          { label: 'Still to collect', value: formatMoney(money.toCome), money: true, dot: palette.tones.awaiting.dot, sub: owingPeople ? `From ${owingPeople} ${owingPeople === 1 ? 'customer' : 'customers'}` : 'Nobody owes you', onPress: () => router.push('/(tabs)/invoices' as never) },
        ]} />
      )}
      {toCheck.length ? (
        <View style={{ gap: 10 }}>
          {section('Receipts to check')}
          {isMobile ? toCheck.map((invoice) => <InvoiceRow key={invoice.id} invoice={invoice} onPress={() => open(invoice.id)} />) : <InvoiceTable invoices={toCheck} />}
        </View>
      ) : null}
      <View style={{ gap: 10 }}>
        {section('Still to pay', query.invoices.length ? <TextButton label="All invoices" onPress={() => router.push('/(tabs)/invoices' as never)} /> : undefined)}
        {owing.length ? (isMobile ? owing.slice(0, 6).map((invoice) => <InvoiceRow key={invoice.id} invoice={invoice} onPress={() => open(invoice.id)} />) : <InvoiceTable invoices={owing.slice(0, 6)} />) : (
          <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, padding: 18, gap: 12, alignItems: 'flex-start' }}>
            <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>{query.invoices.length ? 'Everyone has paid. Nice.' : 'Send your first invoice with a pay link. When they pay, you get told here.'}</Text>
            {query.invoices.length ? null : <ServicesButton label="New invoice" Icon={Plus} onPress={newInvoice} />}
          </View>
        )}
      </View>
    </>
  );

  return (
    <View style={{ flex: 1, backgroundColor: palette.page }}>
      <SafeAreaView style={{ flex: 1 }} edges={isDesktop ? [] : ['top']}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isLoading} onRefresh={() => { void query.refetch(); }} tintColor={palette.muted} />}
          contentContainerStyle={{ paddingHorizontal: isMobile ? 16 : 28, paddingTop: isDesktop ? 36 : 18, paddingBottom: isDesktop ? 48 : tabBarHeight + 24, gap: isMobile ? 22 : 18, width: '100%', maxWidth: 1456 }}
        >
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
            <View style={{ gap: 4, flexShrink: 1 }}>
              <Text accessibilityRole="header" style={{ color: palette.text, fontSize: isMobile ? 28 : 34, lineHeight: isMobile ? 33 : 40, fontWeight: '700', letterSpacing: -1 }}>Your money this month</Text>
              <Text style={{ color: palette.muted, fontSize: 15 }}>{greeting(now.getHours())}{firstName ? `, ${firstName}` : ''}</Text>
            </View>
            {isMobile ? null : <ServicesButton label="New invoice" Icon={Plus} onPress={newInvoice} />}
          </View>
          <ServicesSetupPrompt />
          <BusinessConsoleCard />
          {body}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
