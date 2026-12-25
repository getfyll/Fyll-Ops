import React, { useMemo, useState } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowUpDown, Check, Plus, Search } from 'lucide-react-native';
import { SkeletonBox } from '@/components/SkeletonLoader';
import { isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { SearchClearButton } from '@/components/SearchClearButton';
import { FilterPill } from '@/components/inventory/inventory-ui';
import { InvoiceRow } from '@/components/services/invoices-ui';
import { Chip, ServicesButton, ServicesSheet, SheetBody } from '@/components/services/services-ui';
import { invoiceCollected, invoiceStage, type InvoiceStage } from '@/lib/invoices';
import type { Quote } from '@/lib/quotes';
import { useInvoices } from '@/lib/invoices-api';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import { DocRow, ListPanel, Muted, PageTitle, SIDE, SimpleScreen } from '@/components/services/simple-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';

type Filter = 'open' | 'paid' | 'all';
const FILTERS: { key: Filter; label: string }[] = [{ key: 'open', label: 'Not paid yet' }, { key: 'paid', label: 'Paid' }, { key: 'all', label: 'All' }];
const OPEN: InvoiceStage[] = ['check', 'waiting', 'deposit_paid'];

// Every invoice, receipts to check first.
export function InvoicesScreen() {
  const palette = usePaymentsPalette();
  const router = useRouter();
  const { isMobile, isDesktop } = useBreakpoint();
  const tabBarHeight = useTabBarHeight();
  const query = useInvoices();
  const [filter, setFilter] = useState<Filter>('open');
  const shown = useMemo(() => query.invoices.filter((invoice) => {
    const stage = invoiceStage(invoice);
    return filter === 'all' || (filter === 'open' ? OPEN.includes(stage) : stage === 'paid');
  }), [query.invoices, filter]);
  const newInvoice = () => router.push('/invoice/new' as never);
  if (isMobile) return <SimpleInvoicesList />;

  return (
    <View style={{ flex: 1, backgroundColor: palette.page }}>
      <SafeAreaView style={{ flex: 1 }} edges={isDesktop ? [] : ['top']}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isLoading} onRefresh={() => { void query.refetch(); }} tintColor={palette.muted} />}
          contentContainerStyle={{ paddingHorizontal: isMobile ? 16 : 32, paddingTop: isDesktop ? 28 : 16, paddingBottom: isDesktop ? 48 : tabBarHeight + 24, gap: 16, width: '100%', maxWidth: 760 }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <Text style={{ color: palette.text, fontSize: isDesktop ? 30 : 24, fontWeight: '700', letterSpacing: -0.6 }}>Invoices</Text>
            {isMobile ? null : <ServicesButton label="New invoice" Icon={Plus} onPress={newInvoice} />}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {FILTERS.map((item) => <Chip key={item.key} label={item.label} selected={filter === item.key} onPress={() => setFilter(item.key)} />)}
          </View>
          {query.isLoading ? (
            <View style={{ gap: 10 }}>{[0, 1, 2].map((key) => <SkeletonBox key={key} width="100%" height={84} />)}</View>
          ) : query.isError && !query.data ? (
            <View style={{ gap: 12, alignItems: 'flex-start' }}>
              <Text style={{ color: palette.text, fontSize: 15 }}>Could not load your invoices. Check your connection.</Text>
              <ServicesButton kind="plain" label="Try again" onPress={() => { void query.refetch(); }} />
            </View>
          ) : shown.length ? (
            <View style={{ gap: 10 }}>{shown.map((invoice) => <InvoiceRow key={invoice.id} invoice={invoice} onPress={() => router.push(`/invoice/${encodeURIComponent(invoice.id)}` as never)} />)}</View>
          ) : (
            <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, padding: 20, gap: 12, alignItems: 'flex-start' }}>
              <Text style={{ color: palette.text, fontSize: 16, fontWeight: '600' }}>{query.invoices.length ? 'Nothing here' : 'No invoices yet'}</Text>
              <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>Send a customer an invoice with a pay link. You choose the deposit, they pay and send the receipt, and you get told.</Text>
              {query.invoices.length ? null : <ServicesButton label="New invoice" Icon={Plus} onPress={newInvoice} />}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

type SimpleFilter = 'all' | 'open' | 'check' | 'paid' | 'closed';
const SIMPLE_FILTERS: { key: SimpleFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'To collect' },
  { key: 'check', label: 'Check payment' },
  { key: 'paid', label: 'Paid' },
  { key: 'closed', label: 'Cancelled' },
];
const inFilter = (filter: SimpleFilter, stage: InvoiceStage) => (
  filter === 'all' ? true : filter === 'open' ? OPEN.includes(stage) : filter === 'check' ? stage === 'check' : filter === 'paid' ? stage === 'paid' : stage === 'closed'
);

type SimpleSort = 'needs' | 'newest' | 'oldest' | 'biggest' | 'left';
const SIMPLE_SORTS: { key: SimpleSort; label: string }[] = [
  { key: 'needs', label: 'Needs you first' },
  { key: 'newest', label: 'Newest' },
  { key: 'oldest', label: 'Oldest' },
  { key: 'biggest', label: 'Biggest amount' },
  { key: 'left', label: 'Most left to pay' },
];
const leftToPay = (invoice: Quote) => (invoiceStage(invoice) === 'closed' ? 0 : invoice.total - invoiceCollected(invoice));
const sortBy = (invoices: Quote[], sort: SimpleSort) => {
  if (sort === 'needs') return invoices;
  const time = (invoice: Quote) => new Date(invoice.createdAt).getTime() || 0;
  return [...invoices].sort((a, b) => (
    sort === 'newest' ? time(b) - time(a)
      : sort === 'oldest' ? time(a) - time(b)
        : sort === 'biggest' ? b.total - a.total
          : leftToPay(b) - leftToPay(a)
  ));
};

// The phone list: search, filter tabs and a sort, then the invoices.
function SimpleInvoicesList() {
  const router = useRouter();
  const palette = usePaymentsPalette();
  const { formatMoney } = useBusinessCurrency();
  const query = useInvoices();
  const [filter, setFilter] = useState<SimpleFilter>('all');
  const [sort, setSort] = useState<SimpleSort>('needs');
  const [search, setSearch] = useState<string>('');
  const [sortOpen, setSortOpen] = useState<boolean>(false);
  const term = search.trim().toLowerCase();
  const counts = useMemo(() => {
    const result: Record<SimpleFilter, number> = { all: 0, open: 0, check: 0, paid: 0, closed: 0 };
    query.invoices.forEach((invoice) => {
      const stage = invoiceStage(invoice);
      SIMPLE_FILTERS.forEach((item) => { if (inFilter(item.key, stage)) result[item.key] += 1; });
    });
    return result;
  }, [query.invoices]);
  const shown = useMemo(() => sortBy(query.invoices.filter((invoice) => (
    inFilter(filter, invoiceStage(invoice))
    && (!term || [invoice.customerName, invoice.customerPhone, invoice.quoteNumber, ...invoice.items.map((item) => item.name)].join(' ').toLowerCase().includes(term))
  )), sort), [query.invoices, filter, term, sort]);
  const sortLabel = SIMPLE_SORTS.find((item) => item.key === sort)?.label ?? 'Sort';

  return (
    <SimpleScreen withTabBar refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isLoading} onRefresh={() => { void query.refetch(); }} />}>
      <PageTitle>Invoices</PageTitle>
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1, height: 48, paddingLeft: 16, paddingRight: 8, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: palette.inputBg, borderWidth: 1, borderColor: palette.border }}>
            <Search size={17} color={palette.faint} strokeWidth={2} />
            <TextInput
              accessibilityLabel="Search invoices"
              placeholder="Search name, item or number"
              placeholderTextColor={palette.faint}
              value={search}
              onChangeText={setSearch}
              autoCorrect={false}
              returnKeyType="search"
              style={[{ flex: 1, height: '100%', paddingVertical: 0, color: palette.text, fontSize: 14.5 }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null]}
              selectionColor={palette.text}
            />
            <SearchClearButton visible={Boolean(term)} onPress={() => setSearch('')} />
          </View>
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
          {SIMPLE_FILTERS.map((item) => (
            <FilterPill key={item.key} label={item.label} count={counts[item.key]} active={filter === item.key} onPress={() => setFilter(item.key)} palette={palette} textSize={12} />
          ))}
        </ScrollView>
      </View>
      {query.isLoading ? <SkeletonBox width="100%" height={220} /> : shown.length ? (
        <ListPanel>
          {shown.map((invoice) => <DocRow key={invoice.id} invoice={invoice} formatMoney={formatMoney} onPress={() => router.push((invoiceStage(invoice) === 'check' ? `/invoice/check?id=${encodeURIComponent(invoice.id)}` : `/invoice/${encodeURIComponent(invoice.id)}`) as never)} />)}
        </ListPanel>
      ) : <Muted style={{ fontSize: 14 }}>{term ? `No invoices match “${search.trim()}”.` : query.invoices.length ? 'No invoices here.' : 'No invoices yet.'}</Muted>}

      <ServicesSheet onClose={() => setSortOpen(false)}>
        {sortOpen ? (
          <SheetBody title="Sort invoices" onClose={() => setSortOpen(false)}>
            <View style={{ gap: 4 }}>
              {SIMPLE_SORTS.map((item) => (
                <Pressable
                  key={item.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: sort === item.key }}
                  onPress={() => { setSort(item.key); setSortOpen(false); }}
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
