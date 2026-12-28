// console.fyll.app → Website: visits to fyll.app (landing page and free tools) and the fyll.store home
// page, where visitors came from, and how often the free tools are used (numbers for marketing).
// Data: platform_admin_site_traffic() (supabase/migrations/20261228190000_site_events.sql), written by
// public/landing/site-analytics.js. Anonymous: no cookies, IPs or names.
import React, { useState } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { supabase } from '@/lib/supabase';
import {
  Card,
  CardTitle,
  DeltaPill,
  ErrorBlock,
  Footnote,
  KpiTile,
  LoadingBlock,
  SectionHeader,
  TrendChart,
  formatCount,
  pctOf,
  seriesColors,
  useConsoleRpc,
  type ConsoleTheme,
  type RangeDays,
} from './console-kit';

type SiteRow = { site: 'fyll.app' | 'fyll.store'; views: number; visits: number; visitors: number; prev_views: number; prev_visitors: number; mobile_views: number };
type DailyRow = { day: string; site: string; views: number; visitors: number };
type PageRow = { site: string; path: string; views: number; visitors: number };
type SourceRow = { source: string; views: number; visitors: number };
type ToolRow = { tool: string; uses_all: number; uses: number; people_all: number; people: number; views: number };
type TrafficData = {
  ok: boolean;
  error?: string;
  days: number;
  firstEventAt: string | null;
  sites: SiteRow[];
  daily: DailyRow[];
  pages: PageRow[];
  sources: SourceRow[];
  tools: ToolRow[];
};

const loadTraffic = (range: RangeDays) => supabase.rpc('platform_admin_site_traffic' as never, { days_input: range } as never);

const TOOL_NAMES: Record<string, string> = {
  refund: 'Refund and returns policy',
  delivery: 'Delivery policy',
  terms: 'Terms and conditions',
  invoice: 'Invoice generator',
  qr: 'QR code generator',
  profit: 'Profit margin calculator',
};

const PAGE_NAMES: Record<string, string> = {
  '/': 'Home page',
  '/tools/': 'Free tools',
  '/tools': 'Free tools',
  '/privacy': 'Privacy',
  '/terms': 'Terms',
  '/support': 'Support',
};

const TOOL_PAGES: Record<string, string> = {
  'refund-policy-generator': 'refund',
  'delivery-policy-generator': 'delivery',
  'terms-and-conditions-generator': 'terms',
  'invoice-generator': 'invoice',
  'qr-code-generator': 'qr',
  'profit-margin-calculator': 'profit',
};

const sourceName = (raw: string) => {
  const v = raw.toLowerCase();
  if (v === 'direct') return 'Direct (typed or saved link)';
  if (v.includes('instagram') || v === 'ig') return 'Instagram';
  if (v.includes('tiktok')) return 'TikTok';
  if (v.includes('facebook') || v === 'fb') return 'Facebook';
  if (v.includes('whatsapp') || v.includes('wa.me')) return 'WhatsApp';
  if (v.includes('google')) return 'Google';
  if (v.includes('bing')) return 'Bing';
  if (v === 't.co' || v.includes('twitter') || v === 'x.com') return 'X (Twitter)';
  if (v.includes('linkedin')) return 'LinkedIn';
  if (v.includes('chatgpt') || v.includes('openai')) return 'ChatGPT';
  if (v.endsWith('fyll.app') || v.endsWith('fyll.store')) return `Fyll (${v})`;
  return raw;
};

const pageName = (row: PageRow) => {
  if (row.site === 'fyll.store') return row.path === '/' ? 'fyll.store home' : `fyll.store${row.path}`;
  const slug = row.path.replace(/^\/tools\//, '').replace(/\.html$/, '').replace(/\/$/, '');
  const tool = TOOL_PAGES[slug];
  if (row.path.startsWith('/tools/') && tool) return `Tool: ${TOOL_NAMES[tool]}`;
  return PAGE_NAMES[row.path] ?? row.path;
};

export function WebsitePanel({ t }: { t: ConsoleTheme }) {
  const [range, setRange] = useState<RangeDays>(30);
  const { data, loading, error } = useConsoleRpc<TrafficData>(loadTraffic, range);
  const [siteFilter, setSiteFilter] = useState<'fyll.app' | 'fyll.store'>('fyll.app');
  const { width } = useWindowDimensions();
  const wide = width >= 1100;
  const c = seriesColors(t);

  const header = (
    <SectionHeader
      t={t}
      title="Website"
      subtitle="Visits to fyll.app and fyll.store, where they came from, and how much the free tools get used."
      range={range}
      onRange={setRange}
    />
  );
  if (!data) {
    return (
      <View style={{ gap: 24 }}>
        {header}
        {error ? <ErrorBlock message={error} /> : <LoadingBlock t={t} />}
      </View>
    );
  }

  const site = (name: SiteRow['site']) => data.sites.find((s) => s.site === name) ?? { site: name, views: 0, visits: 0, visitors: 0, prev_views: 0, prev_visitors: 0, mobile_views: 0 };
  const app = site('fyll.app');
  const store = site('fyll.store');
  const points = data.daily.filter((d) => d.site === siteFilter).map((d) => ({ date: d.day, value: d.visitors, bar: d.views }));
  const tools = [...data.tools].sort((a, b) => b.people_all - a.people_all);
  const toolUsesAll = data.tools.reduce((sum, row) => sum + row.uses_all, 0);
  const toolPeopleAll = data.tools.reduce((sum, row) => sum + row.people_all, 0);
  const since = data.firstEventAt ? new Date(data.firstEventAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : null;
  const rangeLabel = `last ${data.days} days`;

  return (
    <View style={{ gap: 24, opacity: loading ? 0.6 : 1 }}>
      {header}

      {!since ? (
        <Card t={t}>
          <Text style={{ color: t.textSecondary, fontSize: 14, lineHeight: 21 }}>
            Counting starts when this update goes live on fyll.app and fyll.store. The first visits and tool uses will show here within a minute of them happening.
          </Text>
        </Card>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
        <KpiTile t={t} label="fyll.app visitors" value={formatCount(app.visitors)} detail={`${formatCount(app.views)} page views · ${pctOf(app.mobile_views, app.views)}% on phones · ${rangeLabel}`} footer={<DeltaPill t={t} current={app.visitors} previous={app.prev_visitors} />} />
        <KpiTile t={t} label="fyll.store visitors" value={formatCount(store.visitors)} detail={`${formatCount(store.views)} visits to the home page · ${rangeLabel}`} footer={<DeltaPill t={t} current={store.visitors} previous={store.prev_visitors} />} />
        <KpiTile t={t} label="Free tool uses" value={formatCount(toolUsesAll)} detail={`Copies, downloads and saves, all time${since ? ` since ${since}` : ''}`} />
        <KpiTile t={t} label="People who used a tool" value={formatCount(toolPeopleAll)} detail="Started or used at least one free tool, all time" />
      </View>

      <Card t={t} style={{ gap: 16 }}>
        <CardTitle
          t={t}
          title="Visitors per day"
          subtitle="The line is people; the bars are page views."
          right={
            <View style={{ flexDirection: 'row', gap: 4, padding: 3, borderRadius: 999, backgroundColor: t.controlBg }}>
              {(['fyll.app', 'fyll.store'] as const).map((s) => (
                <Pressable key={s} onPress={() => setSiteFilter(s)} style={{ paddingHorizontal: 12, height: 28, justifyContent: 'center', borderRadius: 999, backgroundColor: siteFilter === s ? t.activeTabBg : 'transparent' }}>
                  <Text style={{ color: siteFilter === s ? t.activeTabFg : t.textMuted, fontSize: 12, fontWeight: '600' }}>{s}</Text>
                </Pressable>
              ))}
            </View>
          }
        />
        <TrendChart t={t} points={points} formatValue={(v) => formatCount(v)} formatBar={(v) => `${formatCount(v)} views`} integer valueLabel="visitors" barLabel="page views" />
      </Card>

      <Card t={t} style={{ gap: 6 }}>
        <CardTitle t={t} title="Free tools" subtitle="All-time numbers you can use in marketing, and this period next to them." />
        {wide ? (
          <View style={{ flexDirection: 'row', paddingHorizontal: 4, paddingTop: 10, paddingBottom: 4 }}>
            <Text style={{ flex: 1, color: t.textFaint, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase' }}>Tool</Text>
            {['People, all time', 'Uses, all time', `People, ${data.days}d`, `Page views, ${data.days}d`].map((label) => (
              <Text key={label} style={{ width: 130, textAlign: 'right', color: t.textFaint, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase' }}>{label}</Text>
            ))}
          </View>
        ) : null}
        {tools.map((row, index) => (
          <View key={row.tool} style={{ flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'flex-start', gap: wide ? 0 : 4, paddingVertical: 12, paddingHorizontal: 4, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: t.softBorderColor }}>
            <Text style={{ flex: wide ? 1 : undefined, color: t.textPrimary, fontSize: 14, fontWeight: '600' }}>{TOOL_NAMES[row.tool] ?? row.tool}</Text>
            {wide ? (
              [row.people_all, row.tool === 'profit' ? null : row.uses_all, row.people, row.views].map((value, i) => (
                <Text key={i} style={{ width: 130, textAlign: 'right', color: value ? t.textPrimary : t.textFaint, fontSize: 14, fontWeight: i === 0 ? '700' : '500' }}>{value === null ? '—' : formatCount(value)}</Text>
              ))
            ) : (
              <Text style={{ color: t.textMuted, fontSize: 13 }}>
                {formatCount(row.people_all)} people · {row.tool === 'profit' ? 'no downloads' : `${formatCount(row.uses_all)} uses`} all time · {formatCount(row.views)} page views in {data.days}d
              </Text>
            )}
          </View>
        ))}
        <Footnote t={t}>
          A use is a copy, download or save of what the tool made. People counts each browser once, including those who only started filling a tool in. The profit calculator has nothing to download, so it shows people only.
        </Footnote>
      </Card>

      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 16 }}>
        <Card t={t} style={{ flex: wide ? 1 : undefined, gap: 6 }}>
          <CardTitle t={t} title="Where visitors came from" subtitle={`People, ${rangeLabel}. Tag your links with ?utm_source=instagram to see them by name.`} />
          {data.sources.length === 0 ? <Text style={{ color: t.textFaint, fontSize: 13, paddingVertical: 8 }}>No visits yet.</Text> : null}
          {data.sources.map((row, index) => (
            <View key={row.source} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: t.softBorderColor }}>
              <Text style={{ flex: 1, color: t.textSecondary, fontSize: 14 }} numberOfLines={1}>{sourceName(row.source)}</Text>
              <View style={{ width: 80, height: 6, borderRadius: 3, backgroundColor: t.softBorderColor, overflow: 'hidden' }}>
                <View style={{ width: `${pctOf(row.visitors, data.sources[0]?.visitors ?? 1)}%`, height: '100%', backgroundColor: c.main }} />
              </View>
              <Text style={{ width: 44, textAlign: 'right', color: t.textPrimary, fontSize: 14, fontWeight: '600' }}>{formatCount(row.visitors)}</Text>
            </View>
          ))}
        </Card>

        <Card t={t} style={{ flex: wide ? 1 : undefined, gap: 6 }}>
          <CardTitle t={t} title="Top pages" subtitle={`Page views, ${rangeLabel}.`} />
          {data.pages.length === 0 ? <Text style={{ color: t.textFaint, fontSize: 13, paddingVertical: 8 }}>No visits yet.</Text> : null}
          {data.pages.map((row, index) => (
            <View key={`${row.site}${row.path}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: t.softBorderColor }}>
              <Text style={{ flex: 1, color: t.textSecondary, fontSize: 14 }} numberOfLines={1}>{pageName(row)}</Text>
              <Text style={{ color: t.textFaint, fontSize: 12 }}>{formatCount(row.visitors)} people</Text>
              <Text style={{ width: 54, textAlign: 'right', color: t.textPrimary, fontSize: 14, fontWeight: '600' }}>{formatCount(row.views)}</Text>
            </View>
          ))}
        </Card>
      </View>

      <Footnote t={t}>
        Anonymous counts only: no cookies, no IP addresses, no names. A visitor is one browser on one device; a person on a phone and a laptop counts twice. Visits from automated browsers are left out. fyll.store counts its home page, not each business's shop.
      </Footnote>
    </View>
  );
}
