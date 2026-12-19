import React, { useMemo, useState } from 'react';
import { Platform, Pressable, Text, View, type TextStyle } from 'react-native';
import { useFonts, PublicSans_600SemiBold } from '@expo-google-fonts/public-sans';
import { ChevronRight } from 'lucide-react-native';
import { SkeletonBox } from '@/components/SkeletonLoader';
import { InitialsAvatar, isHovered, usePaymentsPalette, type PaymentsPalette } from '@/components/payments/payments-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { groupLiteRows, type LiteRow, type LiteTone } from '@/lib/lite-rows';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';
import { useTabBarHeight } from '@/lib/useTabBarHeight';

const PAGE_SIZE = 40;

/** The same page edges as Customers and the rest of the app, so every Fyll Lite page lines up. */
export function useLitePageStyle() {
  const { isDesktop } = useBreakpoint();
  const tabBarHeight = useTabBarHeight();
  return {
    paddingHorizontal: isDesktop ? 28 : 16,
    paddingTop: isDesktop ? 36 : 14,
    paddingBottom: isDesktop ? 48 : tabBarHeight + 24,
    gap: 20,
    width: '100%',
    maxWidth: isDesktop ? 1456 : Platform.OS === 'web' ? 760 : undefined,
    alignSelf: isDesktop ? 'flex-start' : 'center',
  } as const;
}

const EXTRA_TONES: Record<'blue' | 'teal' | 'purple', { dark: { ink: string; bg: string }; light: { ink: string; bg: string } }> = {
  blue: { dark: { ink: '#8AB4F8', bg: 'rgba(138,180,248,0.14)' }, light: { ink: '#2457A6', bg: 'rgba(36,87,166,0.10)' } },
  teal: { dark: { ink: '#6FD6C4', bg: 'rgba(111,214,196,0.14)' }, light: { ink: '#0F766E', bg: 'rgba(15,118,110,0.10)' } },
  purple: { dark: { ink: '#C3A6F5', bg: 'rgba(195,166,245,0.14)' }, light: { ink: '#6B3FB8', bg: 'rgba(107,63,184,0.10)' } },
};
export const liteToneColors = (palette: PaymentsPalette, tone: LiteTone): { ink: string; bg: string } => (
  tone === 'blue' || tone === 'teal' || tone === 'purple' ? EXTRA_TONES[tone][palette.isDark ? 'dark' : 'light'] : palette.tones[tone]
);

/** Table text in Fyll Lite: 12 on phones, 14 on computers, never heavier than 600. */
export function useLiteTableText(): TextStyle & { fontSize: number } {
  const { isDesktop } = useBreakpoint();
  const [fontLoaded] = useFonts({ PublicSans_600SemiBold });
  const fontSize = isDesktop ? 14 : 12;
  // The font file is already 600, so no extra weight goes on top of it.
  return fontLoaded ? { fontSize, fontFamily: 'PublicSans_600SemiBold', fontWeight: '400' } : { fontSize, fontWeight: '600' };
}

// The one kind of row in Fyll Lite: bills, orders and customers. Two lines on a phone, columns on a computer.
export function LiteRows({ rows, onOpen }: { rows: LiteRow[]; onOpen: (id: string) => void }) {
  const palette = usePaymentsPalette();
  const { isDesktop } = useBreakpoint();
  const { formatMoney } = useBusinessCurrency();
  const strong = useLiteTableText();
  return (
    <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, overflow: 'hidden' }}>
      {rows.map((row, index) => {
        const name = <Text style={[strong, { color: palette.text }]} numberOfLines={1}>{row.name}</Text>;
        const detail = <Text style={{ color: palette.muted, fontSize: strong.fontSize }} numberOfLines={1}>{row.detail}</Text>;
        const label = (
          <View style={{ alignSelf: isDesktop ? 'flex-start' : 'flex-end', height: isDesktop ? 24 : 20, paddingHorizontal: isDesktop ? 10 : 8, borderRadius: 999, justifyContent: 'center', backgroundColor: liteToneColors(palette, row.tone).bg }}>
            <Text style={[strong, { color: liteToneColors(palette, row.tone).ink, fontSize: isDesktop ? 12 : 10 }]} numberOfLines={1}>{row.label}</Text>
          </View>
        );
        const amount = <Text style={[strong, { color: palette.text, fontVariant: ['tabular-nums'] }]} numberOfLines={1}>{formatMoney(row.amount)}</Text>;
        return (
          <Pressable
            key={row.id}
            accessibilityRole="button"
            onPress={() => onOpen(row.id)}
            style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: isDesktop ? 16 : 12, minHeight: 66, paddingVertical: 12, paddingHorizontal: isDesktop ? 22 : 16, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: palette.hairline, backgroundColor: isHovered(state) || state.pressed ? palette.cardHover : 'transparent' })}
          >
            <InitialsAvatar name={row.name} palette={palette} />
            {isDesktop ? (
              <>
                <View style={{ flex: 1.4, minWidth: 0 }}>{name}</View>
                <View style={{ flex: 1.8, minWidth: 0 }}>{detail}</View>
                <View style={{ width: 130 }}>{label}</View>
                <View style={{ width: 140, alignItems: 'flex-end' }}>{amount}</View>
                <ChevronRight size={16} color={palette.faint} strokeWidth={2} />
              </>
            ) : (
              <>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>{name}{detail}</View>
                <View style={{ alignItems: 'flex-end', gap: 2 }}>{amount}{label}</View>
              </>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

// Bills and orders: a date, then everything made that day.
export function LiteRowList({ rows, actionTitle = '', isLoading, emptyTitle, emptyHint, onEmptyPress, onOpen }: {
  rows: LiteRow[];
  actionTitle?: string;
  isLoading: boolean;
  emptyTitle: string;
  emptyHint: string;
  onEmptyPress?: () => void;
  onOpen: (id: string) => void;
}) {
  const palette = usePaymentsPalette();
  const buttonLabel = useBricolageButtonLabel();
  const { isDesktop } = useBreakpoint();
  const [limit, setLimit] = useState<number>(PAGE_SIZE);
  const groups = useMemo(() => groupLiteRows(rows, actionTitle, limit), [rows, actionTitle, limit]);
  const cardStyle = { borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, overflow: 'hidden' } as const;

  if (isLoading) {
    return <View style={[cardStyle, { padding: 16, gap: 16 }]}>{[0, 1, 2].map((key) => <SkeletonBox key={key} width="100%" height={38} />)}</View>;
  }
  if (groups.length === 0) {
    return (
      <Pressable accessibilityRole={onEmptyPress ? 'button' : undefined} disabled={!onEmptyPress} onPress={onEmptyPress} style={[cardStyle, { padding: 24, gap: 4 }]}>
        <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600', textAlign: 'center' }}>{emptyTitle}</Text>
        <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' }}>{emptyHint}</Text>
      </Pressable>
    );
  }
  return (
    <>
      {groups.map((group) => (
        <View key={group.key} style={{ gap: 10 }}>
          <Text style={{ color: palette.muted, fontSize: isDesktop ? 12 : 10, fontWeight: '600' }}>{group.title}</Text>
          <LiteRows rows={group.rows} onOpen={onOpen} />
        </View>
      ))}
      {rows.length > limit ? (
        <Pressable accessibilityRole="button" onPress={() => setLimit((current) => current + PAGE_SIZE)} style={{ height: 46, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={[{ color: palette.limeOnSurface, fontSize: 14 }, buttonLabel]}>Show more</Text>
        </Pressable>
      ) : null}
    </>
  );
}
