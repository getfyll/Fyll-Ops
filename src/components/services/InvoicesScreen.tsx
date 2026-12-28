import React, { useMemo, useState } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowUpDown, Check, Plus, Search } from 'lucide-react-native';
import { SkeletonBox } from '@/components/SkeletonLoader';
import { InitialsAvatar, MoneyText, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { SearchClearButton } from '@/components/SearchClearButton';
import { FilterPill, MenuPill } from '@/components/inventory/inventory-ui';
import { ServicesButton, ServicesSheet, SheetBody } from '@/components/services/services-ui';
import { DocRow, ListPanel, Muted, PageTitle, SIDE, SimpleScreen, StatStrip, StatusChip, BookingTag, invoiceChip } from '@/components/services/simple-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { invoiceCollected, invoiceStage, type InvoiceStage } from '@/lib/invoices';
import { useInvoices } from '@/lib/invoices-api';
import { usePageHeadingStyle } from '@/lib/page-heading';
import type { Quote } from '@/lib/quotes';
import { useBreakpoint } from '@/lib/useBreakpoint';

// Every invoice, grouped by the day it was made (like Fyll Pay's payments): search, filters and a sort on top.

const OPEN: InvoiceStage[] = ['check', 'waiting', 'deposit_paid'];

type InvoiceFilter = 'all' | 'open' | 'check' | 'paid' | 'closed';
const FILTERS: { key: InvoiceFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'To collect' },
  { key: 'check', label: 'Check payment' },
  { key: 'paid', label: 'Paid' },
  { key: 'closed', label: 'Cancelled' },
];
const inFilter = (filter: InvoiceFilter, stage: InvoiceStage) => (
  filter === 'all' ? true : filter === 'open' ? OPEN.includes(stage) : filter === 'check' ? stage === 'check' : filter === 'paid' ? stage === 'paid' : stage === 'closed'
);

type InvoiceSort = 'needs' | 'newest' | 'oldest' | 'biggest' | 'left';
const SORTS: { key: InvoiceSort; label: string }[] = [
  { key: 'needs', label: 'Needs you first' },
  { key: 'newest', label: 'Newest' },
  { key: 'oldest', label: 'Oldest' },
  { key: 'biggest', label: 'Biggest amount' },
  { key: 'left', label: 'Most left to pay' },
];

const leftToPay = (invoice: Quote) => (invoiceStage(invoice) === 'closed' ? 0 : invoice.total - invoiceCollected(invoice));
const timeOf = (invoice: Quote) => new Date(invoice.createdAt).getTime() || 0;
const NEEDS_RANK: Record<InvoiceStage, number> = { check: 0, waiting: 1, deposit_paid: 2, paid: 3, closed: 4 };

const sortBy = (invoices: Quote[], sort: InvoiceSort) => [...invoices].sort((a, b) => (
  sort === 'oldest' ? timeOf(a) - timeOf(b)
    : sort === 'biggest' ? b.total - a.total
      : sort === 'left' ? leftToPay(b) - leftToPay(a)
        : sort === 'needs' ? (NEEDS_RANK[invoiceStage(a)] - NEEDS_RANK[invoiceStage(b)]) || timeOf(b) - timeOf(a)
          : timeOf(b) - timeOf(a)
));

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
/** Today, Yesterday, the weekday for this week, then the date. */
const dayLabel = (iso: string) => {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return 'Earlier';
  const today = new Date();
  const days = Math.round((startOfDay(today) - startOfDay(date)) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days > 1 && days < 7) return date.toLocaleDateString('en-GB', { weekday: 'long' });
  return date.toLocaleDateString('en-GB', date.getFullYear() === today.getFullYear() ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' });
};
const timeLabel = (iso: string) => {
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) ? date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
};

interface DayGroup { key: string; label: string; invoices: Quote[]; invoiced: number }

/** Day groups, newest day first (oldest first for Oldest). By amount, one list with no days. */
const groupByDay = (invoices: Quote[], sort: InvoiceSort): DayGroup[] => {
  if (sort === 'biggest' || sort === 'left') return [{ key: 'all', label: '', invoices, invoiced: invoices.reduce((sum, item) => sum + item.total, 0) }];
  const groups = new Map<string, DayGroup>();
  invoices.forEach((invoice) => {
    const date = new Date(invoice.createdAt);
    const key = Number.isFinite(date.getTime()) ? String(startOfDay(date)) : '0';
    const group = groups.get(key) ?? { key, label: dayLabel(invoice.createdAt), invoices: [], invoiced: 0 };
    group.invoices.push(invoice);
    group.invoiced += invoice.total;
    groups.set(key, group);
  });
  return [...groups.values()].sort((a, b) => (sort === 'oldest' ? Number(a.key) - Number(b.key) : Number(b.key) - Number(a.key)));
};

/** Filter, search and sort state shared by the phone and computer layouts. */
function useInvoiceList() {
  const query = useInvoices();
  const [filter, setFilter] = useState<InvoiceFilter>('all');
  const [sort, setSort] = useState<InvoiceSort>('needs');
  const [search, setSearch] = useState<string>('');
  const term = search.trim().toLowerCase();
  const counts = useMemo(() => {
    const result: Record<InvoiceFilter, number> = { all: 0, open: 0, check: 0, paid: 0, closed: 0 };
    query.invoices.forEach((invoice) => {
      const stage = invoiceStage(invoice);
      FILTERS.forEach((item) => { if (inFilter(item.key, stage)) result[item.key] += 1; });
    });
    return result;
  }, [query.invoices]);
  const shown = useMemo(() => sortBy(query.invoices.filter((invoice) => (
    inFilter(filter, invoiceStage(invoice))
    && (!term || [invoice.customerName, invoice.customerPhone, invoice.quoteNumber, ...invoice.items.map((item) => item.name)].join(' ').toLowerCase().includes(term))
  )), sort), [query.invoices, filter, term, sort]);
  const groups = useMemo(() => groupByDay(shown, sort), [shown, sort]);
  const paid = useMemo(() => shown.reduce((sum, invoice) => sum + invoiceCollected(invoice), 0), [shown]);
  const toCollect = useMemo(() => query.invoices.reduce((sum, invoice) => sum + (OPEN.includes(invoiceStage(invoice)) ? leftToPay(invoice) : 0), 0), [query.invoices]);
  return { query, filter, setFilter, sort, setSort, search, setSearch, term, counts, shown, groups, paid, toCollect };
}
type InvoiceList = ReturnType<typeof useInvoiceList>;

const openPath = (invoice: Quote) => (invoiceStage(invoice) === 'check'
  ? `/invoice/check?id=${encodeURIComponent(invoice.id)}`
  : `/invoice/${encodeURIComponent(invoice.id)}`);

function SearchBox({ list, width }: { list: InvoiceList; width?: number }) {
  const palette = usePaymentsPalette();
  return (
    <View style={{ flex: width ? undefined : 1, width, flexShrink: 0, height: width ? 44 : 48, paddingLeft: 16, paddingRight: 8, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: palette.inputBg, borderWidth: 1, borderColor: palette.border }}>
      <Search size={17} color={palette.faint} strokeWidth={2} />
      <TextInput
        accessibilityLabel="Search invoices"
        placeholder="Search name, item or number"
        placeholderTextColor={palette.faint}
        value={list.search}
        onChangeText={list.setSearch}
        autoCorrect={false}
        returnKeyType="search"
        style={[{ flex: 1, height: '100%', paddingVertical: 0, color: palette.text, fontSize: 14.5 }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null]}
        selectionColor={palette.text}
      />
      <SearchClearButton visible={Boolean(list.term)} onPress={() => list.setSearch('')} />
    </View>
  );
}

/** "5 invoices" on the left and what they have paid on the right, above the days. */
function CountLine({ list }: { list: InvoiceList }) {
  const palette = usePaymentsPalette();
  const { formatMoney } = useBusinessCurrency();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingHorizontal: 4 }}>
      <Text style={{ color: palette.faint, fontSize: 13 }}>{list.shown.length} {list.shown.length === 1 ? 'invoice' : 'invoices'}</Text>
      <Text style={{ color: palette.text, fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{formatMoney(list.paid)} paid</Text>
    </View>
  );
}

function DayHeading({ group }: { group: DayGroup }) {
  const palette = usePaymentsPalette();
  const { formatMoney } = useBusinessCurrency();
  if (!group.label) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, paddingHorizontal: 4 }}>
      <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>{group.label}</Text>
      <Text style={{ color: palette.faint, fontSize: 13, fontVariant: ['tabular-nums'] }}>{formatMoney(group.invoiced)} invoiced</Text>
    </View>
  );
}

function EmptyLine({ list }: { list: InvoiceList }) {
  return <Muted style={{ fontSize: 14 }}>{list.term ? `No invoices match “${list.search.trim()}”.` : list.query.invoices.length ? 'No invoices here.' : 'No invoices yet. Tap New invoice to send your first one.'}</Muted>;
}

const COL = { customer: 1.3, item: 1.4, amount: 0.8, status: 0.9 };

/** Invoices as table rows, in the Customers table's text: 12px, names in medium. */
export function InvoiceTable({ invoices }: { invoices: Quote[] }) {
  const palette = usePaymentsPalette();
  const router = useRouter();
  const { formatMoney } = useBusinessCurrency();
  return (
    <View style={{ borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 22, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: palette.hairline }}>
        <Text style={{ flex: COL.customer, color: palette.faint, fontSize: 12 }}>Customer</Text>
        <Text style={{ flex: COL.item, color: palette.faint, fontSize: 12 }}>For</Text>
        <Text style={{ flex: COL.amount, textAlign: 'right', color: palette.faint, fontSize: 12 }}>Amount</Text>
        <Text style={{ flex: COL.status, textAlign: 'right', color: palette.faint, fontSize: 12 }}>Status</Text>
      </View>
      {invoices.map((invoice, index) => {
        const chip = invoiceChip(invoice);
        const left = leftToPay(invoice);
        const items = invoice.items.map((item) => item.name).filter(Boolean);
        return (
          <Pressable
            key={invoice.id}
            accessibilityRole="button"
            accessibilityLabel={`${invoice.customerName}, ${formatMoney(invoice.total)}, ${chip.label}`}
            onPress={() => router.push(openPath(invoice) as never)}
            style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 64, paddingHorizontal: 22, paddingVertical: 10, borderTopWidth: index ? 1 : 0, borderTopColor: palette.hairline, backgroundColor: state.pressed || isHovered(state) ? palette.cardHover : 'transparent', opacity: chip.tone === 'closed' ? 0.6 : 1 })}
          >
            <View style={{ flex: COL.customer, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <InitialsAvatar name={invoice.customerName} palette={palette} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <Text style={{ color: palette.text, fontSize: 12, fontWeight: '500', flexShrink: 1 }} numberOfLines={1}>{invoice.customerName}</Text>
                  {invoice.bookingId ? <BookingTag /> : null}
                </View>
                <Text style={{ color: palette.faint, fontSize: 12 }} numberOfLines={1}>{timeLabel(invoice.createdAt)}</Text>
              </View>
            </View>
            <View style={{ flex: COL.item, minWidth: 0, gap: 2 }}>
              <Text style={{ color: palette.textSoft, fontSize: 12 }} numberOfLines={1}>{items[0] ?? 'Invoice'}{items.length > 1 ? ` + ${items.length - 1} more` : ''}</Text>
              <Text style={{ color: palette.faint, fontSize: 12 }} numberOfLines={1}>{invoice.quoteNumber}</Text>
            </View>
            <View style={{ flex: COL.amount, alignItems: 'flex-end', gap: 2 }}>
              <Text style={{ color: palette.text, fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] }} numberOfLines={1}>{formatMoney(invoice.total)}</Text>
              {left > 0 && left < invoice.total ? <Text style={{ color: palette.faint, fontSize: 12, fontVariant: ['tabular-nums'] }} numberOfLines={1}>{formatMoney(left)} left</Text> : null}
            </View>
            <View style={{ flex: COL.status, alignItems: 'flex-end' }}>
              <StatusChip label={chip.label} tone={chip.tone} />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export function InvoicesScreen() {
  const { isMobile } = useBreakpoint();
  return isMobile ? <PhoneInvoices /> : <ComputerInvoices />;
}

// On a computer: the Customers layout, with each day as a table.
function ComputerInvoices() {
  const palette = usePaymentsPalette();
  const router = useRouter();
  const { isDesktop } = useBreakpoint();
  const heading = usePageHeadingStyle(false);
  const { formatMoney } = useBusinessCurrency();
  const list = useInvoiceList();
  const { query, counts } = list;

  return (
    <View style={{ flex: 1, backgroundColor: palette.page }}>
      <SafeAreaView style={{ flex: 1 }} edges={isDesktop ? [] : ['top']}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isLoading} onRefresh={() => { void query.refetch(); }} tintColor={palette.muted} />}
          contentContainerStyle={{ paddingHorizontal: 28, paddingTop: isDesktop ? 36 : 16, paddingBottom: 48, gap: 18, width: '100%', maxWidth: 1456 }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <Text style={{ color: palette.text, ...heading }} numberOfLines={1}>Invoices</Text>
              <Text style={{ color: palette.faint, fontSize: 14 }}>Every invoice you sent, and what each customer has paid.</Text>
            </View>
            <ServicesButton label="New invoice" Icon={Plus} onPress={() => router.push('/invoice/new' as never)} />
          </View>

          {query.isLoading ? <SkeletonBox width="100%" height={104} /> : (
            <StatStrip tiles={[
              { label: 'To collect', value: formatMoney(list.toCollect), money: true, sub: `Across ${counts.open} ${counts.open === 1 ? 'invoice' : 'invoices'}`, onPress: () => list.setFilter('open') },
              { label: 'To check', value: String(counts.check), dot: palette.tones.review.dot, sub: counts.check ? 'Receipts waiting for you' : 'All caught up', onPress: () => list.setFilter('check') },
              { label: 'Paid', value: String(counts.paid), dot: palette.tones.verified.dot, sub: 'Paid in full', onPress: () => list.setFilter('paid') },
              { label: 'All invoices', value: String(counts.all), sub: 'Sent from Fyll', onPress: () => list.setFilter('all') },
            ]} />
          )}

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, zIndex: 30 }}>
            <SearchBox list={list} width={340} />
            <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              {FILTERS.map((item) => <FilterPill key={item.key} label={item.label} count={counts[item.key]} active={list.filter === item.key} onPress={() => list.setFilter(item.key)} palette={palette} textSize={12} />)}
            </View>
            <MenuPill prefix="Sort" value={list.sort} options={SORTS} onSelect={list.setSort} palette={palette} />
          </View>

          {query.isLoading ? <SkeletonBox width="100%" height={240} /> : query.isError && !query.data ? (
            <View style={{ gap: 12, alignItems: 'flex-start' }}>
              <Text style={{ color: palette.text, fontSize: 15 }}>Could not load your invoices. Check your connection.</Text>
              <ServicesButton kind="plain" label="Try again" onPress={() => { void query.refetch(); }} />
            </View>
          ) : list.shown.length ? (
            <View style={{ gap: 12 }}>
              <CountLine list={list} />
              {list.groups.map((group) => (
                <View key={group.key} style={{ gap: 10, marginTop: 6 }}>
                  <DayHeading group={group} />
                  <InvoiceTable invoices={group.invoices} />
                </View>
              ))}
            </View>
          ) : <EmptyLine list={list} />}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

// On a phone: the hero card, search and filters, then each day as a card.
function PhoneInvoices() {
  const router = useRouter();
  const palette = usePaymentsPalette();
  const { formatMoney } = useBusinessCurrency();
  const list = useInvoiceList();
  const { query, counts, sort } = list;
  const [sortOpen, setSortOpen] = useState<boolean>(false);
  const sortLabel = SORTS.find((item) => item.key === sort)?.label ?? 'Sort';

  return (
    <SimpleScreen withTabBar refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isLoading} onRefresh={() => { void query.refetch(); }} />}>
      <PageTitle>Invoices</PageTitle>
      {query.isLoading ? <SkeletonBox width="100%" height={150} /> : (
        <View style={{ borderRadius: 20, backgroundColor: palette.card, borderWidth: 1, borderColor: palette.border, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 16, gap: 14 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={`To collect ${formatMoney(list.toCollect)}. Show invoices to collect`} onPress={() => list.setFilter('open')} style={{ gap: 4 }}>
            <Text style={{ color: palette.muted, fontSize: 12, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' }}>To collect</Text>
            <MoneyText style={{ color: palette.text, fontSize: 32, letterSpacing: -0.8 }} numberOfLines={1}>{formatMoney(list.toCollect)}</MoneyText>
            <Text style={{ color: palette.faint, fontSize: 13 }}>Across {counts.open} {counts.open === 1 ? 'invoice' : 'invoices'}</Text>
          </Pressable>
          <View style={{ height: 1, backgroundColor: palette.hairline }} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {[
              { key: 'check' as const, label: 'To check', value: counts.check, dot: palette.tones.review.dot },
              { key: 'paid' as const, label: 'Paid', value: counts.paid, dot: palette.tones.verified.dot },
            ].map((tile) => (
              <Pressable key={tile.key} accessibilityRole="button" accessibilityLabel={`${tile.label}, ${tile.value}`} onPress={() => list.setFilter(tile.key)} style={{ flex: 1, gap: 3 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: tile.dot }} /><Text style={{ color: palette.muted, fontSize: 12 }}>{tile.label}</Text></View>
                <Text style={{ color: palette.text, fontSize: 18, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{tile.value}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <SearchBox list={list} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Sort invoices, now ${sortLabel}`}
            onPress={() => setSortOpen(true)}
            style={(state) => ({ height: 48, paddingHorizontal: 14, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: sort !== 'needs' ? palette.inverseBg : palette.outline, opacity: state.pressed ? 0.7 : 1 })}
          >
            <ArrowUpDown size={14} color={palette.textSoft} strokeWidth={2.2} />
            <Text style={{ color: palette.textSoft, fontSize: 13, fontWeight: '600' }}>Sort</Text>
          </Pressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginRight: -SIDE }} contentContainerStyle={{ gap: 8, paddingRight: SIDE, alignItems: 'center' }}>
          {FILTERS.map((item) => (
            <FilterPill key={item.key} label={item.label} count={counts[item.key]} active={list.filter === item.key} onPress={() => list.setFilter(item.key)} palette={palette} textSize={12} />
          ))}
        </ScrollView>
      </View>
      {query.isLoading ? <SkeletonBox width="100%" height={220} /> : list.shown.length ? (
        <View style={{ gap: 12 }}>
          <CountLine list={list} />
          {list.groups.map((group) => (
            <View key={group.key} style={{ gap: 8, marginTop: 4 }}>
              <DayHeading group={group} />
              <ListPanel>
                {group.invoices.map((invoice) => <DocRow key={invoice.id} invoice={invoice} formatMoney={formatMoney} onPress={() => router.push(openPath(invoice) as never)} />)}
              </ListPanel>
            </View>
          ))}
        </View>
      ) : <EmptyLine list={list} />}

      <ServicesSheet onClose={() => setSortOpen(false)}>
        {sortOpen ? (
          <SheetBody title="Sort invoices" onClose={() => setSortOpen(false)}>
            <View style={{ gap: 4 }}>
              {SORTS.map((item) => (
                <Pressable
                  key={item.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: sort === item.key }}
                  onPress={() => { list.setSort(item.key); setSortOpen(false); }}
                  style={(state) => ({ minHeight: 48, paddingHorizontal: 14, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: sort === item.key || state.pressed || isHovered(state) ? palette.softFill : 'transparent' })}
                >
                  <Text style={{ color: palette.text, fontSize: 15, fontWeight: sort === item.key ? '600' : '400' }}>{item.label}</Text>
                  {sort === item.key ? <Check size={17} color={palette.text} strokeWidth={2.2} /> : null}
                </Pressable>
              ))}
            </View>
          </SheetBody>
        ) : null}
      </ServicesSheet>
    </SimpleScreen>
  );
}
