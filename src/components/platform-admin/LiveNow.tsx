// console.fyll.app → Shoppers: live storefront activity and store points. Polls get_platform_console_live every 30s.
// Counts and store names only; the feed never says who.
import React, { useEffect, useState } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { ChevronRight, Monitor, Smartphone } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { Card, CardTitle, ErrorBlock, Footnote, Meter, StatRow, formatCount, formatNairaFull, pctOf, seriesColors, useConsoleRpc, type ConsoleTheme, type RangeDays } from './console-kit';

export type LiveStoreToday = {
  name: string; slug: string | null; visitors: number; visitorsNow: number; visitorsHour: number;
  views: number; carts: number; checkouts: number; mobile: number; lastAt: string;
};
export type LiveJourney = {
  store: string; device: string | null; pages: number; views: number; carts: number; checkouts: number; startedAt: string; lastAt: string;
};
export type LiveHour = { hour: number; visitors: number; carts: number; checkouts: number };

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
    ordersToday?: number;
    storefrontOrdersToday?: number;
    stores: { name: string; slug: string | null; visitors: number; events: number; carts: number; checkouts: number }[];
    feed: { type: string; store: string; device: string | null; at: string }[];
    storesToday?: LiveStoreToday[];
    hourly?: LiveHour[];
    journeys?: LiveJourney[];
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

const ago = (iso: string) => {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
};

const hourLabel = (hour: number) => {
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h}${hour < 12 ? 'am' : 'pm'}`;
};

const plural = (n: number, one: string, many = `${one}s`) => `${formatCount(n)} ${n === 1 ? one : many}`;

function PulseDot({ color, on, size = 9 }: { color: string; on: boolean; size?: number }) {
  const [bright, setBright] = useState(true);
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setBright((b) => !b), 900);
    return () => clearInterval(id);
  }, [on]);
  return <View style={{ width: size, height: size, borderRadius: size, backgroundColor: color, opacity: on ? (bright ? 1 : 0.35) : 0.4 }} />;
}

/** The first thing on the card: how many people are on a storefront this minute, or when the last one was. */
function RightNow({ t, l, lastJourney }: { t: ConsoleTheme; l: LiveData['live']; lastJourney: LiveJourney | null }) {
  const c = seriesColors(t);
  const busy = l.visitorsNow + l.signedInNow > 0;
  return (
    <View style={{ borderRadius: 18, backgroundColor: t.elevatedCardBg, padding: 18, gap: 14, justifyContent: 'space-between' }}>
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <PulseDot color={busy ? c.good : t.textFaint} on={busy} />
          <Text style={{ color: t.textFaint, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase' }}>On storefronts now</Text>
        </View>
        <Text style={{ color: busy ? t.textPrimary : t.textMuted, fontSize: 44, fontWeight: '600', lineHeight: 50 }}>{formatCount(l.visitorsNow)}</Text>
        <Text style={{ color: t.textMuted, fontSize: 13 }}>
          {busy
            ? `${plural(l.visitorsHour, 'visitor')} in the last hour`
            : lastJourney
              ? `Quiet. Last visit ${ago(lastJourney.lastAt)} at ${lastJourney.store}.`
              : 'Quiet. No visits in the last day.'}
        </Text>
      </View>
      <View style={{ gap: 0 }}>
        {[
          { label: 'Signed in to Fyll now', value: l.signedInNow },
          { label: 'Signed in, last hour', value: l.signedInHour },
          { label: 'Visitors, last hour', value: l.visitorsHour },
        ].map((x, i) => (
          <View key={x.label} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderTopWidth: 1, borderTopColor: t.softBorderColor }}>
            <Text style={{ color: t.textMuted, fontSize: 13 }}>{x.label}</Text>
            <Text style={{ color: x.value > 0 ? t.textPrimary : t.textFaint, fontSize: 13, fontWeight: '600' }}>{formatCount(x.value)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Visitors per hour since midnight, Lagos time. Hours still to come are drawn as empty slots. */
function TodayByHour({ t, l, nowHour }: { t: ConsoleTheme; l: LiveData['live']; nowHour: number }) {
  const c = seriesColors(t);
  const [hover, setHover] = useState<number | null>(null);
  const hourly = l.hourly ?? [];
  const byHour = new Map(hourly.map((h) => [h.hour, h]));
  const max = Math.max(1, ...hourly.map((h) => h.visitors));
  const peak = hourly.reduce<LiveHour | null>((best, h) => (h.visitors > 0 && (!best || h.visitors > best.visitors) ? h : best), null);
  const focus = hover !== null ? byHour.get(hover) ?? { hour: hover, visitors: 0, carts: 0, checkouts: 0 } : null;
  const chartHeight = 120;

  return (
    <View style={{ flex: 1, borderRadius: 18, backgroundColor: t.elevatedCardBg, padding: 18, gap: 14, minWidth: 0 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <View style={{ gap: 4 }}>
          <Text style={{ color: t.textFaint, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase' }}>Today by hour</Text>
          <Text style={{ color: t.textPrimary, fontSize: 20, fontWeight: '600' }}>
            {plural(l.visitorsToday, 'visitor')}
            <Text style={{ color: t.textMuted, fontSize: 13, fontWeight: '400' }}>
              {l.mobileShareToday === null ? '' : `  ·  ${l.mobileShareToday}% on phones`}
              {peak ? `  ·  busiest ${hourLabel(peak.hour)}` : ''}
            </Text>
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: c.second }} />
            <Text style={{ color: t.textMuted, fontSize: 12 }}>Visitors</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.main }} />
            <Text style={{ color: t.textMuted, fontSize: 12 }}>Cart or checkout</Text>
          </View>
        </View>
      </View>

      {hourly.length === 0 ? (
        <Text style={{ color: t.textFaint, fontSize: 13 }}>The hourly view appears once the console's live data is updated.</Text>
      ) : (
        <View>
          <View style={{ height: chartHeight + 14, flexDirection: 'row', alignItems: 'flex-end', gap: 3 }}>
            {Array.from({ length: 24 }, (_, hour) => {
              const h = byHour.get(hour);
              const future = hour > nowHour;
              const isNow = hour === nowHour;
              const value = h?.visitors ?? 0;
              const barH = value > 0 ? Math.max(6, Math.round((value / max) * chartHeight)) : 2;
              const hot = (h?.carts ?? 0) + (h?.checkouts ?? 0) > 0;
              const dim = hover !== null && hover !== hour;
              return (
                <Pressable
                  key={hour}
                  onHoverIn={() => setHover(hour)}
                  onHoverOut={() => setHover((cur) => (cur === hour ? null : cur))}
                  onPress={() => setHover((cur) => (cur === hour ? null : hour))}
                  style={{ flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center', gap: 4 }}
                >
                  {hot ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.main }} /> : null}
                  <View
                    style={{
                      width: '100%',
                      maxWidth: 22,
                      height: future ? chartHeight * 0.18 : barH,
                      borderRadius: 5,
                      backgroundColor: future ? 'transparent' : value > 0 ? c.second : t.softBorderColor,
                      borderWidth: future || isNow ? 1 : 0,
                      borderStyle: future ? 'dashed' : 'solid',
                      borderColor: future ? t.softBorderColor : t.textMuted,
                      opacity: dim ? 0.4 : 1,
                    }}
                  />
                </Pressable>
              );
            })}
          </View>
          <View style={{ flexDirection: 'row', gap: 3, marginTop: 8 }}>
            {Array.from({ length: 24 }, (_, hour) => (
              <View key={hour} style={{ flex: 1, alignItems: 'center', overflow: 'visible' }}>
                {hour % 6 === 0 || hour === nowHour ? (
                  <Text numberOfLines={1} style={{ position: 'absolute', width: 40, textAlign: 'center', color: hour === nowHour ? t.textSecondary : t.textFaint, fontSize: 11, fontWeight: hour === nowHour ? '600' : '400' }}>
                    {hour === nowHour ? 'now' : hourLabel(hour)}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
          <View style={{ height: 14 }} />
        </View>
      )}

      <Text style={{ color: focus ? t.textSecondary : t.textFaint, fontSize: 12, minHeight: 16 }}>
        {focus
          ? `${hourLabel(focus.hour)} to ${hourLabel((focus.hour + 1) % 24)}: ${focus.hour > nowHour ? 'still to come' : `${plural(focus.visitors, 'visitor')} · ${plural(focus.carts, 'cart')} · ${plural(focus.checkouts, 'checkout')}`}`
          : 'Point at an hour to see its numbers. The outlined bar is this hour.'}
      </Text>
    </View>
  );
}

/** Today's path from a visit to an order, across every storefront. */
function TodayFunnel({ t, l }: { t: ConsoleTheme; l: LiveData['live'] }) {
  const c = seriesColors(t);
  const steps = [
    { label: 'Visited', value: l.visitorsToday },
    { label: 'Added to cart', value: l.cartsToday },
    { label: 'Started checkout', value: l.checkoutsToday },
    ...(l.storefrontOrdersToday === undefined ? [] : [{ label: 'Storefront orders', value: l.storefrontOrdersToday }]),
  ];
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
        <Text style={{ color: t.textSecondary, fontSize: 14, fontWeight: '600' }}>Today, visit to order</Text>
        <Text style={{ color: t.textFaint, fontSize: 12 }}>
          {plural(l.signedInToday, 'shopper')} signed in to Fyll today
          {l.ordersToday === undefined ? '' : `  ·  ${plural(l.ordersToday, 'order')} on every channel`}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {steps.map((s, i) => {
          const prev = i === 0 ? null : steps[i - 1].value;
          const rate = prev === null ? null : prev > 0 ? pctOf(s.value, prev) : null;
          const share = pctOf(s.value, steps[0].value);
          return (
            <View key={s.label} style={{ flexGrow: 1, flexBasis: 130, borderRadius: 14, borderWidth: 1, borderColor: t.softBorderColor, padding: 14, gap: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <Text style={{ color: t.textMuted, fontSize: 12 }}>{s.label}</Text>
                {rate !== null ? <Text style={{ color: t.textFaint, fontSize: 11 }}>{rate}% of previous</Text> : null}
              </View>
              <Text style={{ color: s.value > 0 ? t.textPrimary : t.textFaint, fontSize: 22, fontWeight: '600' }}>{formatCount(s.value)}</Text>
              <View style={{ height: 4, borderRadius: 2, backgroundColor: t.softBorderColor, overflow: 'hidden' }}>
                <View style={{ width: `${i === 0 ? (s.value > 0 ? 100 : 0) : Math.max(s.value > 0 ? 3 : 0, share)}%`, height: '100%', backgroundColor: i === 0 ? c.second : c.main }} />
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function StoresToday({ t, stores }: { t: ConsoleTheme; stores: LiveStoreToday[] }) {
  const c = seriesColors(t);
  const max = Math.max(1, ...stores.map((s) => s.visitors));
  return (
    <View style={{ flex: 1, gap: 4, minWidth: 0 }}>
      <Text style={{ color: t.textSecondary, fontSize: 14, fontWeight: '600', marginBottom: 4 }}>Stores visited today</Text>
      {stores.length === 0 ? (
        <Text style={{ color: t.textFaint, fontSize: 13, paddingVertical: 8 }}>No storefront visits yet today.</Text>
      ) : (
        stores.map((s, i) => (
          <View key={`${s.name}-${i}`} style={{ gap: 7, paddingVertical: 11, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.softBorderColor }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ color: t.textPrimary, fontSize: 14, fontWeight: '600', flexShrink: 1 }} numberOfLines={1}>{s.name}</Text>
              {s.visitorsNow > 0 ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 7, height: 20, borderRadius: 999, backgroundColor: 'rgba(34,197,94,0.14)' }}>
                  <PulseDot color={c.good} on size={6} />
                  <Text style={{ color: c.good, fontSize: 11, fontWeight: '600' }}>{formatCount(s.visitorsNow)} live</Text>
                </View>
              ) : null}
              <View style={{ flex: 1 }} />
              <Text style={{ color: t.textPrimary, fontSize: 14, fontWeight: '600' }}>{formatCount(s.visitors)}</Text>
            </View>
            <Meter t={t} value={s.visitors} total={max} color={c.second} />
            <Text style={{ color: t.textFaint, fontSize: 12 }} numberOfLines={1}>
              {plural(s.views, 'product view')} · {plural(s.carts, 'cart')} · {plural(s.checkouts, 'checkout')} · {pctOf(s.mobile, s.visitors)}% phone · last {ago(s.lastAt)}
            </Text>
          </View>
        ))
      )}
    </View>
  );
}

function JourneyStep({ t, label, strong }: { t: ConsoleTheme; label: string; strong?: boolean }) {
  const c = seriesColors(t);
  return (
    <View style={{ paddingHorizontal: 8, height: 22, borderRadius: 999, justifyContent: 'center', backgroundColor: strong ? c.mainSoft : t.controlBg }}>
      <Text style={{ color: strong ? c.main : t.textMuted, fontSize: 11, fontWeight: '600' }}>{label}</Text>
    </View>
  );
}

const visitLength = (j: LiveJourney) => {
  const mins = Math.round((new Date(j.lastAt).getTime() - new Date(j.startedAt).getTime()) / 60000);
  return mins < 1 ? null : mins < 60 ? `${mins} min visit` : `${Math.round(mins / 60)}h visit`;
};

/** One row per visit: where, on what, and how far they got. Never who. */
function Journeys({ t, journeys }: { t: ConsoleTheme; journeys: LiveJourney[] }) {
  const c = seriesColors(t);
  return (
    <View style={{ flex: 1.25, gap: 4, minWidth: 0 }}>
      <Text style={{ color: t.textSecondary, fontSize: 14, fontWeight: '600', marginBottom: 4 }}>Latest visits · last 24 hours</Text>
      {journeys.length === 0 ? (
        <Text style={{ color: t.textFaint, fontSize: 13, paddingVertical: 8 }}>No visits in the last day.</Text>
      ) : (
        journeys.slice(0, 8).map((j, i) => {
          const steps: { label: string; strong?: boolean }[] = [];
          if (j.pages > 0) steps.push({ label: j.pages === 1 ? 'Opened the store' : `${j.pages} pages` });
          if (j.views > 0) steps.push({ label: j.views === 1 ? 'Viewed a product' : `Viewed ${j.views} products` });
          if (j.carts > 0) steps.push({ label: 'Added to cart', strong: true });
          if (j.checkouts > 0) steps.push({ label: 'Started checkout', strong: true });
          const hot = j.carts + j.checkouts > 0;
          const Device = j.device === 'mobile' ? Smartphone : Monitor;
          const length = visitLength(j);
          return (
            <View key={`${j.lastAt}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.softBorderColor }}>
              <View style={{ width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: hot ? c.mainSoft : t.controlBg }}>
                <Device size={15} color={hot ? c.main : t.iconMuted} strokeWidth={2} />
              </View>
              <View style={{ flex: 1, gap: 5, minWidth: 0 }}>
                <Text style={{ color: t.textPrimary, fontSize: 13, fontWeight: '600' }} numberOfLines={1}>{j.store}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}>
                  {steps.map((s, k) => (
                    <React.Fragment key={s.label}>
                      {k > 0 ? <ChevronRight size={12} color={t.textFaint} /> : null}
                      <JourneyStep t={t} label={s.label} strong={s.strong} />
                    </React.Fragment>
                  ))}
                </View>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 3 }}>
                <Text style={{ color: t.textSecondary, fontSize: 12 }}>{ago(j.lastAt)}</Text>
                {length ? <Text style={{ color: t.textFaint, fontSize: 11 }}>{length}</Text> : null}
              </View>
            </View>
          );
        })
      )}
    </View>
  );
}

const lagosHour = () => Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Africa/Lagos' }).format(new Date()));

export function LiveNowCard({ t, data, error }: { t: ConsoleTheme; data: LiveData | null; error: string }) {
  const c = seriesColors(t);
  const { width } = useWindowDimensions();
  const wide = width >= 1100;
  if (!data) return error ? <ErrorBlock message={error} /> : null;
  const l = data.live;
  const busy = l.visitorsNow + l.signedInNow > 0;
  const journeys = l.journeys ?? [];
  const storesToday = l.storesToday ?? l.stores.map((s) => ({ ...s, visitorsNow: 0, visitorsHour: s.visitors, views: s.events, mobile: 0, lastAt: data.asOf }));

  return (
    <Card t={t} style={{ gap: 22 }}>
      <CardTitle
        t={t}
        title="Live now"
        subtitle="Every Fyll storefront. Updates every 30 seconds."
        right={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 30, borderRadius: 999, borderWidth: 1, borderColor: busy ? 'rgba(34,197,94,0.4)' : t.borderColor }}>
            <PulseDot color={busy ? c.good : t.textFaint} on={busy} />
            <Text style={{ color: busy ? c.good : t.textMuted, fontSize: 12, fontWeight: '600' }}>
              {busy ? 'Shoppers active' : 'Quiet right now'} · {new Date(data.asOf).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Lagos' })}
            </Text>
          </View>
        }
      />
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 12 }}>
        <View style={{ width: wide ? 300 : undefined }}>
          <RightNow t={t} l={l} lastJourney={journeys[0] ?? null} />
        </View>
        <TodayByHour t={t} l={l} nowHour={lagosHour()} />
      </View>
      <TodayFunnel t={t} l={l} />
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 32 : 20 }}>
        <StoresToday t={t} stores={storesToday} />
        <Journeys t={t} journeys={journeys} />
      </View>
      <Footnote t={t}>
        Visitors are storefront sessions, guests included; "signed in" counts Fyll accounts. "Now" is the last 15 minutes and "today" starts at midnight, Lagos time. No shopper is ever named.
      </Footnote>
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
