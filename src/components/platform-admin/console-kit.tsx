// Shared pieces for the console.fyll.app sections (Shoppers, Commerce): theme, cards, charts.
// Colours come from platform-admin.tsx so these follow its light/dark mode.
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';

export type ConsoleTheme = {
  isDark: boolean;
  cardBg: string;
  elevatedCardBg: string;
  controlBg: string;
  borderColor: string;
  softBorderColor: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textFaint: string;
  iconMuted: string;
  activeTabBg: string;
  activeTabFg: string;
};

export type RangeDays = 7 | 30 | 90;

// One accent family for data, with good contrast in both modes.
export const seriesColors = (t: ConsoleTheme) => ({
  main: t.isDark ? '#D5E057' : '#7C8B12',
  mainSoft: t.isDark ? 'rgba(213,224,87,0.16)' : 'rgba(124,139,18,0.12)',
  second: t.isDark ? '#7DD3FC' : '#0369A1',
  third: t.isDark ? '#C4B5FD' : '#6D28D9',
  muted: t.isDark ? '#52525B' : '#D4D4D8',
  good: '#22C55E',
  warn: '#F59E0B',
  bad: '#EF4444',
});

export const formatNaira = (value: number) => {
  if (Math.abs(value) >= 1_000_000) return `₦${(value / 1_000_000).toFixed(value >= 10_000_000 ? 1 : 2)}M`;
  if (Math.abs(value) >= 1_000) return `₦${Math.round(value / 1000).toLocaleString('en-NG')}k`;
  return `₦${Math.round(value).toLocaleString('en-NG')}`;
};
export const formatNairaFull = (value: number) => `₦${Math.round(value).toLocaleString('en-NG')}`;
export const formatCount = (value: number) => Math.round(value).toLocaleString('en-NG');
export const pctOf = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
export const pctChange = (current: number, previous: number): number | null => (previous > 0 ? ((current - previous) / previous) * 100 : null);
export const shortDate = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' });

export function SectionHeader({ t, title, subtitle, range, onRange, right }: {
  t: ConsoleTheme;
  title: string;
  subtitle: string;
  range?: RangeDays;
  onRange?: (range: RangeDays) => void;
  right?: React.ReactNode;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16 }}>
      <View style={{ flexShrink: 1 }}>
        <Text style={{ color: t.textPrimary, fontSize: 28, fontWeight: '600' }}>{title}</Text>
        <Text style={{ color: t.textMuted, fontSize: 15, marginTop: 8 }}>{subtitle}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {right}
        {range && onRange ? <RangeSwitch t={t} value={range} onChange={onRange} /> : null}
      </View>
    </View>
  );
}

export function RangeSwitch({ t, value, onChange }: { t: ConsoleTheme; value: RangeDays; onChange: (range: RangeDays) => void }) {
  return (
    <View style={{ flexDirection: 'row', backgroundColor: t.controlBg, borderRadius: 999, padding: 4, borderWidth: 1, borderColor: t.borderColor }}>
      {([7, 30, 90] as RangeDays[]).map((r) => {
        const selected = value === r;
        return (
          <Pressable
            key={r}
            onPress={() => onChange(r)}
            style={{ paddingHorizontal: 14, height: 32, justifyContent: 'center', borderRadius: 999, backgroundColor: selected ? t.activeTabBg : 'transparent' }}
          >
            <Text style={{ color: selected ? t.activeTabFg : t.textMuted, fontSize: 13, fontWeight: selected ? '600' : '500' }}>
              {r === 7 ? '7 days' : r === 30 ? '30 days' : '90 days'}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Card({ t, children, style, padded = true }: { t: ConsoleTheme; children: React.ReactNode; style?: object; padded?: boolean }) {
  return (
    <View style={[{ borderRadius: 24, borderWidth: 1, borderColor: t.borderColor, backgroundColor: t.cardBg, padding: padded ? 24 : 0, overflow: 'hidden' }, style]}>
      {children}
    </View>
  );
}

export function CardTitle({ t, title, subtitle, right }: { t: ConsoleTheme; title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
      <View style={{ flexShrink: 1 }}>
        <Text style={{ color: t.textPrimary, fontSize: 17, fontWeight: '600' }}>{title}</Text>
        {subtitle ? <Text style={{ color: t.textMuted, fontSize: 13, marginTop: 5, lineHeight: 19 }}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export function DeltaPill({ t, current, previous, suffix = 'vs previous' }: { t: ConsoleTheme; current: number; previous: number; suffix?: string }) {
  const delta = pctChange(current, previous);
  if (delta === null) {
    return <Text style={{ color: t.textFaint, fontSize: 12 }}>No earlier period to compare</Text>;
  }
  const up = delta >= 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: up ? 'rgba(34,197,94,0.12)' : 'rgba(239,68,68,0.12)' }}>
        <Text style={{ color: up ? '#16A34A' : '#DC2626', fontSize: 12, fontWeight: '600' }}>
          {up ? '▲' : '▼'} {Math.abs(delta).toFixed(1)}%
        </Text>
      </View>
      <Text style={{ color: t.textFaint, fontSize: 12 }}>{suffix}</Text>
    </View>
  );
}

export function KpiTile({ t, label, value, detail, footer, spark, minWidth = 210 }: {
  t: ConsoleTheme;
  label: string;
  value: string;
  detail?: string;
  footer?: React.ReactNode;
  spark?: number[];
  minWidth?: number;
}) {
  const c = seriesColors(t);
  return (
    <View style={{ flex: 1, minWidth, borderRadius: 24, borderWidth: 1, borderColor: t.borderColor, backgroundColor: t.cardBg, paddingHorizontal: 22, paddingVertical: 20, gap: 10 }}>
      <Text style={{ color: t.textFaint, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase' }}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
        <Text style={{ color: t.textPrimary, fontSize: 30, fontWeight: '600', letterSpacing: -0.5 }}>{value}</Text>
        {spark && spark.length > 1 ? <Sparkline values={spark} color={c.main} width={92} height={34} /> : null}
      </View>
      {detail ? <Text style={{ color: t.textMuted, fontSize: 13, lineHeight: 18 }}>{detail}</Text> : null}
      {footer}
    </View>
  );
}

export function Sparkline({ values, color, width, height }: { values: number[]; color: string; width: number; height: number }) {
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  const d = values.map((v, i) => `${i === 0 ? 'M' : 'L'} ${(i * step).toFixed(1)},${(height - 2 - ((v - min) / span) * (height - 4)).toFixed(1)}`).join(' ');
  return (
    <Svg width={width} height={height}>
      <Path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

const niceMax = (value: number) => {
  if (value <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(value));
  const n = value / pow;
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return nice * pow;
};

/** Round axis: about four steps of a round size, from 0 or from just under the lowest value. */
const niceAxis = (min: number, max: number, zeroBased: boolean, integer: boolean) => {
  const lo0 = zeroBased ? 0 : min;
  let step = niceMax(Math.max(max - lo0, integer ? 1 : 0.0001) / 4);
  if (integer) step = Math.max(1, Math.round(step));
  const lo = zeroBased ? 0 : Math.floor(min / step) * step;
  const hi = Math.max(lo + step, Math.ceil(max / step) * step);
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(v);
  return { lo, hi, ticks };
};

type ChartPoint = { date: string; value: number; bar?: number };

/** Area line with optional bars underneath, y-axis labels and a hover/tap readout. */
export function TrendChart({ t, points, height = 240, formatValue, formatBar, valueLabel, barLabel, zeroBased = true, integer = false }: {
  t: ConsoleTheme;
  points: ChartPoint[];
  height?: number;
  /** false: start the axis just under the lowest value, so a slow-growing total still shows its slope. */
  zeroBased?: boolean;
  integer?: boolean;
  formatValue: (value: number) => string;
  formatBar?: (value: number) => string;
  valueLabel: string;
  barLabel?: string;
}) {
  const c = seriesColors(t);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const axisW = 56;
  const padTop = 14;
  const padBottom = 26;
  const plotW = Math.max(1, width - axisW - 8);
  const plotH = height - padTop - padBottom;

  const geo = useMemo(() => {
    if (points.length === 0 || width === 0) return null;
    const axis = niceAxis(Math.min(...points.map((p) => p.value)), Math.max(...points.map((p) => p.value)), zeroBased, integer);
    const span = axis.hi - axis.lo || 1;
    const maxB = niceMax(Math.max(0, ...points.map((p) => p.bar ?? 0)));
    const stepX = points.length > 1 ? plotW / (points.length - 1) : 0;
    const xy = points.map((p, i) => ({
      x: axisW + (points.length > 1 ? i * stepX : plotW / 2),
      y: padTop + plotH - ((p.value - axis.lo) / span) * plotH,
      barH: p.bar !== undefined ? (p.bar / maxB) * plotH * 0.42 : 0,
    }));
    const line = xy.reduce((d, p, i) => {
      if (i === 0) return `M ${p.x},${p.y}`;
      const prev = xy[i - 1];
      const mid = (prev.x + p.x) / 2;
      return `${d} C ${mid},${prev.y} ${mid},${p.y} ${p.x},${p.y}`;
    }, '');
    const area = `${line} L ${xy[xy.length - 1].x},${padTop + plotH} L ${xy[0].x},${padTop + plotH} Z`;
    const barW = Math.max(2, Math.min(14, (plotW / points.length) * 0.55));
    return { axis, span, xy, line, area, barW };
  }, [points, width, plotW, plotH, zeroBased, integer]);

  const active = hover !== null && geo ? { p: points[hover], g: geo.xy[hover] } : null;

  const pick = (locationX: number) => {
    if (!geo) return;
    let best = 0;
    let dist = Infinity;
    geo.xy.forEach((p, i) => {
      const dd = Math.abs(p.x - locationX);
      if (dd < dist) { dist = dd; best = i; }
    });
    setHover(best);
  };

  const webHandlers = Platform.OS === 'web'
    ? {
        onMouseMove: (e: any) => pick(e.nativeEvent.offsetX ?? e.nativeEvent.locationX),
        onMouseLeave: () => setHover(null),
      }
    : {};

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height }}>
      {points.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: t.textFaint, fontSize: 13 }}>Nothing in this period yet.</Text>
        </View>
      ) : geo ? (
        <View
          style={{ height }}
          {...(webHandlers as object)}
          onStartShouldSetResponder={() => true}
          onResponderGrant={(e) => pick(e.nativeEvent.locationX)}
          onResponderMove={(e) => pick(e.nativeEvent.locationX)}
        >
          <Svg width={width} height={height}>
            <Defs>
              <LinearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor={c.main} stopOpacity={t.isDark ? 0.32 : 0.22} />
                <Stop offset="100%" stopColor={c.main} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            {geo.axis.ticks.map((v) => {
              const y = padTop + plotH - ((v - geo.axis.lo) / geo.span) * plotH;
              return (
                <G key={v}>
                  <Line x1={axisW} x2={width - 8} y1={y} y2={y} stroke={t.softBorderColor} strokeWidth={1} />
                  <SvgText x={axisW - 10} y={y + 4} fontSize={11} fill={t.textFaint} textAnchor="end">
                    {formatValue(v)}
                  </SvgText>
                </G>
              );
            })}
            {points.map((p, i) =>
              p.bar !== undefined && p.bar > 0 ? (
                <Rect
                  key={`b-${p.date}`}
                  x={geo.xy[i].x - geo.barW / 2}
                  y={padTop + plotH - geo.xy[i].barH}
                  width={geo.barW}
                  height={geo.xy[i].barH}
                  rx={2}
                  fill={hover === i ? t.textPrimary : c.muted}
                />
              ) : null
            )}
            <Path d={geo.area} fill="url(#trendFill)" />
            <Path d={geo.line} fill="none" stroke={c.main} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
            <SvgText x={axisW} y={height - 6} fontSize={11} fill={t.textFaint}>{shortDate(points[0].date)}</SvgText>
            {points.length > 2 ? (
              <SvgText x={axisW + plotW / 2} y={height - 6} fontSize={11} fill={t.textFaint} textAnchor="middle">
                {shortDate(points[Math.floor(points.length / 2)].date)}
              </SvgText>
            ) : null}
            <SvgText x={width - 8} y={height - 6} fontSize={11} fill={t.textFaint} textAnchor="end">{shortDate(points[points.length - 1].date)}</SvgText>
            {active ? (
              <G>
                <Line x1={active.g.x} x2={active.g.x} y1={padTop} y2={padTop + plotH} stroke={t.textFaint} strokeDasharray="4,4" strokeWidth={1} />
                <Circle cx={active.g.x} cy={active.g.y} r={5} fill={t.cardBg} stroke={c.main} strokeWidth={2.5} />
              </G>
            ) : null}
          </Svg>
          {active ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 0,
                left: Math.min(Math.max(axisW, active.g.x - 90), Math.max(axisW, width - 188)),
                width: 180,
                borderRadius: 14,
                backgroundColor: t.isDark ? '#FAFAFA' : '#111111',
                paddingHorizontal: 12,
                paddingVertical: 10,
                gap: 3,
              }}
            >
              <Text style={{ color: t.isDark ? '#52525B' : '#A1A1AA', fontSize: 11 }}>
                {new Date(`${active.p.date}T00:00:00`).toLocaleDateString('en-NG', { weekday: 'short', day: 'numeric', month: 'short' })}
              </Text>
              <Text style={{ color: t.isDark ? '#111111' : '#FAFAFA', fontSize: 14, fontWeight: '600' }}>
                {formatValue(active.p.value)} <Text style={{ fontWeight: '400', fontSize: 12 }}>{valueLabel}</Text>
              </Text>
              {barLabel && active.p.bar !== undefined ? (
                <Text style={{ color: t.isDark ? '#3F3F46' : '#D4D4D8', fontSize: 12 }}>
                  {(formatBar ?? formatValue)(active.p.bar)} {barLabel}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** Ring split into parts, with the total in the middle. */
export function Donut({ t, parts, size = 168, centerLabel }: {
  t: ConsoleTheme;
  parts: { label: string; value: number; color: string }[];
  size?: number;
  centerLabel: string;
}) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const stroke = 18;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  let offset = 0;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={t.softBorderColor} strokeWidth={stroke} fill="none" />
        {total > 0
          ? parts.map((p) => {
              const len = (p.value / total) * circ;
              const gap = parts.filter((x) => x.value > 0).length > 1 ? 3 : 0;
              const el = (
                <Circle
                  key={p.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  stroke={p.color}
                  strokeWidth={stroke}
                  fill="none"
                  strokeDasharray={`${Math.max(0, len - gap)} ${circ}`}
                  strokeDashoffset={-offset}
                />
              );
              offset += len;
              return el;
            })
          : null}
      </Svg>
      <Text style={{ color: t.textPrimary, fontSize: 26, fontWeight: '600' }}>{formatCount(total)}</Text>
      <Text style={{ color: t.textFaint, fontSize: 12 }}>{centerLabel}</Text>
    </View>
  );
}

export function LegendRow({ t, color, label, value, share, first }: { t: ConsoleTheme; color: string; label: string; value: string; share?: string; first?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: first ? 0 : 1, borderTopColor: t.softBorderColor }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
      <Text style={{ flex: 1, color: t.textSecondary, fontSize: 14 }}>{label}</Text>
      <Text style={{ color: t.textPrimary, fontSize: 14, fontWeight: '600' }}>{value}</Text>
      {share !== undefined ? <Text style={{ width: 44, textAlign: 'right', color: t.textFaint, fontSize: 13 }}>{share}</Text> : null}
    </View>
  );
}

/** Steps that narrow, each with its share of the first step and of the step before. */
export function Funnel({ t, steps }: { t: ConsoleTheme; steps: { label: string; value: number; note?: string }[] }) {
  const c = seriesColors(t);
  const top = steps[0]?.value ?? 0;
  return (
    <View style={{ gap: 14 }}>
      {steps.map((s, i) => {
        const ofTop = pctOf(s.value, top);
        const ofPrev = i === 0 ? null : pctOf(s.value, steps[i - 1].value);
        return (
          <View key={s.label} style={{ gap: 7 }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
              <Text style={{ color: t.textSecondary, fontSize: 14, flexShrink: 1 }}>
                {s.label}
                {s.note ? <Text style={{ color: t.textFaint, fontSize: 12 }}>  {s.note}</Text> : null}
              </Text>
              <Text style={{ color: t.textPrimary, fontSize: 15, fontWeight: '600' }}>
                {formatCount(s.value)}
                <Text style={{ color: t.textFaint, fontSize: 12, fontWeight: '400' }}>{ofPrev === null ? '' : `  ${ofPrev}% of previous`}</Text>
              </Text>
            </View>
            <View style={{ height: 12, borderRadius: 999, backgroundColor: t.softBorderColor, overflow: 'hidden' }}>
              <View style={{ width: `${Math.max(ofTop, s.value > 0 ? 1.5 : 0)}%`, height: '100%', borderRadius: 999, backgroundColor: i === 0 ? c.main : c.main, opacity: 1 - i * 0.14 }} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function StatRow({ t, label, value, hint, first }: { t: ConsoleTheme; label: string; value: string; hint?: string; first?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: t.softBorderColor }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: t.textSecondary, fontSize: 14 }}>{label}</Text>
        {hint ? <Text style={{ color: t.textFaint, fontSize: 12, marginTop: 3 }}>{hint}</Text> : null}
      </View>
      <Text style={{ color: t.textPrimary, fontSize: 15, fontWeight: '600' }}>{value}</Text>
    </View>
  );
}

/** Thin used-vs-total bar. */
export function Meter({ t, value, total, color }: { t: ConsoleTheme; value: number; total: number; color?: string }) {
  const c = seriesColors(t);
  return (
    <View style={{ height: 6, borderRadius: 999, backgroundColor: t.softBorderColor, overflow: 'hidden' }}>
      <View style={{ width: `${pctOf(value, total)}%`, height: '100%', borderRadius: 999, backgroundColor: color ?? c.main }} />
    </View>
  );
}

export function LoadingBlock({ t }: { t: ConsoleTheme }) {
  return (
    <View style={{ paddingVertical: 80, alignItems: 'center' }}>
      <ActivityIndicator color={t.textPrimary} />
    </View>
  );
}

export function ErrorBlock({ message }: { message: string }) {
  return (
    <View style={{ borderRadius: 14, borderWidth: 1, borderColor: 'rgba(239,68,68,0.18)', backgroundColor: 'rgba(239,68,68,0.08)', paddingHorizontal: 14, paddingVertical: 12 }}>
      <Text style={{ color: '#F87171', fontSize: 13 }}>{message}</Text>
    </View>
  );
}

export function Footnote({ t, children }: { t: ConsoleTheme; children: React.ReactNode }) {
  return <Text style={{ color: t.textFaint, fontSize: 12, lineHeight: 18 }}>{children}</Text>;
}

/** Column header that sorts a table. */
export function SortHeader({ t, label, active, onPress, width, align = 'right' }: {
  t: ConsoleTheme;
  label: string;
  active: boolean;
  onPress: () => void;
  width?: number;
  align?: 'left' | 'right';
}) {
  return (
    <Pressable onPress={onPress} style={{ width, flex: width ? undefined : 1 }}>
      <Text style={{ color: active ? t.textPrimary : t.textFaint, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase', textAlign: align, fontWeight: active ? '600' : '500' }}>
        {label}{active ? ' ↓' : ''}
      </Text>
    </Pressable>
  );
}

/** Fetches one console RPC for a range; returns data, loading and error. */
export function useConsoleRpc<T extends { ok: boolean; error?: string }>(
  call: (range: RangeDays) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
  range: RangeDays,
  enabled = true
) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  React.useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    void Promise.resolve(call(range)).then(({ data: raw, error: rpcError }) => {
      if (cancelled) return;
      const result = raw as T | null;
      if (rpcError || !result?.ok) {
        const message = rpcError?.message ?? result?.error ?? 'Could not load.';
        setError(message === 'not_authorized' ? 'This account is not on the Fyll staff list (platform_admins).' : message);
        setData(null);
      } else {
        setData(result);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, enabled, reloadKey]);
  return { data, loading, error, reload: () => setReloadKey((k) => k + 1) };
}
