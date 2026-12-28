import React, { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, TextInput, View, type TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { CalendarDays, ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react-native';
import { DesktopSidebar } from '@/components/DesktopSidebar';
import { useLiteTableText } from '@/components/lite/LiteRowList';
import { FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, InitialsAvatar, MoneyText, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { invoiceStage } from '@/lib/invoices';
import type { Quote } from '@/lib/quotes';
import { usePageHeadingStyle } from '@/lib/page-heading';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';
import { useTabBarHeight } from '@/lib/useTabBarHeight';

// The simple Fyll Services screens (Home, New invoice, Send, Check, Paid): a plain page,
// plain cards, big pill buttons. Dark matches the design; light uses the same layout with light colours.

/** Space at the left and right of every simple screen, and the column width on the web: the same as Customers. */
export const SIDE = 24;
const COLUMN = Platform.OS === 'web' ? 760 : undefined;

export function useSimpleColors() {
  const palette = usePaymentsPalette();
  const dark = palette.isDark;
  return {
    palette,
    dark,
    page: palette.page,
    card: dark ? '#1E1E1E' : '#FFFFFF',
    line: dark ? '#30312C' : '#ECECE6',
    text: palette.text,
    muted: dark ? '#B9BAB0' : '#66675F',
    fieldBg: dark ? '#262722' : '#F6F6F2',
    fieldEdge: dark ? '#4A4B44' : '#DCDCD4',
    soft: dark ? '#30312C' : '#EEEEE8',
    softPress: dark ? '#3A3B35' : '#E4E4DD',
    back: dark ? '#2A2B26' : '#EEEEE8',
    track: dark ? '#3A3B35' : '#E6E6DF',
    lime: palette.limeOnSurface,
    limeBox: dark ? '#2D301C' : 'rgba(213,224,87,0.22)',
    warn: dark ? '#F5B041' : '#A5650C',
    bar: dark ? '#191A17' : '#FFFFFF',
  };
}

export type SimpleColors = ReturnType<typeof useSimpleColors>;

/** One simple screen: a plain page, a scrolling column, and an optional pinned footer. */
export function SimpleScreen({ children, footer, withTabBar = false, refreshControl, wide = false }: {
  children: React.ReactNode; footer?: React.ReactNode; withTabBar?: boolean; refreshControl?: React.ReactElement;
  /** A computer page as wide as Customers (1456px, 28px sides) in place of the phone column. */
  wide?: boolean;
}) {
  const c = useSimpleColors();
  const { isDesktop } = useBreakpoint();
  const tabBarHeight = useTabBarHeight();
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: c.page }}>
      {isDesktop && !withTabBar ? <DesktopSidebar /> : null}
      <View style={{ flex: 1 }}>
        <SafeAreaView style={{ flex: 1 }} edges={withTabBar || footer ? ['top'] : ['top', 'bottom']}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
            refreshControl={refreshControl as React.ComponentProps<typeof ScrollView>['refreshControl']}
            contentContainerStyle={wide
              ? { paddingHorizontal: 28, paddingTop: 36, paddingBottom: 48, gap: 18, width: '100%', maxWidth: 1456 }
              : { paddingHorizontal: SIDE, paddingTop: 14, paddingBottom: withTabBar ? tabBarHeight + 24 : 32, gap: 14, width: '100%', maxWidth: COLUMN, alignSelf: 'center' }}
          >
            {children}
          </ScrollView>
          {footer ? (
            <SafeAreaView edges={['bottom']} style={{ backgroundColor: c.bar, borderTopWidth: 1, borderTopColor: c.line }}>
              <View style={{ paddingHorizontal: SIDE, paddingTop: 12, paddingBottom: 12, gap: 8, width: '100%', maxWidth: COLUMN, alignSelf: 'center' }}>{footer}</View>
            </SafeAreaView>
          ) : null}
        </SafeAreaView>
      </View>
    </View>
  );
}

export function BackCircle({ onPress }: { onPress?: () => void }) {
  const c = useSimpleColors();
  const router = useRouter();
  const back = onPress ?? (() => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as never)));
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={back} hitSlop={4} style={(state) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: state.pressed || isHovered(state) ? c.softPress : c.back })}>
      <ChevronLeft size={21} color={c.text} strokeWidth={2.2} />
    </Pressable>
  );
}

export function Title({ children, style }: { children: React.ReactNode; style?: object }) {
  const c = useSimpleColors();
  return <Text accessibilityRole="header" style={[{ color: c.text, fontSize: 20, lineHeight: 24, fontWeight: '600', letterSpacing: -0.4 }, style]}>{children}</Text>;
}

/** The figures strip from the top of Customers on a computer: one card split into columns. */
export interface StatTile { label: string; value: string; sub: string; dot?: string; money?: boolean; onPress?: () => void }
export function StatStrip({ tiles }: { tiles: StatTile[] }) {
  const palette = usePaymentsPalette();
  return (
    <View style={{ flexDirection: 'row', borderRadius: 20, backgroundColor: palette.card, borderWidth: 1, borderColor: palette.border, overflow: 'hidden' }}>
      {tiles.map((tile, index) => (
        <Pressable
          key={tile.label}
          accessibilityRole={tile.onPress ? 'button' : undefined}
          disabled={!tile.onPress}
          onPress={tile.onPress}
          style={(state) => ({ flex: index === 0 ? 1.3 : 1, minWidth: 0, gap: 4, paddingVertical: 18, paddingHorizontal: 22, borderLeftWidth: index === 0 ? 0 : 1, borderLeftColor: palette.hairline, justifyContent: 'center', backgroundColor: tile.onPress && isHovered(state) ? palette.cardHover : 'transparent' })}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {tile.dot ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: tile.dot }} /> : null}
            <Text style={{ color: palette.muted, fontSize: 12, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' }} numberOfLines={1}>{tile.label}</Text>
          </View>
          {tile.money
            ? <MoneyText style={{ color: palette.text, fontSize: index === 0 ? 28 : 24, letterSpacing: -0.5 }} numberOfLines={1}>{tile.value}</MoneyText>
            : <Text style={{ color: palette.text, fontSize: index === 0 ? 28 : 22, fontWeight: '600', letterSpacing: -0.5, fontVariant: ['tabular-nums'] }}>{tile.value}</Text>}
          <Text style={{ color: palette.faint, fontSize: 13 }} numberOfLines={1}>{tile.sub}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** A tab's page title (Home, Invoices): the same 24px Public Sans Bold as Customers and More. */
export function PageTitle({ children, style, numberOfLines }: { children: React.ReactNode; style?: object; numberOfLines?: number }) {
  const c = useSimpleColors();
  const heading = usePageHeadingStyle(true);
  return <Text accessibilityRole="header" numberOfLines={numberOfLines} style={[{ color: c.text }, heading, style]}>{children}</Text>;
}

/** Back button and a title, in one row. */
export function TopBar({ title, onBack, right }: { title?: string; onBack?: () => void; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <BackCircle onPress={onBack} />
      <View style={{ flex: 1, minWidth: 0 }}>{title ? <Title>{title}</Title> : null}</View>
      {right}
    </View>
  );
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  const c = useSimpleColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 6 }}>
      <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>{children}</Text>
      {action}
    </View>
  );
}

export function Muted({ children, style }: { children: React.ReactNode; style?: object }) {
  const c = useSimpleColors();
  return <Text style={[{ color: c.muted, fontSize: 15, lineHeight: 21 }, style]}>{children}</Text>;
}

export function Panel({ children, gap = 10, padding = 18, style }: { children: React.ReactNode; gap?: number; padding?: number; style?: object }) {
  const c = useSimpleColors();
  return <View style={[{ backgroundColor: c.card, borderWidth: 1, borderColor: c.line, borderRadius: 22, padding, gap }, style]}>{children}</View>;
}

/** A card of tappable rows split by thin lines. */
export function ListPanel({ children }: { children: React.ReactNode }) {
  const c = useSimpleColors();
  const rows = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={{ backgroundColor: c.card, borderWidth: 1, borderColor: c.line, borderRadius: 22, overflow: 'hidden' }}>
      {rows.map((row, index) => <View key={index} style={{ borderTopWidth: index ? 1 : 0, borderTopColor: c.line }}>{row}</View>)}
    </View>
  );
}

export type ChipTone = 'good' | 'warn' | 'plain' | 'closed';

export function StatusChip({ label, tone, big = false }: { label: string; tone: ChipTone; big?: boolean }) {
  const c = useSimpleColors();
  const colors: Record<ChipTone, [string, string]> = c.dark
    ? { good: ['#2D301C', '#D5E057'], warn: ['#43331A', '#F5B041'], plain: ['#30312C', '#D8D9D0'], closed: ['#262722', '#8C8D84'] }
    : { good: ['rgba(151,169,30,0.16)', '#5B6A0E'], warn: ['rgba(224,162,58,0.18)', '#8F560A'], plain: ['#EEEEE8', '#55564E'], closed: ['#F0F0EC', '#8A8A84'] };
  const [bg, ink] = colors[tone];
  return (
    <View style={{ alignSelf: 'flex-end', paddingHorizontal: big ? 13 : 9, paddingVertical: big ? 6 : 3, borderRadius: 99, backgroundColor: bg }}>
      <Text style={{ color: ink, fontSize: big ? 13 : 12, fontWeight: '600' }} numberOfLines={1}>{label}</Text>
    </View>
  );
}

/** Marks an invoice that belongs to a booking, beside the customer's name in the invoice lists. */
export function BookingTag() {
  const c = useSimpleColors();
  return (
    <View accessibilityLabel="From a booking" style={{ flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 99, borderWidth: 1, borderColor: c.palette.border }}>
      <CalendarDays size={11} color={c.muted} strokeWidth={2.2} />
      <Text style={{ color: c.muted, fontSize: 11, fontWeight: '600' }}>Booking</Text>
    </View>
  );
}

/** Whether a send is noted on the invoice: WhatsApp, email or a reminder. */
export const wasSent = (invoice: Pick<Quote, 'activity'>) => (invoice.activity ?? []).some((entry) => /^(Sent |Invoice emailed|Reminder sent|Balance reminder|Balance request)/.test(entry.text));

export const invoiceChip = (invoice: Quote): { label: string; tone: ChipTone } => {
  if (invoice.voidedAt) return { label: 'Voided', tone: 'closed' };
  const stage = invoiceStage(invoice);
  if (stage === 'paid') return { label: 'Paid in full', tone: 'good' };
  if (stage === 'deposit_paid') return { label: 'Deposit paid', tone: 'good' };
  if (stage === 'check') return { label: 'Check payment', tone: 'warn' };
  if (stage === 'closed') return { label: 'Cancelled', tone: 'closed' };
  return wasSent(invoice) ? { label: 'Not paid yet', tone: 'warn' } : { label: 'Not sent', tone: 'plain' };
};

/** One invoice in a list: who, what for, the total and where it is. */
export function DocRow({ invoice, formatMoney, onPress }: { invoice: Quote; formatMoney: (value: number) => string; onPress: () => void }) {
  const c = useSimpleColors();
  const chip = invoiceChip(invoice);
  const strong = useLiteTableText();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${invoice.customerName}, ${formatMoney(invoice.total)}, ${chip.label}`}
      onPress={onPress}
      style={(state) => ({ minHeight: 66, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: state.pressed || isHovered(state) ? c.soft : 'transparent', opacity: chip.tone === 'closed' ? 0.6 : 1 })}
    >
      <InitialsAvatar name={invoice.customerName} palette={c.palette} />
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <Text style={[strong, { color: c.text, flexShrink: 1 }]} numberOfLines={1}>{invoice.customerName}</Text>
          {invoice.bookingId ? <BookingTag /> : null}
        </View>
        <Text style={{ color: c.muted, fontSize: strong.fontSize }} numberOfLines={1}>{invoice.items.map((item) => item.name).join(', ')}</Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <Text style={[strong, { color: c.text, fontVariant: ['tabular-nums'] }]}>{formatMoney(invoice.total)}</Text>
        <StatusChip label={chip.label} tone={chip.tone} />
      </View>
    </Pressable>
  );
}

/** A row with a name on the left and an arrow on the right (customers, search results). */
export function ArrowRow({ title, sub, onPress }: { title: string; sub?: string; onPress: () => void }) {
  const c = useSimpleColors();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={(state) => ({ minHeight: 62, paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: state.pressed || isHovered(state) ? c.soft : 'transparent' })}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }} numberOfLines={1}>{title}</Text>
        {sub ? <Text style={{ color: c.muted, fontSize: 13 }} numberOfLines={1}>{sub}</Text> : null}
      </View>
      <ChevronRight size={18} color={c.muted} strokeWidth={2} />
    </Pressable>
  );
}

export function BigButton({ label, onPress, kind = 'lime', Icon, busy = false, disabled = false, small = false }: {
  label: string; onPress: () => void; kind?: 'lime' | 'soft' | 'ghost'; Icon?: LucideIcon; busy?: boolean; disabled?: boolean; small?: boolean;
}) {
  const c = useSimpleColors();
  const buttonLabel = useBricolageButtonLabel();
  const ink = kind === 'lime' ? FYLL_LIME_INK : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={(state) => ({
        minHeight: small ? 44 : 52, borderRadius: 999, paddingHorizontal: small ? 16 : 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9,
        backgroundColor: kind === 'lime' ? (isHovered(state) ? FYLL_LIME_HOVER : FYLL_LIME) : kind === 'soft' ? (state.pressed || isHovered(state) ? c.softPress : c.soft) : 'transparent',
        opacity: disabled ? 0.45 : state.pressed ? 0.85 : 1,
      })}
    >
      {busy ? <ActivityIndicator size="small" color={ink} /> : Icon ? <Icon size={small ? 16 : 19} color={ink} strokeWidth={2.2} /> : null}
      <Text style={[{ color: ink, fontSize: small ? 15 : 16 }, buttonLabel]}>{label}</Text>
    </Pressable>
  );
}

/** A choice pill: the picked one is filled. */
export function ChoicePill({ label, on, onPress, fill = false }: { label: string; on: boolean; onPress: () => void; fill?: boolean }) {
  const c = useSimpleColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={(state) => ({ flex: fill ? 1 : undefined, minHeight: 46, paddingHorizontal: fill ? 0 : 15, borderRadius: 999, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: on ? c.palette.inverseBg : c.fieldEdge, backgroundColor: on ? c.palette.inverseBg : state.pressed || isHovered(state) ? c.soft : c.fieldBg })}
    >
      <Text style={{ color: on ? c.palette.inverseText : c.text, fontSize: 15, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

export function ProgressBar({ percent, height = 10 }: { percent: number; height?: number }) {
  const c = useSimpleColors();
  const width = `${Math.max(0, Math.min(100, percent))}%` as const;
  return (
    <View style={{ height, borderRadius: 99, backgroundColor: c.track, overflow: 'hidden' }}>
      <View style={{ height: '100%', width, borderRadius: 99, backgroundColor: FYLL_LIME }} />
    </View>
  );
}

export function KeyValue({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  const c = useSimpleColors();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 14 }}>
      <Text style={{ color: strong ? c.text : c.muted, fontSize: strong ? 18 : 15, fontWeight: strong ? '700' : '400' }}>{label}</Text>
      <Text style={{ flexShrink: 1, textAlign: 'right', color: c.text, fontSize: strong ? 18 : 15, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{value}</Text>
    </View>
  );
}

export function Divider() {
  const c = useSimpleColors();
  return <View style={{ height: 1, backgroundColor: c.line }} />;
}

/** A text box with a lime outline while typing. */
export function SimpleInput({ style, ...input }: TextInputProps) {
  const c = useSimpleColors();
  const [focused, setFocused] = useState<boolean>(false);
  return (
    <TextInput
      placeholderTextColor={c.dark ? '#8F9087' : '#9A9A92'}
      {...input}
      onFocus={(event) => { setFocused(true); input.onFocus?.(event); }}
      onBlur={(event) => { setFocused(false); input.onBlur?.(event); }}
      style={[
        { minHeight: 50, borderRadius: 16, borderWidth: focused ? 2 : 1, borderColor: focused ? FYLL_LIME : c.fieldEdge, backgroundColor: c.fieldBg, color: c.text, paddingHorizontal: focused ? 13 : 14, fontSize: 16 },
        Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
        style,
      ]}
    />
  );
}

/** Lime "Pays now" and the balance under it, in a tinted box. */
export function PaysNowBox({ now, later, nowLabel = 'Pays now', laterLabel = 'Balance later' }: { now: string; later: string; nowLabel?: string; laterLabel?: string }) {
  const c = useSimpleColors();
  return (
    <View style={{ borderRadius: 16, backgroundColor: c.limeBox, paddingHorizontal: 15, paddingVertical: 13, gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
        <Text style={{ color: c.text, fontSize: 15 }}>{nowLabel}</Text>
        <Text style={{ color: c.lime, fontSize: 18, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{now}</Text>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
        <Text style={{ color: c.muted, fontSize: 15 }}>{laterLabel}</Text>
        <Text style={{ color: c.text, fontSize: 15, fontVariant: ['tabular-nums'] }}>{later}</Text>
      </View>
    </View>
  );
}

export const firstNameOf = (name: string) => name.trim().split(/\s+/)[0] || 'them';
