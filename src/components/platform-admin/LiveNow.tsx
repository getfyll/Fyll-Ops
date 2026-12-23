// console.fyll.app → Shoppers: live storefront activity and store points. Polls get_platform_console_live every 30s.
// Counts and store names only; the feed never says who.
import React, { useEffect, useState } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { supabase } from '@/lib/supabase';
import { Card, CardTitle, ErrorBlock, Meter, StatRow, formatCount, formatNairaFull, seriesColors, useConsoleRpc, type ConsoleTheme, type RangeDays } from './console-kit';

export type LiveData = {
  ok: boolean;
  error?: string;
  asOf: string;
  live: {
    signedInNow: number;
    signedInHour: number;
    signedInToday: number;
    visitorsNow: number;
    visitorsHour: number;
    visitorsToday: number;
    cartsToday: number;
    checkoutsToday: number;
    mobileShareToday: number | null;
    stores: { name: string; slug: string | null; visitors: number; events: number; carts: number; checkouts: number }[];
    feed: { type: string; store: string; device: string | null; at: string }[];
  };
  points: {
    storesWithPoints: number;
    holders: number;
    pointsHeld: number;
    redemptions: number;
    redemptionsInWindow: number;
    pointsRedeemed: number;
    discountGiven: number;
    stores: { name: string; holders: number; pointsHeld: number; redemptions: number }[];
  };
};

const loadLive = (range: RangeDays) => supabase.rpc('get_platform_console_live' as never, { range_days: range } as never);

/** Live data for the Shoppers tab, refreshed every 30 seconds. */
export function useLiveData(range: RangeDays) {
  const state = useConsoleRpc<LiveData>(loadLive, range);
  const { reload } = state;
  useEffect(() => {
    const id = setInterval(reload, 30_000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return state;
}

const EVENT_LABEL: Record<string, string> = {
  page_view: 'opened a page at',
  product_view: 'viewed a product at',
  add_to_cart: 'added to cart at',
  checkout_started: 'started checkout at',
  order_placed: 'placed an order at',
  search: 'searched at',
};

const ago = (iso: string) => {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
};

function PulseDot({ color, on }: { color: string; on: boolean }) {
  const [bright, setBright] = useState(true);
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setBright((b) => !b), 900);
    return () => clearInterval(id);
  }, [on]);
  return <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: color, opacity: on ? (bright ? 1 : 0.35) : 0.35 }} />;
}

export function LiveNowCard({ t, data, error }: { t: ConsoleTheme; data: LiveData | null; error: string }) {
  const c = seriesColors(t);
  const { width } = useWindowDimensions();
  const wide = width >= 1100;
  if (!data) return error ? <ErrorBlock message={error} /> : null;
  const l = data.live;
  const anyoneNow = l.visitorsNow + l.signedInNow > 0;

  const tiles = [
    { label: 'On storefronts now', value: l.visitorsNow, sub: `${formatCount(l.visitorsHour)} in the last hour` },
    { label: 'Signed in now', value: l.signedInNow, sub: `${formatCount(l.signedInHour)} in the last hour` },
    { label: 'Visitors today', value: l.visitorsToday, sub: l.mobileShareToday === null ? 'Lagos time' : `${l.mobileShareToday}% on phones` },
    { label: 'Shoppers today', value: l.signedInToday, sub: 'Signed in to a Fyll account' },
    { label: 'Carts today', value: l.cartsToday, sub: `${formatCount(l.checkoutsToday)} started checkout` },
  ];

  return (
    <Card t={t} style={{ gap: 20 }}>
      <CardTitle
        t={t}
        title="Live now"
        subtitle={`Storefront visitors include guests; "signed in" counts Fyll accounts. "Now" means the last 15 minutes. Updates every 30 seconds.`}
        right={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 30, borderRadius: 999, borderWidth: 1, borderColor: t.borderColor }}>
            <PulseDot color={anyoneNow ? c.good : t.textFaint} on={anyoneNow} />
            <Text style={{ color: t.textMuted, fontSize: 12, fontWeight: '600' }}>
              {anyoneNow ? 'Shoppers active' : 'Quiet right now'} · {new Date(data.asOf).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' })}
            </Text>
          </View>
        }
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {tiles.map((x) => (
          <View key={x.label} style={{ flexGrow: 1, flexBasis: wide ? 0 : 150, minWidth: 140, borderRadius: 16, backgroundColor: t.elevatedCardBg, padding: 16, gap: 4 }}>
            <Text style={{ color: t.textFaint, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase' }}>{x.label}</Text>
            <Text style={{ color: t.textPrimary, fontSize: 26, fontWeight: '600', marginTop: 4 }}>{formatCount(x.value)}</Text>
            <Text style={{ color: t.textMuted, fontSize: 12 }}>{x.sub}</Text>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 16 }}>
        <View style={{ flex: wide ? 1 : undefined, gap: 6 }}>
          <Text style={{ color: t.textSecondary, fontSize: 14, fontWeight: '600' }}>Stores being visited · last hour</Text>
          {l.stores.length === 0 ? (
            <Text style={{ color: t.textFaint, fontSize: 13, paddingVertical: 8 }}>No storefront visits in the last hour.</Text>
          ) : (
            l.stores.map((s, i) => (
              <StatRow key={`${s.name}-${i}`} t={t} first={i === 0} label={s.name} hint={`${formatCount(s.events)} actions · ${formatCount(s.carts)} carts · ${formatCount(s.checkouts)} checkouts`} value={`${formatCount(s.visitors)} visitor${s.visitors === 1 ? '' : 's'}`} />
            ))
          )}
        </View>
        <View style={{ flex: wide ? 1.2 : undefined, gap: 6 }}>
          <Text style={{ color: t.textSecondary, fontSize: 14, fontWeight: '600' }}>Latest activity</Text>
          {l.feed.length === 0 ? (
            <Text style={{ color: t.textFaint, fontSize: 13, paddingVertical: 8 }}>Nothing yet today.</Text>
          ) : (
            l.feed.slice(0, 8).map((f, i) => {
              const strong = f.type === 'checkout_started' || f.type === 'add_to_cart' || f.type === 'order_placed';
              return (
                <View key={`${f.at}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.softBorderColor }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: strong ? c.main : t.textFaint }} />
                  <Text style={{ flex: 1, color: t.textSecondary, fontSize: 13 }} numberOfLines={1}>
                    Someone {EVENT_LABEL[f.type] ?? `did "${f.type}" at`} <Text style={{ color: t.textPrimary, fontWeight: '600' }}>{f.store}</Text>
                    {f.device ? <Text style={{ color: t.textFaint }}> · {f.device}</Text> : null}
                  </Text>
                  <Text style={{ color: t.textFaint, fontSize: 12 }}>{ago(f.at)}</Text>
                </View>
              );
            })
          )}
        </View>
      </View>
    </Card>
  );
}

export function PointsCard({ t, data, rangeDays }: { t: ConsoleTheme; data: LiveData | null; rangeDays: number }) {
  const c = seriesColors(t);
  if (!data) return null;
  const p = data.points;
  const maxHeld = Math.max(1, ...p.stores.map((s) => s.pointsHeld));
  return (
    <Card t={t} style={{ gap: 8 }}>
      <CardTitle t={t} title="Points" subtitle="Loyalty points shoppers earn at stores that turned points on." />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 }}>
        {[
          { label: 'Points held', value: formatCount(p.pointsHeld), sub: `by ${formatCount(p.holders)} shopper${p.holders === 1 ? '' : 's'}` },
          { label: 'Redeemed', value: formatCount(p.redemptions), sub: `${formatCount(p.redemptionsInWindow)} in the last ${rangeDays} days` },
          { label: 'Discount given', value: formatNairaFull(p.discountGiven), sub: `${formatCount(p.pointsRedeemed)} points used` },
        ].map((x) => (
          <View key={x.label} style={{ flexGrow: 1, flexBasis: 140, borderRadius: 16, backgroundColor: t.elevatedCardBg, padding: 14, gap: 3 }}>
            <Text style={{ color: t.textFaint, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase' }}>{x.label}</Text>
            <Text style={{ color: t.textPrimary, fontSize: 20, fontWeight: '600', marginTop: 2 }}>{x.value}</Text>
            <Text style={{ color: t.textMuted, fontSize: 12 }}>{x.sub}</Text>
          </View>
        ))}
      </View>
      <StatRow t={t} first label="Stores with points on" value={formatCount(p.storesWithPoints)} />
      {p.stores.map((s, i) => (
        <View key={`${s.name}-${i}`} style={{ gap: 6, paddingVertical: 10, borderTopWidth: 1, borderTopColor: t.softBorderColor }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: t.textSecondary, fontSize: 14 }}>{s.name}</Text>
            <Text style={{ color: t.textPrimary, fontSize: 14, fontWeight: '600' }}>{formatCount(s.pointsHeld)} pts</Text>
          </View>
          <Meter t={t} value={s.pointsHeld} total={maxHeld} color={c.third} />
          <Text style={{ color: t.textFaint, fontSize: 12 }}>{formatCount(s.holders)} holders · {formatCount(s.redemptions)} redemptions</Text>
        </View>
      ))}
    </Card>
  );
}
