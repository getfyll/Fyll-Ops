// console.fyll.app → Commerce: money and orders across Fyll. Top row counts every channel; the rest is storefront checkouts.
// Data: get_platform_console_summary / _health / _stores (Fyll Store repo, supabase/platform_console.sql) and
// get_platform_console_shoppers for the all-channel row. All gated by platform_admins.
import React, { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { supabase } from '@/lib/supabase';
import {
  Card,
  CardTitle,
  DeltaPill,
  ErrorBlock,
  Footnote,
  KpiTile,
  LegendRow,
  LoadingBlock,
  Meter,
  SectionHeader,
  SortHeader,
  StatRow,
  TrendChart,
  formatCount,
  formatNaira,
  formatNairaFull,
  pctOf,
  seriesColors,
  useConsoleRpc,
  type ConsoleTheme,
  type RangeDays,
} from './console-kit';
import { loadShoppers, type ShoppersData } from './ShoppersPanel';

type Summary = {
  ok: boolean;
  error?: string;
  rangeDays: number;
  activeStores: number;
  gmv: number;
  prevGmv: number;
  orders: number;
  prevOrders: number;
  stageCounts: { delivered: number; cancelled: number; out_for_delivery: number; processing: number; total: number };
  topStores: { businessId: string; name: string; slug: string | null; gmv: number; orders: number }[];
  dailyGmv: { date: string; gmv: number }[];
};
type Health = {
  ok: boolean;
  error?: string;
  deliveryOnTimePct: number | null;
  deliveryLatePct: number | null;
  deliveryOverdueCount: number;
  emailsSent: number;
  reviewsQueued: number;
  reviewsSent: number;
  abandonedCarts: number;
  abandonedCartsRecovered: number;
  recoveryRatePct: number | null;
  alerts: { severity: 'warning' | 'critical' | 'resolved'; title: string; meta: string }[];
};
type StoresResult = { ok: boolean; error?: string; stores: { businessId: string; name: string; slug: string | null; gmv: number; orders: number; published: boolean }[] };

const call = (fn: string) => (range: RangeDays) => supabase.rpc(fn as never, { range_days: range } as never);
const loadSummary = call('get_platform_console_summary');
const loadHealth = call('get_platform_console_health');
const loadStores = call('get_platform_console_stores');

export function CommercePanel({ t }: { t: ConsoleTheme }) {
  const [range, setRange] = useState<RangeDays>(30);
  const summary = useConsoleRpc<Summary>(loadSummary, range);
  const health = useConsoleRpc<Health>(loadHealth, range);
  const roster = useConsoleRpc<StoresResult>(loadStores, range);
  const company = useConsoleRpc<ShoppersData>(loadShoppers, range);
  const { width } = useWindowDimensions();
  const wide = width >= 1100;
  const mid = width >= 760;
  const c = seriesColors(t);

  const [storeSort, setStoreSort] = useState<'gmv' | 'orders'>('gmv');
  const [storeQuery, setStoreQuery] = useState('');
  const [showUnsold, setShowUnsold] = useState(false);

  const roll = useMemo(() => {
    const days = summary.data?.dailyGmv ?? [];
    return days.map((d) => ({ date: d.date, value: d.gmv }));
  }, [summary.data]);

  const storeRows = useMemo(() => {
    const q = storeQuery.trim().toLowerCase();
    return (roster.data?.stores ?? [])
      .filter((s) => (showUnsold ? true : s.orders > 0))
      .filter((s) => !q || s.name.toLowerCase().includes(q) || (s.slug ?? '').includes(q))
      .sort((a, b) => b[storeSort] - a[storeSort]);
  }, [roster.data, storeQuery, storeSort, showUnsold]);

  const header = <SectionHeader t={t} title="Commerce" subtitle="Money and orders moving through Fyll, and whether the machinery behind them is healthy." range={range} onRange={setRange} />;

  const s = summary.data;
  if (!s) {
    return (
      <View style={{ gap: 24 }}>
        {header}
        {summary.error ? <ErrorBlock message={summary.error} /> : null}
        {summary.loading ? <LoadingBlock t={t} /> : null}
      </View>
    );
  }

  const co = company.data?.company;
  const aov = s.orders > 0 ? s.gmv / s.orders : 0;
  const prevAov = s.prevOrders > 0 ? s.prevGmv / s.prevOrders : 0;
  const stages = [
    { label: 'Processing', value: s.stageCounts.processing, color: c.second },
    { label: 'Out for delivery', value: s.stageCounts.out_for_delivery, color: c.third },
    { label: 'Delivered', value: s.stageCounts.delivered, color: c.good },
    { label: 'Cancelled', value: s.stageCounts.cancelled, color: c.bad },
  ];
  const other = Math.max(0, s.stageCounts.total - stages.reduce((sum, x) => sum + x.value, 0));
  const stageParts = [...stages, { label: 'Other / new', value: other, color: c.muted }];
  const maxStoreGmv = Math.max(1, ...storeRows.map((x) => x.gmv));
  const totalRosterGmv = (roster.data?.stores ?? []).reduce((sum, x) => sum + x.gmv, 0);
  const h = health.data;
  const noEstimatePct = h && h.deliveryOnTimePct !== null ? Math.max(0, 100 - h.deliveryOnTimePct - (h.deliveryLatePct ?? 0)) : 0;

  return (
    <View style={{ gap: 24, opacity: summary.loading ? 0.6 : 1 }}>
      {header}
      {summary.error ? <ErrorBlock message={summary.error} /> : null}

      {co ? (
        <View style={{ gap: 12 }}>
          <Text style={{ color: t.textFaint, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase' }}>Every channel · storefront, Ops/DM and WooCommerce</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
            <KpiTile t={t} label="All order value" value={formatNaira(co.orderValue)} detail={formatNairaFull(co.orderValue)} footer={<DeltaPill t={t} current={co.orderValue} previous={co.prevOrderValue} />} />
            <KpiTile t={t} label="All orders" value={formatCount(co.orders)} detail={`${formatCount(co.sellingBusinesses)} businesses took orders`} footer={<DeltaPill t={t} current={co.orders} previous={co.prevOrders} />} />
            <KpiTile t={t} label="Stores live" value={formatCount(co.storesLive)} detail={`${formatCount(co.businesses)} businesses on Fyll`} />
          </View>
        </View>
      ) : null}

      <View style={{ gap: 12 }}>
        <Text style={{ color: t.textFaint, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase' }}>Storefront checkouts</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
          <KpiTile t={t} label="Storefront GMV" value={formatNaira(s.gmv)} spark={roll.map((r) => r.value)} footer={<DeltaPill t={t} current={s.gmv} previous={s.prevGmv} />} />
          <KpiTile t={t} label="Orders" value={formatCount(s.orders)} detail={`${formatCount(s.activeStores)} store${s.activeStores === 1 ? '' : 's'} sold`} footer={<DeltaPill t={t} current={s.orders} previous={s.prevOrders} />} />
          <KpiTile t={t} label="Average order" value={formatNaira(aov)} detail={formatNairaFull(aov)} footer={<DeltaPill t={t} current={aov} previous={prevAov} />} />
          <KpiTile
            t={t}
            label="Cancelled"
            value={`${pctOf(s.stageCounts.cancelled, s.stageCounts.total)}%`}
            detail={`${formatCount(s.stageCounts.cancelled)} of ${formatCount(s.stageCounts.total)} orders`}
            footer={<Meter t={t} value={s.stageCounts.cancelled} total={s.stageCounts.total} color={c.bad} />}
          />
        </View>
      </View>

      <Card t={t} style={{ gap: 20 }}>
        <CardTitle t={t} title="Storefront GMV per day" subtitle={`${formatNairaFull(s.gmv)} over the last ${s.rangeDays} days. Hover or tap a day.`} />
        <TrendChart t={t} points={roll} formatValue={formatNaira} valueLabel="GMV" />
      </Card>

      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 16 }}>
        <Card t={t} style={{ flex: wide ? 1 : undefined, gap: 18 }}>
          <CardTitle t={t} title="Where orders sit now" subtitle={`${formatCount(s.stageCounts.total)} storefront orders from this period.`} />
          <View style={{ flexDirection: 'row', height: 14, borderRadius: 999, overflow: 'hidden', backgroundColor: t.softBorderColor }}>
            {stageParts.map((p) => (p.value > 0 ? <View key={p.label} style={{ flex: p.value, backgroundColor: p.color }} /> : null))}
          </View>
          <View>
            {stageParts.map((p, i) => (
              <LegendRow key={p.label} t={t} first={i === 0} color={p.color} label={p.label} value={formatCount(p.value)} share={`${pctOf(p.value, s.stageCounts.total)}%`} />
            ))}
          </View>
        </Card>

        <Card t={t} style={{ flex: wide ? 1 : undefined, gap: 14 }}>
          <CardTitle t={t} title="Top stores by GMV" subtitle="Storefront checkouts in this period." />
          {s.topStores.length === 0 ? (
            <Text style={{ color: t.textMuted, fontSize: 14 }}>No storefront orders in this period.</Text>
          ) : (
            s.topStores.slice(0, 6).map((store, i) => (
              <View key={store.businessId} style={{ gap: 8, paddingTop: i === 0 ? 0 : 12, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.softBorderColor }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                    <Text style={{ color: t.textFaint, fontSize: 13, width: 18 }}>{i + 1}</Text>
                    <Text style={{ color: t.textPrimary, fontSize: 14, fontWeight: '600', flexShrink: 1 }} numberOfLines={1}>{store.name}</Text>
                  </View>
                  <Text style={{ color: t.textPrimary, fontSize: 14, fontWeight: '600' }}>{formatNairaFull(store.gmv)}</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 28 }}>
                  <View style={{ flex: 1 }}><Meter t={t} value={store.gmv} total={s.gmv} /></View>
                  <Text style={{ color: t.textFaint, fontSize: 12, width: 130, textAlign: 'right' }}>{pctOf(store.gmv, s.gmv)}% · {formatCount(store.orders)} orders</Text>
                </View>
              </View>
            ))
          )}
        </Card>
      </View>

      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 16 }}>
        <Card t={t} style={{ flex: wide ? 1 : undefined, gap: 16 }}>
          <CardTitle t={t} title="Delivery against the promised date" subtitle="Delivered storefront orders in this period, against their delivery estimate." />
          {!h ? (
            health.error ? <ErrorBlock message={health.error} /> : <LoadingBlock t={t} />
          ) : h.deliveryOnTimePct === null ? (
            <Text style={{ color: t.textMuted, fontSize: 14 }}>No delivered orders with an estimate in this period.</Text>
          ) : (
            <>
              {/* The shares are of every delivered order; the rest had no usable estimate. */}
              <View style={{ flexDirection: 'row', height: 14, borderRadius: 999, overflow: 'hidden', backgroundColor: t.softBorderColor }}>
                {h.deliveryOnTimePct > 0 ? <View style={{ flex: h.deliveryOnTimePct, backgroundColor: c.good }} /> : null}
                {(h.deliveryLatePct ?? 0) > 0 ? <View style={{ flex: h.deliveryLatePct ?? 0, backgroundColor: c.warn }} /> : null}
                {noEstimatePct > 0 ? <View style={{ flex: noEstimatePct, backgroundColor: c.muted }} /> : null}
              </View>
              <LegendRow t={t} first color={c.good} label="On time" value={`${h.deliveryOnTimePct}%`} />
              <LegendRow t={t} color={c.warn} label="Late" value={`${h.deliveryLatePct ?? 0}%`} />
              {noEstimatePct > 0 ? <LegendRow t={t} color={c.muted} label="No estimate on file" value={`${noEstimatePct}%`} /> : null}
            </>
          )}
          {h ? <StatRow t={t} label="Overdue right now" hint="Still on the way, past the estimate" value={formatCount(h.deliveryOverdueCount)} /> : null}
        </Card>

        <Card t={t} style={{ flex: wide ? 1 : undefined, gap: 4 }}>
          <CardTitle t={t} title="Emails and recovery" subtitle="The automatic messages behind storefront orders." />
          {h ? (
            <View style={{ marginTop: 8 }}>
              <StatRow t={t} first label="Order update emails sent" value={formatCount(h.emailsSent)} />
              <StatRow t={t} label="Review requests sent" hint={`${formatCount(h.reviewsQueued)} queued in this period`} value={formatCount(h.reviewsSent)} />
              <StatRow
                t={t}
                label="Abandoned carts recovered"
                hint={`${formatCount(h.abandonedCartsRecovered)} of ${formatCount(h.abandonedCarts)} carts`}
                value={h.recoveryRatePct === null ? 'N/A' : `${h.recoveryRatePct}%`}
              />
            </View>
          ) : health.error ? <ErrorBlock message={health.error} /> : <LoadingBlock t={t} />}
        </Card>

        <Card t={t} style={{ flex: wide ? 1 : undefined, gap: 10 }}>
          <CardTitle t={t} title="Needs a look" subtitle="Problems found in this period's data." />
          {!h ? null : h.alerts.length === 0 ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.good }} />
              <Text style={{ color: t.textMuted, fontSize: 14 }}>Nothing found. All clear.</Text>
            </View>
          ) : (
            h.alerts.map((a, i) => (
              <View key={i} style={{ flexDirection: 'row', gap: 12, paddingVertical: 10, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.softBorderColor }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: a.severity === 'critical' ? c.bad : c.warn }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: t.textPrimary, fontSize: 14, fontWeight: '500' }}>{a.title}</Text>
                  <Text style={{ color: t.textFaint, fontSize: 12, marginTop: 3 }}>{a.meta}</Text>
                </View>
              </View>
            ))
          )}
        </Card>
      </View>

      <Card t={t} padded={false}>
        <View style={{ padding: 24, paddingBottom: 16 }}>
          <CardTitle
            t={t}
            title="Every storefront"
            subtitle={`${formatCount(roster.data?.stores.length ?? 0)} storefronts on Fyll. ${formatNairaFull(totalRosterGmv)} storefront GMV in this period.`}
            right={
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Pressable
                  onPress={() => setShowUnsold((v) => !v)}
                  style={{ height: 38, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: t.borderColor, justifyContent: 'center', backgroundColor: showUnsold ? t.activeTabBg : 'transparent' }}
                >
                  <Text style={{ color: showUnsold ? t.activeTabFg : t.textMuted, fontSize: 12, fontWeight: '600' }}>{showUnsold ? 'Showing all' : 'Selling only'}</Text>
                </Pressable>
                <View style={{ backgroundColor: t.controlBg, borderRadius: 12, borderWidth: 1, borderColor: t.borderColor, paddingHorizontal: 12, height: 38, width: mid ? 200 : 130, justifyContent: 'center' }}>
                  <TextInput value={storeQuery} onChangeText={setStoreQuery} placeholder="Find a store" placeholderTextColor={t.textFaint} style={{ color: t.textPrimary, fontSize: 13, outlineStyle: 'none' } as object} />
                </View>
              </View>
            }
          />
        </View>
        {mid ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingVertical: 10, gap: 16, borderTopWidth: 1, borderBottomWidth: 1, borderColor: t.softBorderColor, backgroundColor: t.elevatedCardBg }}>
            <Text style={{ flex: 1, color: t.textFaint, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase' }}>Store</Text>
            <SortHeader t={t} width={240} label="Storefront GMV" active={storeSort === 'gmv'} onPress={() => setStoreSort('gmv')} align="left" />
            <SortHeader t={t} width={90} label="Orders" active={storeSort === 'orders'} onPress={() => setStoreSort('orders')} />
          </View>
        ) : null}
        {roster.loading && !roster.data ? <LoadingBlock t={t} /> : null}
        {roster.error ? <View style={{ padding: 24 }}><ErrorBlock message={roster.error} /></View> : null}
        {storeRows.map((store) => (
          <View key={store.businessId} style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 24, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: t.softBorderColor }}>
            <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: t.elevatedCardBg, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: t.textMuted, fontSize: 12, fontWeight: '600' }}>{store.name.slice(0, 2).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ color: t.textPrimary, fontSize: 14, fontWeight: '600', flexShrink: 1 }} numberOfLines={1}>{store.name}</Text>
                {!store.published ? (
                  <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: 'rgba(245,158,11,0.12)' }}>
                    <Text style={{ color: '#D97706', fontSize: 10, fontWeight: '600', letterSpacing: 0.6 }}>UNPUBLISHED</Text>
                  </View>
                ) : null}
              </View>
              <Text style={{ color: t.textFaint, fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                {store.slug ? `${store.slug}.fyll.store` : 'No address set'}{mid ? '' : ` · ${formatCount(store.orders)} orders`}
              </Text>
            </View>
            {mid ? (
              <>
                <View style={{ width: 240, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1 }}><Meter t={t} value={store.gmv} total={maxStoreGmv} /></View>
                  <Text style={{ width: 110, color: t.textPrimary, fontSize: 14, fontWeight: '600', textAlign: 'right' }}>{formatNairaFull(store.gmv)}</Text>
                </View>
                <Text style={{ width: 90, color: t.textSecondary, fontSize: 14, textAlign: 'right' }}>{formatCount(store.orders)}</Text>
              </>
            ) : (
              <Text style={{ color: t.textPrimary, fontSize: 14, fontWeight: '600' }}>{formatNaira(store.gmv)}</Text>
            )}
          </View>
        ))}
        {roster.data && storeRows.length === 0 ? (
          <Text style={{ color: t.textMuted, fontSize: 14, padding: 24 }}>{storeQuery ? 'No store matches that.' : 'No storefront sold in this period. Tap "Selling only" to see every store.'}</Text>
        ) : null}
      </Card>

      <Footnote t={t}>
        The top row counts every order in Fyll. Everything under "Storefront checkouts" counts only orders placed through a Fyll storefront.
      </Footnote>
    </View>
  );
}
