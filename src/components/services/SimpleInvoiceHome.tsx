import React, { useState } from 'react';
import { Pressable, RefreshControl, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Bell, CalendarDays, ChevronRight, Plus, Search } from 'lucide-react-native';
import { BusinessConsoleCard } from '@/components/home/BusinessConsoleCard';
import { SkeletonBox } from '@/components/SkeletonLoader';
import { LiteRows } from '@/components/lite/LiteRowList';
import type { LiteRow, LiteTone } from '@/lib/lite-rows';
import { MoneyText, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { SetupSteps, StillOwed, TodayBookings } from '@/components/services/HomeExtras';
import { useServicesSetup } from '@/lib/services-setup';
import { ServicesSheet, SheetBody } from '@/components/services/services-ui';
import { BigButton, Muted, invoiceChip, type ChipTone, ProgressBar, SectionTitle, SimpleScreen, StatStrip, firstNameOf, useSimpleColors } from '@/components/services/simple-ui';
import { InvoiceTable } from '@/components/services/InvoicesScreen';
import { usePageHeadingStyle } from '@/lib/page-heading';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { amountDue, invoiceCollected, invoiceStage, isBalancePayment } from '@/lib/invoices';
import { useInvoices } from '@/lib/invoices-api';
import { formatQuoteDate, formatQuoteTime, type Quote } from '@/lib/quotes';

const CHIP_TONE: Record<ChipTone, LiteTone> = { good: 'verified', warn: 'awaiting', plain: 'closed', closed: 'closed' };

/** An invoice as a row in the same card as the Customers list. */
const toLiteRow = (invoice: Quote): LiteRow => {
  const chip = invoiceChip(invoice);
  return {
    id: invoice.id,
    name: invoice.customerName,
    amount: invoice.total,
    detail: invoice.items.map((item) => item.name).join(', '),
    label: chip.label,
    tone: invoiceStage(invoice) === 'check' ? 'review' : CHIP_TONE[chip.tone],
    needsAction: invoiceStage(invoice) === 'check',
    createdAtMs: Date.parse(invoice.createdAt) || 0,
  };
};

const greeting = (hour: number) => (hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening');

/** Everything invoiced (not cancelled), what has come in, and what is still owed. */
export const allTimeMoney = (invoices: Quote[]) => {
  const open = invoices.filter((invoice) => invoiceStage(invoice) !== 'closed');
  const invoiced = open.reduce((sum, invoice) => sum + invoice.total, 0);
  const collected = open.reduce((sum, invoice) => sum + invoiceCollected(invoice), 0);
  return { invoiced, collected, left: invoiced - collected, percent: invoiced ? Math.round((collected / invoiced) * 100) : 0 };
};

/** Collected and Balance left, side by side, with a bar of how much has come in. */
export function MoneyCard({ invoices, onPress }: { invoices: Quote[]; onPress?: () => void }) {
  const c = useSimpleColors();
  const { formatMoney } = useBusinessCurrency();
  const money = allTimeMoney(invoices);
  const figure = (label: string, value: number, lime: boolean) => (
    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
      <Text style={{ color: c.muted, fontSize: 14 }}>{label}</Text>
      <Text style={{ color: lime ? c.lime : c.text, fontSize: 28, lineHeight: 32, fontWeight: '600', letterSpacing: -1, fontVariant: ['tabular-nums'] }} numberOfLines={1} adjustsFontSizeToFit>{formatMoney(value)}</Text>
    </View>
  );
  const body = (
    <>
      <View style={{ flexDirection: 'row', gap: 12 }}>{figure('Collected', money.collected, true)}{figure('Balance left', money.left, false)}</View>
      <ProgressBar percent={money.percent} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <Text style={{ color: c.muted, fontSize: 14 }}>{formatMoney(money.invoiced)} invoiced in all{onPress ? '' : '.'}</Text>
        {onPress ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text style={{ color: c.text, fontSize: 14, fontWeight: '600' }}>See money</Text>
            <ChevronRight size={16} color={c.text} strokeWidth={2} />
          </View>
        ) : null}
      </View>
    </>
  );
  const style = { backgroundColor: c.card, borderWidth: 1, borderColor: c.line, borderRadius: 22, padding: 18, gap: 14 };
  return onPress
    ? <Pressable accessibilityRole="button" accessibilityLabel={`Collected ${formatMoney(money.collected)}, balance left ${formatMoney(money.left)}. See money`} onPress={onPress} style={(state) => ({ ...style, opacity: state.pressed ? 0.9 : 1 })}>{body}</Pressable>
    : <View style={style}>{body}</View>;
}

/** Home's money, in the same card as the top of the Customers page. */
function MoneyRows({ invoices, onPress }: { invoices: Quote[]; onPress: () => void }) {
  const palette = usePaymentsPalette();
  const { formatMoney } = useBusinessCurrency();
  const money = allTimeMoney(invoices);
  const tiles = [
    { label: 'Balance left', value: formatMoney(money.left), dot: palette.tones.awaiting.dot },
    { label: 'Invoiced', value: formatMoney(money.invoiced), dot: palette.tones.verified.dot },
  ];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Collected ${formatMoney(money.collected)}, balance left ${formatMoney(money.left)}. See money`}
      onPress={onPress}
      style={(state) => ({ borderRadius: 20, backgroundColor: isHovered(state) || state.pressed ? palette.cardHover : palette.card, borderWidth: 1, borderColor: palette.border, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 16, gap: 14 })}
    >
      <View style={{ gap: 4 }}>
        <Text style={{ color: palette.muted, fontSize: 12, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' }}>Collected</Text>
        <MoneyText style={{ color: palette.text, fontSize: 32, letterSpacing: -0.8 }} numberOfLines={1}>{formatMoney(money.collected)}</MoneyText>
        <Text style={{ color: palette.faint, fontSize: 13 }}>{money.percent}% of what you invoiced</Text>
      </View>
      <View style={{ height: 1, backgroundColor: palette.hairline }} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {tiles.map((tile) => (
          <View key={tile.label} style={{ flex: 1, gap: 3 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: tile.dot }} /><Text style={{ color: palette.muted, fontSize: 12 }}>{tile.label}</Text></View>
            <MoneyText style={{ color: palette.text, fontSize: 18 }} numberOfLines={1}>{tile.value}</MoneyText>
          </View>
        ))}
      </View>
    </Pressable>
  );
}

function IconSquare({ label, onPress, badge, children }: { label: string; onPress: () => void; badge?: number; children: React.ReactNode }) {
  const c = useSimpleColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4} style={(state) => ({ width: 40, height: 40, borderRadius: 999, backgroundColor: state.pressed || isHovered(state) ? c.soft : 'transparent', alignItems: 'center', justifyContent: 'center' })}>
      {children}
      {badge ? (
        <View style={{ position: 'absolute', right: 0, top: 0, minWidth: 18, height: 18, paddingHorizontal: 5, borderRadius: 9, backgroundColor: '#D0392E', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '600' }}>{badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

// Fyll Services' Home, the same on a phone and a computer: greeting, money, New invoice,
// receipts that need checking, then the latest invoices.
export function SimpleInvoiceHome() {
  const c = useSimpleColors();
  const palette = usePaymentsPalette();
  const { isMobile } = useBreakpoint();
  const wide = !isMobile;
  const heading = usePageHeadingStyle(isMobile);
  const router = useRouter();
  const { formatMoney } = useBusinessCurrency();
  const { businessName } = useBusinessSettings();
  const query = useInvoices();
  const [bell, setBell] = useState<boolean>(false);
  const { setup } = useServicesSetup();
  const now = new Date();
  const toCheck = query.invoices.filter((invoice) => invoiceStage(invoice) === 'check');
  const open = (invoice: Quote) => router.push((invoiceStage(invoice) === 'check' ? `/invoice/check?id=${encodeURIComponent(invoice.id)}` : `/invoice/${encodeURIComponent(invoice.id)}`) as never);
  const news = query.invoices
    .filter((invoice) => ['deposit_paid', 'paid'].includes(invoiceStage(invoice)))
    .sort((a, b) => (b.paidAt ?? b.depositPaidAt ?? '').localeCompare(a.paidAt ?? a.depositPaidAt ?? ''))
    .slice(0, 3);
  const money = allTimeMoney(query.invoices);
  const newInvoice = () => router.push('/invoice/new' as never);
  const seeAll = <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push('/(tabs)/invoices' as never)}><Text style={{ color: c.lime, fontSize: 14, fontWeight: '600' }}>See all</Text></Pressable>;
  const checkRow = (invoice: Quote, after?: () => void) => (
    <Pressable key={invoice.id} accessibilityRole="button" onPress={() => { after?.(); open(invoice); }} style={(state) => ({ minHeight: 72, borderRadius: 20, paddingVertical: 12, paddingLeft: 16, paddingRight: 12, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: state.pressed || isHovered(state) ? c.softPress : c.soft })}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ color: c.text, fontSize: wide ? 14 : 16, fontWeight: '600' }} numberOfLines={1}>{firstNameOf(invoice.customerName)} says {formatMoney(amountDue(invoice))} is paid</Text>
        <Text style={{ color: c.muted, fontSize: 13 }} numberOfLines={1}>{isBalancePayment(invoice) ? 'Balance' : invoice.depositAmount < invoice.total ? 'Deposit' : 'Payment'} for {(invoice.items[0]?.name ?? 'the invoice').toLowerCase()}. {formatQuoteTime(invoice.submittedAt)}</Text>
      </View>
      <View style={{ minHeight: 40, paddingHorizontal: 16, borderRadius: 999, backgroundColor: '#D5E057', justifyContent: 'center' }}>
        <Text style={{ color: '#1E1E1E', fontSize: 14, fontWeight: '600' }}>Check</Text>
      </View>
    </Pressable>
  );

  return (
    <SimpleScreen withTabBar wide={wide} refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isLoading} onRefresh={() => { void query.refetch(); }} tintColor={c.muted} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingTop: wide ? 0 : 14 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          {/* Just the greeting as the title, lighter, so it always fits; the business name sits
              in the small line under it and shortens with … when it is long. */}
          <Text accessibilityRole="header" style={{ color: c.text, ...heading, fontFamily: 'PublicSans_600SemiBold', fontWeight: '400' }} numberOfLines={1}>{greeting(now.getHours())}</Text>
          <Text style={{ color: c.muted, fontSize: 13, marginTop: 2 }} numberOfLines={1}>
            {businessName?.trim() ? `${businessName.trim()} · ` : ''}{now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginRight: -8 }}>
          {wide && setup.bookings ? <BigButton small kind="soft" label="New booking" Icon={CalendarDays} onPress={() => router.push('/(tabs)/bookings?new=1' as never)} /> : null}
          {wide ? <View style={{ marginRight: 4 }}><BigButton small label="New invoice" Icon={Plus} onPress={newInvoice} /></View> : null}
          <IconSquare label="Search" onPress={() => router.push('/invoice/search' as never)}><Search size={21} color={c.text} strokeWidth={2} /></IconSquare>
          <IconSquare label={toCheck.length ? `Notifications, ${toCheck.length} to check` : 'Notifications'} badge={toCheck.length} onPress={() => setBell(true)}><Bell size={21} color={c.text} strokeWidth={2} /></IconSquare>
        </View>
      </View>

      {query.isLoading ? null : <SetupSteps invoices={query.invoices} />}
      <BusinessConsoleCard />

      {query.isLoading ? <SkeletonBox width="100%" height={wide ? 104 : 150} /> : wide ? (
        <StatStrip tiles={[
          { label: 'Collected', value: formatMoney(money.collected), money: true, sub: `${money.percent}% of what you invoiced`, onPress: () => router.push('/invoice/money' as never) },
          { label: 'Balance left', value: formatMoney(money.left), money: true, dot: palette.tones.awaiting.dot, sub: 'Still to come in', onPress: () => router.push('/(tabs)/invoices' as never) },
          { label: 'To check', value: String(toCheck.length), dot: palette.tones.review.dot, sub: toCheck.length ? 'Receipts waiting for you' : 'All caught up' },
          { label: 'Invoiced', value: formatMoney(money.invoiced), money: true, sub: `${query.invoices.length} ${query.invoices.length === 1 ? 'invoice' : 'invoices'}` },
        ]} />
      ) : <MoneyRows invoices={query.invoices} onPress={() => router.push('/invoice/money' as never)} />}
      {wide ? null : <BigButton label="New invoice" Icon={Plus} onPress={newInvoice} />}

      <TodayBookings />

      {toCheck.length ? (
        <View style={{ gap: 10 }}>
          <SectionTitle>Needs you</SectionTitle>
          <View style={{ gap: 8 }}>{toCheck.slice(0, 3).map((invoice) => checkRow(invoice))}</View>
        </View>
      ) : null}

      {query.isLoading ? null : <StillOwed invoices={query.invoices} />}

      {query.isError && !query.data ? (
        <View style={{ gap: 12, alignItems: 'flex-start' }}>
          <Muted>Could not load your invoices. Check your connection.</Muted>
          <BigButton small kind="soft" label="Try again" onPress={() => { void query.refetch(); }} />
        </View>
      ) : query.isLoading ? null : query.invoices.length ? (
        <>
          <SectionTitle action={query.invoices.length > 6 ? seeAll : undefined}>Latest</SectionTitle>
          {wide
            ? <InvoiceTable invoices={query.invoices.slice(0, 8)} />
            : <LiteRows rows={query.invoices.slice(0, 6).map(toLiteRow)} onOpen={(id) => { const found = query.invoices.find((item) => item.id === id); if (found) open(found); }} />}
        </>
      ) : (
        <Muted>Send your first invoice with a pay link. When they pay, you get told here.</Muted>
      )}

      <ServicesSheet onClose={() => setBell(false)}>
        {bell ? (
          <SheetBody title="Notifications" onClose={() => setBell(false)}>
            {toCheck.length ? (
              <View style={{ gap: 8 }}>
                <Text style={{ color: c.muted, fontSize: 15, fontWeight: '600' }}>{toCheck.length === 1 ? '1 payment to check' : `${toCheck.length} payments to check`}</Text>
                {toCheck.map((invoice) => checkRow(invoice, () => setBell(false)))}
              </View>
            ) : <Muted style={{ fontSize: 16 }}>No payments to check.</Muted>}
            {news.length ? (
              <View>
                <Text style={{ color: c.muted, fontSize: 15, fontWeight: '600', marginBottom: 4 }}>Earlier</Text>
                {news.map((invoice) => (
                  <Pressable key={invoice.id} accessibilityRole="button" onPress={() => { setBell(false); open(invoice); }} style={{ minHeight: 56, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <Text style={{ flex: 1, color: c.text, fontSize: 15 }}>{invoice.customerName}{invoiceStage(invoice) === 'paid' ? ' paid in full' : ` paid a ${formatMoney(invoice.depositAmount)} deposit`}</Text>
                    <Text style={{ color: c.muted, fontSize: 13 }}>{formatQuoteDate(invoice.paidAt ?? invoice.depositPaidAt ?? invoice.updatedAt)}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </SheetBody>
        ) : null}
      </ServicesSheet>
    </SimpleScreen>
  );
}
