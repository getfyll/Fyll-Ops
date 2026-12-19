import { LegalFooter } from '@/components/LegalFooter';
import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { AppModeCard } from '@/components/lite/AppModeCard';
import { useLitePageStyle } from '@/components/lite/LiteRowList';
import { FYLL_LIME, FYLL_LIME_INK, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { usePageHeadingStyle } from '@/lib/page-heading';
import useFyllStore, { type ThemeMode } from '@/lib/state/fyll-store';
import { useBreakpoint } from '@/lib/useBreakpoint';

export type LiteMoreRow = { key: string; title: string; detail: string; Icon: LucideIcon; onPress: () => void };

// Fyll Lite's More tab: the few settings a small seller needs, then the switch to the full app.
export function LiteMore({ rows }: { rows: LiteMoreRow[] }) {
  const palette = usePaymentsPalette();
  const pageStyle = useLitePageStyle();
  const { isMobile, isDesktop } = useBreakpoint();
  const headingStyle = usePageHeadingStyle(isMobile);
  return (
    <View style={{ flex: 1, backgroundColor: palette.page }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={pageStyle}>
          <Text style={{ color: palette.text, ...headingStyle }}>More</Text>
          <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, overflow: 'hidden' }}>
            {rows.map((row, index) => (
              <Pressable
                key={row.key}
                accessibilityRole="button"
                onPress={row.onPress}
                style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 68, paddingHorizontal: 18, paddingVertical: 12, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: palette.hairline, backgroundColor: isHovered(state) || state.pressed ? palette.cardHover : 'transparent' })}
              >
                <View style={{ width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.nudgeBg }}>
                  <row.Icon size={18} color={palette.limeOnSurface} strokeWidth={2} />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>{row.title}</Text>
                  <Text style={{ color: palette.muted, fontSize: 13 }} numberOfLines={1}>{row.detail}</Text>
                </View>
                <ChevronRight size={18} color={palette.faint} strokeWidth={2.2} />
              </Pressable>
            ))}
          </View>
          <AppearanceCard />
          <AppModeCard />
          <View style={{ paddingTop: 16, paddingBottom: 8 }}>
            <LegalFooter align={isDesktop ? 'left' : 'center'} product="Lite" dark={palette.isDark} color={palette.faint} hoverColor={palette.muted} />
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const THEME_OPTIONS: { mode: ThemeMode; label: string }[] = [
  { mode: 'system', label: 'Auto' },
  { mode: 'light', label: 'Light' },
  { mode: 'dark', label: 'Dark' },
];

// Light or dark, or follow the phone: the same setting as Fyll Ops, as one pill switch.
function AppearanceCard() {
  const palette = usePaymentsPalette();
  const themeMode = useFyllStore((s) => s.themeMode);
  const setThemeMode = useFyllStore((s) => s.setThemeMode);
  return (
    <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, padding: 18, gap: 12 }}>
      <View style={{ gap: 2 }}>
        <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>Appearance</Text>
        <Text style={{ color: palette.muted, fontSize: 13 }}>Auto follows your phone's setting.</Text>
      </View>
      <View style={{ flexDirection: 'row', padding: 4, borderRadius: 999, backgroundColor: palette.softFill }}>
        {THEME_OPTIONS.map((option) => {
          const selected = themeMode === option.mode;
          return (
            <Pressable
              key={option.mode}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => setThemeMode(option.mode)}
              style={{ flex: 1, height: 40, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? FYLL_LIME : 'transparent' }}
            >
              <Text style={{ color: selected ? FYLL_LIME_INK : palette.textSoft, fontSize: 14, fontWeight: '600' }}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
