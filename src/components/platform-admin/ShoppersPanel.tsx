// console.fyll.app → Shoppers: Fyll shopper accounts across every store. Totals and per-store numbers only.
// Data: get_platform_console_shoppers(range_days) (Fyll Store repo, supabase/migrations/20261222170000_*), gated by platform_admins.
import React, { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { supabase } from '@/lib/supabase';
import {
  Card,
  CardTitle,
  DeltaPill,
  Donut,
  ErrorBlock,
  Footnote,
  Funnel,
  KpiTile,
  LegendRow,
  LoadingBlock,
  Meter,
  SectionHeader,
  SortHeader,
  StatRow,
  TrendChart,
  formatCount,
  pctOf,
  seriesColors,
  useConsoleRpc,
  type ConsoleTheme,
  type RangeDays,
} from './console-kit';
import { LiveNowCard, PointsCard, useLiveData } from './LiveNow';

export type ShoppersData = {
  ok: boolean;
  error?: string;
  rangeDays: number;
  company: { businesses: number; storesLive: number; sellingBusinesses: number; orders: number; prevOrders: number; orderValue: number; prevOrderValue: number };
  accounts: { total: number; newInWindow: number; newPrevWindow: number; activeInWindow: number; dailySignups: { date: string; count: number }[] };
  frontDoors: { website: number; storefront: number; fyll: number };
  buying: { buyers: number; buyersInWindow: number; repeatBuyers: number; multiStoreBuyers: number; avgStoresPerBuyer: number };
  stores: { businessId: string | null; name: string; slug: string | null; accountBuyers: number; buyers: number; signedUpHere: number }[];
  websites: { domain: string; signups: number }[];
  engagement: { follows: number; followers: number; savedItems: number; savers: number; reviews: number; reviewsInWindow: number; connections: number; connectedAccounts: number };
  rewards: { shopperRewardStores: number; followRewardStores: number; shopperIssued: number; shopperUsed: number; followIssued: number; followUsed: number };
};

export const loadShoppers = (range: RangeDays) => supabase.rpc('get_platform_console_shoppers' as never, { range_days: range } as never);

type SortKey = 'accountBuyers' | 'buyers' | 'share' | 'signedUpHere';

export function ShoppersPanel({ t }: { t: ConsoleTheme }) {
  const [range, setRange] = useState<RangeDays>(30);
  const { data, loading, error } = useConsoleRpc<ShoppersData>(loadShoppers, range);
  const live = useLiveData(range);
  const { width } = useWindowDimensions();
  const wide = width >= 1100;
  const mid = width >= 760;
  const c = seriesColors(t);

  const [sortKey, setSortKey] = useState<SortKey>('accountBuyers');
  const [query, setQuery] = useState('');
  const [chartMode, setChartMode] = useState<'total' | 'new'>('total');

  // Running total of accounts across the period: start from today's total minus the period's sign-ups.
  const growth = useMemo(() => {
    if (!data) return [];
    const days = data.accounts.dailySignups ?? [];
    let running = data.accounts.total - days.reduce((s, d) => s + d.count, 0);
    return days.map((d) => {
      running += d.count;
      return { date: d.date, value: running, bar: d.count };
    });
  }, [data]);

  const stores = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    const rows = data.stores
      .map((s) => ({ ...s, share: pctOf(s.accountBuyers, s.buyers) }))
      .filter((s) => !q || s.name.toLowerCase().includes(q) || (s.slug ?? '').includes(q));
    return rows.sort((a, b) => (b[sortKey] as number) - (a[sortKey] as number));
  }, [data, query, sortKey]);

  const header = (
    <SectionHeader
      t={t}
      title="Shoppers"
      subtitle="Fyll accounts across every store: how many, where they came from, and how they buy."
      range={range}
      onRange={setRange}
    />
  );

  if (!data) {
    return (
      <View style={{ gap: 24 }}>
        {header}
        {error ? <ErrorBlock message={error} /> : null}
        {loading ? <LoadingBlock t={t} /> : null}
      </View>
    );
  }

  const { accounts, frontDoors, buying, engagement, rewards } = data;
  const doorParts = [
    { label: 'Store websites', value: frontDoors.website, color: c.main },
    { label: 'Fyll storefronts', value: frontDoors.storefront, color: c.second },
    { label: 'Fyll directly', value: frontDoors.fyll, color: c.muted },
  ];
  const doorTotal = doorParts.reduce((s, p) => s + p.value, 0);
  const maxStoreBuyers = Math.max(1, ...data.stores.map((s) => s.accountBuyers));
  const newPerDay = accounts.newInWindow / Math.max(1, data.rangeDays);

  return (
    <View style={{ gap: 24, opacity: loading ? 0.6 : 1 }}>
      {header}
      {error ? <ErrorBlock message={error} /> : null}

      <LiveNowCard t={t} data={live.data} error={live.error} />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
        <KpiTile
          t={t}
          label="Shopper accounts"
          value={formatCount(accounts.total)}
          spark={growth.map((g) => g.value)}
          detail={`+${formatCount(accounts.newInWindow)} in the last ${data.rangeDays} days · ${newPerDay.toFixed(1)} a day`}
          footer={<DeltaPill t={t} current={accounts.newInWindow} previous={accounts.newPrevWindow} suffix="new vs period before" />}
        />
        <KpiTile
          t={t}
          label="Active"
          value={formatCount(accounts.activeInWindow)}
          detail={`Signed in during the last ${data.rangeDays} days`}
          footer={<View style={{ gap: 6 }}><Meter t={t} value={accounts.activeInWindow} total={accounts.total} /><Text style={{ color: t.textFaint, fontSize: 12 }}>{pctOf(accounts.activeInWindow, accounts.total)}% of all accounts</Text></View>}
        />
        <KpiTile
          t={t}
          label="Have bought"
          value={formatCount(buying.buyers)}
          detail={`${formatCount(buying.buyersInWindow)} bought in the last ${data.rangeDays} days`}
          footer={<View style={{ gap: 6 }}><Meter t={t} value={buying.buyers} total={accounts.total} /><Text style={{ color: t.textFaint, fontSize: 12 }}>{pctOf(buying.buyers, accounts.total)}% of accounts have ordered</Text></View>}
        />
        <KpiTile
          t={t}
          label="Buy again"
          value={`${pctOf(buying.repeatBuyers, buying.buyers)}%`}
          detail={`${formatCount(buying.repeatBuyers)} of ${formatCount(buying.buyers)} buyers have 2+ orders`}
          footer={<View style={{ gap: 6 }}><Meter t={t} value={buying.repeatBuyers} total={buying.buyers} color={c.second} /><Text style={{ color: t.textFaint, fontSize: 12 }}>{buying.avgStoresPerBuyer.toFixed(2)} stores per buyer on average</Text></View>}
        />
      </View>

      <Card t={t} style={{ gap: 20 }}>
        <CardTitle
          t={t}
          title={chartMode === 'total' ? 'Account growth' : 'New accounts per day'}
          subtitle={chartMode === 'total'
            ? `Total accounts each day, with daily sign-ups as bars. ${formatCount(accounts.newInWindow)} new in ${data.rangeDays} days.`
            : `Sign-ups each day over the last ${data.rangeDays} days.`}
          right={
            <View style={{ flexDirection: 'row', backgroundColor: t.controlBg, borderRadius: 999, padding: 3, borderWidth: 1, borderColor: t.borderColor }}>
              {(['total', 'new'] as const).map((m) => (
                <Pressable key={m} onPress={() => setChartMode(m)} style={{ paddingHorizontal: 12, height: 28, justifyContent: 'center', borderRadius: 999, backgroundColor: chartMode === m ? t.activeTabBg : 'transparent' }}>
                  <Text style={{ color: chartMode === m ? t.activeTabFg : t.textMuted, fontSize: 12, fontWeight: '600' }}>{m === 'total' ? 'Total' : 'New'}</Text>
                </Pressable>
              ))}
            </View>
          }
        />
        <TrendChart
          t={t}
          points={chartMode === 'total' ? growth : growth.map((g) => ({ date: g.date, value: g.bar ?? 0 }))}
          formatValue={(v) => formatCount(v)}
          zeroBased={chartMode !== 'total'}
          integer
          valueLabel={chartMode === 'total' ? 'accounts' : 'new'}
          barLabel={chartMode === 'total' ? 'new that day' : undefined}
          formatBar={(v) => `+${formatCount(v)}`}
        />
      </Card>

      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 16 }}>
        <Card t={t} style={{ flex: wide ? 1.15 : undefined, gap: 22 }}>
          <CardTitle t={t} title="From account to loyal buyer" subtitle="Every account, then how far each group has gone. All-time." />
          <Funnel
            t={t}
            steps={[
              { label: 'Accounts', value: accounts.total },
              { label: 'Have bought', value: buying.buyers },
              { label: 'Bought 2 or more times', value: buying.repeatBuyers },
              { label: 'Bought at 2 or more stores', value: buying.multiStoreBuyers },
            ]}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {[
              { label: 'Never bought', value: accounts.total - buying.buyers },
              { label: 'Single-store buyers', value: buying.buyers - buying.multiStoreBuyers },
              { label: 'Stores per buyer', value: buying.avgStoresPerBuyer.toFixed(2) },
            ].map((x) => (
              <View key={x.label} style={{ flex: 1, minWidth: 140, borderRadius: 16, backgroundColor: t.elevatedCardBg, padding: 14 }}>
                <Text style={{ color: t.textPrimary, fontSize: 20, fontWeight: '600' }}>{typeof x.value === 'number' ? formatCount(x.value) : x.value}</Text>
                <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 4 }}>{x.label}</Text>
              </View>
            ))}
          </View>
        </Card>

        <Card t={t} style={{ flex: wide ? 1 : undefined, gap: 18 }}>
          <CardTitle t={t} title="Front doors" subtitle="Where each account was first made." />
          <View style={{ flexDirection: mid ? 'row' : 'column', alignItems: 'center', gap: 24 }}>
            <Donut t={t} parts={doorParts} centerLabel="accounts" />
            <View style={{ flex: 1, alignSelf: 'stretch' }}>
              {doorParts.map((p, i) => (
                <LegendRow key={p.label} t={t} first={i === 0} color={p.color} label={p.label} value={formatCount(p.value)} share={`${pctOf(p.value, doorTotal)}%`} />
              ))}
              {data.websites.length > 0 ? (
                <View style={{ marginTop: 10, paddingLeft: 20, gap: 4 }}>
                  {data.websites.map((w) => (
                    <View key={w.domain} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ color: t.textFaint, fontSize: 12 }}>{w.domain}</Text>
                      <Text style={{ color: t.textMuted, fontSize: 12 }}>{formatCount(w.signups)}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          </View>
          <Footnote t={t}>
            Store websites are WooCommerce sites on Fyll Checkout (account.fyll.store). Fyll directly covers fyll.store, Shopper,
            and older accounts that never recorded where they started.
          </Footnote>
        </Card>
      </View>

      <Card t={t} padded={false}>
        <View style={{ padding: 24, paddingBottom: 16, gap: 16 }}>
          <CardTitle
            t={t}
            title="Stores account holders buy from"
            subtitle="Every order in Fyll (storefront, Ops and WooCommerce) matched to an account by email. Tap a column to sort."
            right={
              <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: t.controlBg, borderRadius: 12, borderWidth: 1, borderColor: t.borderColor, paddingHorizontal: 12, height: 38, width: mid ? 220 : 150 }}>
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Find a store"
                  placeholderTextColor={t.textFaint}
                  style={{ flex: 1, color: t.textPrimary, fontSize: 13, outlineStyle: 'none' } as object}
                />
              </View>
            }
          />
        </View>
        {mid ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingVertical: 10, gap: 16, borderTopWidth: 1, borderBottomWidth: 1, borderColor: t.softBorderColor, backgroundColor: t.elevatedCardBg }}>
            <Text style={{ flex: 1, color: t.textFaint, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase' }}>Store</Text>
            <SortHeader t={t} width={170} label="Account buyers" active={sortKey === 'accountBuyers'} onPress={() => setSortKey('accountBuyers')} align="left" />
            <SortHeader t={t} width={96} label="All buyers" active={sortKey === 'buyers'} onPress={() => setSortKey('buyers')} />
            <SortHeader t={t} width={150} label="With an account" active={sortKey === 'share'} onPress={() => setSortKey('share')} align="left" />
            <SortHeader t={t} width={110} label="Signed up there" active={sortKey === 'signedUpHere'} onPress={() => setSortKey('signedUpHere')} />
          </View>
        ) : null}
        {stores.length === 0 ? (
          <Text style={{ color: t.textMuted, fontSize: 14, padding: 24 }}>{query ? 'No store matches that.' : 'No account holder has bought yet.'}</Text>
        ) : (
          stores.map((s, i) => (
            <View
              key={s.businessId ?? `store-${i}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 24, paddingVertical: 14, borderTopWidth: i === 0 || mid ? 0 : 1, borderBottomWidth: mid ? 1 : 0, borderColor: t.softBorderColor }}
            >
              <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: t.elevatedCardBg, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: t.textMuted, fontSize: 12, fontWeight: '600' }}>{s.name.slice(0, 2).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: t.textPrimary, fontSize: 14, fontWeight: '600' }} numberOfLines={1}>{s.name}</Text>
                <Text style={{ color: t.textFaint, fontSize: 12, marginTop: 2 }} numberOfLines={2}>
                  {mid
                    ? s.slug ? `${s.slug}.fyll.store` : 'No storefront'
                    : `${formatCount(s.buyers)} buyers · ${s.share}% with an account · ${formatCount(s.signedUpHere)} signed up there`}
                </Text>
              </View>
              {mid ? (
                <>
                  <View style={{ width: 170, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ flex: 1 }}><Meter t={t} value={s.accountBuyers} total={maxStoreBuyers} /></View>
                    <Text style={{ width: 44, color: t.textPrimary, fontSize: 14, fontWeight: '600', textAlign: 'right' }}>{formatCount(s.accountBuyers)}</Text>
                  </View>
                  <Text style={{ width: 96, color: t.textSecondary, fontSize: 14, textAlign: 'right' }}>{formatCount(s.buyers)}</Text>
                  <View style={{ width: 150, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ flex: 1 }}><Meter t={t} value={s.share} total={100} color={c.second} /></View>
                    <Text style={{ width: 40, color: t.textSecondary, fontSize: 14, textAlign: 'right' }}>{s.share}%</Text>
                  </View>
                  <Text style={{ width: 110, color: t.textSecondary, fontSize: 14, textAlign: 'right' }}>{formatCount(s.signedUpHere)}</Text>
                </>
              ) : (
                <Text style={{ color: t.textPrimary, fontSize: 15, fontWeight: '600' }}>{formatCount(s.accountBuyers)}</Text>
              )}
            </View>
          ))
        )}
      </Card>

      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 16 }}>
        <Card t={t} style={{ flex: wide ? 1 : undefined, gap: 16 }}>
          <CardTitle t={t} title="What shoppers do" subtitle="All-time, across every store." />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {[
              { label: 'Store follows', value: engagement.follows, sub: `${formatCount(engagement.followers)} people follow a store` },
              { label: 'Reviews written', value: engagement.reviews, sub: `${formatCount(engagement.reviewsInWindow)} in the last ${data.rangeDays} days` },
              { label: 'Connected stores', value: engagement.connections, sub: `${formatCount(engagement.connectedAccounts)} accounts linked a store` },
              { label: 'Saved items', value: engagement.savedItems, sub: `${formatCount(engagement.savers)} accounts saved something` },
            ].map((x) => (
              <View key={x.label} style={{ flexGrow: 1, flexBasis: mid ? '45%' : '100%', borderRadius: 16, backgroundColor: t.elevatedCardBg, padding: 16, gap: 4 }}>
                <Text style={{ color: t.textFaint, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase' }}>{x.label}</Text>
                <Text style={{ color: t.textPrimary, fontSize: 24, fontWeight: '600', marginTop: 4 }}>{formatCount(x.value)}</Text>
                <Text style={{ color: t.textMuted, fontSize: 12 }}>{x.sub}</Text>
              </View>
            ))}
          </View>
        </Card>

        <Card t={t} style={{ flex: wide ? 1 : undefined, gap: 8 }}>
          <CardTitle t={t} title="Rewards" subtitle="Discounts stores pay for, given to shoppers." />
          {[
            { name: 'Shopper reward', note: '₦1,000 off the next order', stores: rewards.shopperRewardStores, given: rewards.shopperIssued, used: rewards.shopperUsed },
            { name: 'Follow reward', note: 'Follow a store, get money off', stores: rewards.followRewardStores, given: rewards.followIssued, used: rewards.followUsed },
          ].map((r, i) => (
            <View key={r.name} style={{ paddingVertical: 14, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.softBorderColor, gap: 10 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <Text style={{ color: t.textPrimary, fontSize: 15, fontWeight: '600' }}>{r.name}</Text>
                <Text style={{ color: t.textMuted, fontSize: 13 }}>On at {formatCount(r.stores)} store{r.stores === 1 ? '' : 's'}</Text>
              </View>
              <Text style={{ color: t.textFaint, fontSize: 12 }}>{r.note}</Text>
              <Meter t={t} value={r.used} total={r.given} color={c.good} />
              <Text style={{ color: t.textMuted, fontSize: 12 }}>
                {formatCount(r.given)} given · {formatCount(r.used)} used{r.given > 0 ? ` (${pctOf(r.used, r.given)}%)` : ''}
              </Text>
            </View>
          ))}
          <StatRow t={t} label="Stores live on Fyll" value={formatCount(data.company.storesLive)} hint={`${formatCount(data.company.businesses)} businesses in total`} />
        </Card>

        <View style={{ flex: wide ? 1 : undefined }}>
          <PointsCard t={t} data={live.data} rangeDays={data.rangeDays} />
        </View>
      </View>

      <Footnote t={t}>
        Totals and per-store numbers only: no names, emails, phone numbers, addresses or lists of shoppers. "Active" means the account
        signed in during the period. "Bought" means any order in Fyll whose email matches the account.
      </Footnote>
    </View>
  );
}
