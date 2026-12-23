// console.fyll.app → Onboarding: how far every business has got with Fyll and where each one is stuck.
// Data: get_platform_console_onboarding() (Fyll Store repo, supabase/migrations/20261223190000_*), gated by platform_admins.
// Steps follow the app's "Finish setting up" checklist; free Fyll Lite has its own shorter list.
import React, { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Check } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import {
  Card,
  CardTitle,
  ErrorBlock,
  Footnote,
  KpiTile,
  LoadingBlock,
  SectionHeader,
  SortHeader,
  formatCount,
  pctOf,
  seriesColors,
  useConsoleRpc,
  type ConsoleTheme,
} from './console-kit';

type Stage = 'just_joined' | 'setting_up' | 'first_sale' | 'selling' | 'gone_quiet' | 'disabled';
type Step = { key: string; label: string; done: boolean };
type BusinessRow = {
  id: string;
  name: string;
  createdAt: string;
  plan: 'ops' | 'lite' | 'disabled';
  invited: boolean;
  stage: Stage;
  done: number;
  of: number;
  nextStep: string | null;
  checklist: Step[];
  welcomeFinished: boolean;
  products: number;
  orders: number;
  orders30: number;
  bills: number;
  team: number;
  firstOrderAt: string | null;
  lastOrderAt: string | null;
  lastSeenAt: string | null;
  daysToFirstOrder: number | null;
};
export type OnboardingData = {
  ok: boolean;
  error?: string;
  asOf: string;
  total: number;
  stages: Partial<Record<Stage, number>>;
  steps: { key: string; label: string; done: number; of: number }[];
  welcomeFinished: number;
  businesses: BusinessRow[];
};

const loadOnboarding = () => supabase.rpc('get_platform_console_onboarding' as never);

const STAGES: { key: Stage; label: string; hint: string }[] = [
  { key: 'just_joined', label: 'Just joined', hint: 'Nothing set up yet' },
  { key: 'setting_up', label: 'Setting up', hint: 'Some setup, no order yet' },
  { key: 'first_sale', label: 'First sales', hint: 'Has orders, under 5 in 30 days' },
  { key: 'selling', label: 'Selling', hint: '5+ orders in 30 days' },
  { key: 'gone_quiet', label: 'Gone quiet', hint: 'Had orders, none in 30 days' },
  { key: 'disabled', label: 'Disabled', hint: 'Switched off' },
];

const stageColor = (t: ConsoleTheme, stage: Stage) => {
  const c = seriesColors(t);
  switch (stage) {
    case 'just_joined': return c.muted;
    case 'setting_up': return c.second;
    case 'first_sale': return c.third;
    case 'selling': return c.good;
    case 'gone_quiet': return c.warn;
    default: return c.bad;
  }
};

const daysSince = (iso: string | null) => (iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)) : null);
const daysLabel = (days: number | null) => (days === null ? 'never' : days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`);
const shortDay = (iso: string) => new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
const median = (values: number[]) => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
};

function StagePill({ t, stage }: { t: ConsoleTheme; stage: Stage }) {
  const color = stageColor(t, stage);
  const label = STAGES.find((s) => s.key === stage)?.label ?? stage;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, paddingHorizontal: 9, height: 24, borderRadius: 999, borderWidth: 1, borderColor: t.softBorderColor }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }} />
      <Text style={{ color: t.textSecondary, fontSize: 12, fontWeight: '600' }}>{label}</Text>
    </View>
  );
}

function PlanTag({ t, plan, invited }: { t: ConsoleTheme; plan: BusinessRow['plan']; invited: boolean }) {
  const c = seriesColors(t);
  const label = plan === 'ops' ? 'Fyll Ops' : plan === 'lite' ? 'Fyll Lite' : 'Disabled';
  const color = plan === 'ops' ? c.main : plan === 'lite' ? c.second : c.bad;
  return (
    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
      <Text style={{ color, fontSize: 11, fontWeight: '600', letterSpacing: 0.4 }}>{label}</Text>
      {invited ? <Text style={{ color: t.textFaint, fontSize: 11 }}>· invited</Text> : null}
    </View>
  );
}

/** One dot per setup step, filled when done; the label of each shows on hover. */
function StepDots({ t, steps }: { t: ConsoleTheme; steps: Step[] }) {
  const c = seriesColors(t);
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {steps.map((s) => (
        <View
          key={s.key}
          accessibilityLabel={`${s.label}: ${s.done ? 'done' : 'not yet'}`}
          {...({ title: `${s.label}: ${s.done ? 'done' : 'not yet'}` } as object)}
          style={{ width: 18, height: 18, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: s.done ? c.mainSoft : 'transparent', borderWidth: 1, borderColor: s.done ? 'transparent' : t.softBorderColor }}
        >
          {s.done ? <Check size={11} color={c.main} strokeWidth={3} /> : null}
        </View>
      ))}
    </View>
  );
}

type SortKey = 'joined' | 'progress' | 'orders' | 'quiet';

export function OnboardingPanel({ t }: { t: ConsoleTheme }) {
  const { data, loading, error } = useConsoleRpc<OnboardingData>(loadOnboarding, 30);
  const { width } = useWindowDimensions();
  const wide = width >= 1100;
  const c = seriesColors(t);
  const [stageFilter, setStageFilter] = useState<Stage | 'all'>('all');
  const [planFilter, setPlanFilter] = useState<'all' | 'ops' | 'lite'>('all');
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('joined');
  const [openId, setOpenId] = useState<string | null>(null);

  const rows = useMemo(() => {
    const list = (data?.businesses ?? []).filter((b) =>
      (stageFilter === 'all' || b.stage === stageFilter)
      && (planFilter === 'all' || b.plan === planFilter)
      && (!query.trim() || b.name.toLowerCase().includes(query.trim().toLowerCase())));
    const by: Record<SortKey, (a: BusinessRow, b: BusinessRow) => number> = {
      joined: (a, b) => b.createdAt.localeCompare(a.createdAt),
      progress: (a, b) => b.done / Math.max(1, b.of) - a.done / Math.max(1, a.of) || b.orders - a.orders,
      orders: (a, b) => b.orders30 - a.orders30 || b.orders - a.orders,
      quiet: (a, b) => (daysSince(b.lastSeenAt) ?? 9999) - (daysSince(a.lastSeenAt) ?? 9999),
    };
    return [...list].sort(by[sortKey]);
  }, [data, stageFilter, planFilter, query, sortKey]);

  const header = <SectionHeader t={t} title="Onboarding" subtitle="How far every business has got with Fyll, and where each one is stuck." />;
  if (!data) {
    return (
      <View style={{ gap: 24 }}>
        {header}
        {error ? <ErrorBlock message={error} /> : <LoadingBlock t={t} />}
      </View>
    );
  }

  const all = data.businesses;
  const active = all.filter((b) => b.plan !== 'disabled');
  const withOrder = active.filter((b) => b.orders > 0);
  const stuck = active.filter((b) => b.orders === 0 && (daysSince(b.createdAt) ?? 0) >= 7);
  const newThisMonth = all.filter((b) => (daysSince(b.createdAt) ?? 99) < 30);
  const medianDays = median(all.map((b) => b.daysToFirstOrder).filter((d): d is number => d !== null));
  const stageCount = (s: Stage) => data.stages[s] ?? 0;
  const lite = all.filter((b) => b.plan === 'lite').length;

  return (
    <View style={{ gap: 24, opacity: loading ? 0.6 : 1 }}>
      {header}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
        <KpiTile t={t} label="Businesses" value={formatCount(data.total)} detail={`${formatCount(newThisMonth.length)} joined in the last 30 days · ${formatCount(lite)} on free Lite`} />
        <KpiTile t={t} label="Made a first sale" value={`${pctOf(withOrder.length, active.length)}%`} detail={`${formatCount(withOrder.length)} of ${formatCount(active.length)} active businesses have an order`} />
        <KpiTile t={t} label="Selling now" value={formatCount(stageCount('selling'))} detail="5 or more orders in the last 30 days" />
        <KpiTile t={t} label="Stuck before first order" value={formatCount(stuck.length)} detail={`Joined 7+ days ago, no order yet${medianDays === null ? '' : ` · median ${medianDays} days to a first order`}`} />
      </View>

      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 16 }}>
        <Card t={t} style={{ flex: wide ? 1.1 : undefined, gap: 18 }}>
          <CardTitle t={t} title="Where businesses are" subtitle="Every business sits in one stage. Tap a stage to list only those." />
          <View style={{ flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', gap: 2 }}>
            {STAGES.map((s) => {
              const n = stageCount(s.key);
              if (n === 0) return null;
              return <View key={s.key} style={{ flex: n, backgroundColor: stageColor(t, s.key), opacity: stageFilter === 'all' || stageFilter === s.key ? 1 : 0.3 }} />;
            })}
          </View>
          <View style={{ gap: 2 }}>
            {STAGES.map((s, i) => {
              const n = stageCount(s.key);
              const selected = stageFilter === s.key;
              return (
                <Pressable
                  key={s.key}
                  onPress={() => setStageFilter(selected ? 'all' : s.key)}
                  style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 10, borderRadius: 12, backgroundColor: selected ? t.controlBg : (state as { hovered?: boolean }).hovered ? t.elevatedCardBg : 'transparent', borderTopWidth: 0, opacity: n === 0 ? 0.5 : 1 })}
                >
                  <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: stageColor(t, s.key) }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: t.textPrimary, fontSize: 14, fontWeight: '600' }}>{s.label}</Text>
                    <Text style={{ color: t.textFaint, fontSize: 12 }}>{s.hint}</Text>
                  </View>
                  <Text style={{ color: t.textPrimary, fontSize: 16, fontWeight: '600' }}>{formatCount(n)}</Text>
                  <Text style={{ color: t.textFaint, fontSize: 12, width: 40, textAlign: 'right' }}>{pctOf(n, data.total)}%</Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        <Card t={t} style={{ flex: wide ? 1 : undefined, gap: 16 }}>
          <CardTitle t={t} title="Setup steps" subtitle="Fyll Ops businesses that finished each step, in the order the app asks for them." />
          {data.steps.map((s) => {
            const share = pctOf(s.done, s.of);
            const weakest = data.steps.length > 0 && s.done === Math.min(...data.steps.map((x) => x.done));
            return (
              <View key={s.key} style={{ gap: 7 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <Text style={{ color: t.textSecondary, fontSize: 14 }}>
                    {s.label}
                    {weakest ? <Text style={{ color: c.warn, fontSize: 12 }}>  · most skipped</Text> : null}
                  </Text>
                  <Text style={{ color: t.textPrimary, fontSize: 14, fontWeight: '600' }}>
                    {formatCount(s.done)}<Text style={{ color: t.textFaint, fontWeight: '400' }}> of {formatCount(s.of)}</Text>
                  </Text>
                </View>
                <View style={{ height: 8, borderRadius: 4, backgroundColor: t.softBorderColor, overflow: 'hidden' }}>
                  <View style={{ width: `${share}%`, height: '100%', borderRadius: 4, backgroundColor: weakest ? c.warn : c.main }} />
                </View>
              </View>
            );
          })}
          <Footnote t={t}>
            {formatCount(data.welcomeFinished)} of {formatCount(data.total)} finished the welcome questions when they joined.
          </Footnote>
        </Card>
      </View>

      <Card t={t} style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <CardTitle t={t} title="Every business" subtitle={`${formatCount(rows.length)} shown${stageFilter === 'all' ? '' : ` · ${STAGES.find((s) => s.key === stageFilter)?.label}`}. Tap a row to see its steps.`} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            {(['all', 'ops', 'lite'] as const).map((p) => (
              <Pressable key={p} onPress={() => setPlanFilter(p)} style={{ paddingHorizontal: 12, height: 34, borderRadius: 999, justifyContent: 'center', backgroundColor: planFilter === p ? t.activeTabBg : t.controlBg }}>
                <Text style={{ color: planFilter === p ? t.activeTabFg : t.textMuted, fontSize: 13, fontWeight: '600' }}>{p === 'all' ? 'All' : p === 'ops' ? 'Fyll Ops' : 'Fyll Lite'}</Text>
              </Pressable>
            ))}
            {stageFilter !== 'all' ? (
              <Pressable onPress={() => setStageFilter('all')} style={{ paddingHorizontal: 12, height: 34, borderRadius: 999, justifyContent: 'center', borderWidth: 1, borderColor: t.borderColor }}>
                <Text style={{ color: t.textMuted, fontSize: 13 }}>Clear stage ✕</Text>
              </Pressable>
            ) : null}
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search businesses"
              placeholderTextColor={t.textFaint}
              style={{ height: 34, flexGrow: 1, minWidth: 150, maxWidth: 260, borderRadius: 999, paddingHorizontal: 14, backgroundColor: t.controlBg, color: t.textPrimary, fontSize: 13 }}
            />
          </View>
        </View>

        {wide ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 12, paddingTop: 6 }}>
            <View style={{ flex: 1 }}><Text style={{ color: t.textFaint, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase' }}>Business</Text></View>
            <SortHeader t={t} width={110} label="Joined" active={sortKey === 'joined'} onPress={() => setSortKey('joined')} align="left" />
            <View style={{ width: 120 }}><Text style={{ color: t.textFaint, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase' }}>Stage</Text></View>
            <SortHeader t={t} width={170} label="Setup" active={sortKey === 'progress'} onPress={() => setSortKey('progress')} align="left" />
            <View style={{ width: 150 }}><Text style={{ color: t.textFaint, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase' }}>Next step</Text></View>
            <SortHeader t={t} width={90} label="Orders 30d" active={sortKey === 'orders'} onPress={() => setSortKey('orders')} />
            <SortHeader t={t} width={110} label="Last seen" active={sortKey === 'quiet'} onPress={() => setSortKey('quiet')} />
          </View>
        ) : null}

        <View>
          {rows.length === 0 ? <Text style={{ color: t.textFaint, fontSize: 13, padding: 12 }}>No businesses match.</Text> : null}
          {rows.map((b, i) => {
            const open = openId === b.id;
            const joinedDays = daysSince(b.createdAt);
            const seenDays = daysSince(b.lastSeenAt);
            const stuckNow = b.orders === 0 && (joinedDays ?? 0) >= 7 && b.plan !== 'disabled';
            return (
              <View key={b.id} style={{ borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.softBorderColor }}>
                <Pressable
                  onPress={() => setOpenId(open ? null : b.id)}
                  style={(state) => ({ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 12, backgroundColor: open || (state as { hovered?: boolean }).hovered ? t.elevatedCardBg : 'transparent' })}
                >
                  {wide ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                        <Text style={{ color: t.textPrimary, fontSize: 14, fontWeight: '600' }} numberOfLines={1}>{b.name}</Text>
                        <PlanTag t={t} plan={b.plan} invited={b.invited} />
                      </View>
                      <View style={{ width: 110, gap: 2 }}>
                        <Text style={{ color: t.textSecondary, fontSize: 13 }}>{shortDay(b.createdAt)}</Text>
                        <Text style={{ color: t.textFaint, fontSize: 11 }}>{daysLabel(joinedDays)}</Text>
                      </View>
                      <View style={{ width: 120 }}><StagePill t={t} stage={b.stage} /></View>
                      <View style={{ width: 170, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <StepDots t={t} steps={b.checklist} />
                        <Text style={{ color: t.textMuted, fontSize: 12 }}>{b.done}/{b.of}</Text>
                      </View>
                      <View style={{ width: 150 }}>
                        <Text style={{ color: b.nextStep ? (stuckNow ? c.warn : t.textSecondary) : t.textFaint, fontSize: 13 }} numberOfLines={1}>{b.nextStep ?? 'All done'}</Text>
                      </View>
                      <Text style={{ width: 90, textAlign: 'right', color: b.orders30 > 0 ? t.textPrimary : t.textFaint, fontSize: 14, fontWeight: '600' }}>{formatCount(b.orders30)}</Text>
                      <Text style={{ width: 110, textAlign: 'right', color: (seenDays ?? 0) > 30 ? c.warn : t.textMuted, fontSize: 13 }}>{daysLabel(seenDays)}</Text>
                    </View>
                  ) : (
                    <View style={{ gap: 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                          <Text style={{ color: t.textPrimary, fontSize: 15, fontWeight: '600' }} numberOfLines={1}>{b.name}</Text>
                          <PlanTag t={t} plan={b.plan} invited={b.invited} />
                        </View>
                        <StagePill t={t} stage={b.stage} />
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <StepDots t={t} steps={b.checklist} />
                        <Text style={{ color: t.textMuted, fontSize: 12 }}>{b.done}/{b.of}</Text>
                        <View style={{ flex: 1 }} />
                        <Text style={{ color: t.textFaint, fontSize: 12 }}>{formatCount(b.orders30)} orders · 30d</Text>
                      </View>
                      <Text style={{ color: t.textFaint, fontSize: 12 }}>
                        Joined {daysLabel(joinedDays)} · last seen {daysLabel(seenDays)}{b.nextStep ? ' · next: ' : ''}
                        {b.nextStep ? <Text style={{ color: stuckNow ? c.warn : t.textSecondary }}>{b.nextStep}</Text> : null}
                      </Text>
                    </View>
                  )}
                </Pressable>
                {open ? (
                  <View style={{ flexDirection: wide ? 'row' : 'column', gap: 16, paddingHorizontal: 12, paddingBottom: 16, paddingTop: 4 }}>
                    <View style={{ flex: 1, gap: 6 }}>
                      {b.checklist.map((s) => (
                        <View key={s.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                          <View style={{ width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: s.done ? c.mainSoft : 'transparent', borderWidth: s.done ? 0 : 1, borderColor: t.softBorderColor }}>
                            {s.done ? <Check size={11} color={c.main} strokeWidth={3} /> : null}
                          </View>
                          <Text style={{ color: s.done ? t.textSecondary : t.textFaint, fontSize: 13 }}>{s.label}</Text>
                        </View>
                      ))}
                    </View>
                    <View style={{ flex: 1.4, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {[
                        { label: 'Products', value: formatCount(b.products) },
                        { label: 'Orders, all time', value: formatCount(b.orders) },
                        { label: b.plan === 'lite' ? 'Bills sent' : 'Pay links sent', value: formatCount(b.bills) },
                        { label: 'Team', value: formatCount(b.team) },
                        { label: 'First order', value: b.firstOrderAt ? `${shortDay(b.firstOrderAt)}${b.daysToFirstOrder === null ? '' : ` · day ${b.daysToFirstOrder}`}` : 'Not yet' },
                        { label: 'Last order', value: b.lastOrderAt ? daysLabel(daysSince(b.lastOrderAt)) : 'None' },
                        { label: 'Welcome questions', value: b.welcomeFinished ? 'Finished' : 'Not finished' },
                      ].map((x) => (
                        <View key={x.label} style={{ flexGrow: 1, flexBasis: 130, borderRadius: 12, backgroundColor: t.controlBg, padding: 12, gap: 3 }}>
                          <Text style={{ color: t.textFaint, fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase' }}>{x.label}</Text>
                          <Text style={{ color: t.textPrimary, fontSize: 14, fontWeight: '600' }}>{x.value}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      </Card>

      <Footnote t={t}>
        Steps match the app's "Finish setting up" list. Fyll Ops: profile (phone and return address), payments, catalogue, first order, team, storefront live (only where Fyll allows a storefront). Free Fyll Lite: profile, bank account, a product, first bill. "Last seen" is the latest of a sign-in, order, product or bill. Counts only: no customer or order detail is shown.
      </Footnote>
    </View>
  );
}
