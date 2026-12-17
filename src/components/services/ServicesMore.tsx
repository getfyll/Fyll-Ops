import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useTabBarHeight } from '@/lib/useTabBarHeight';

// Fyll Services' More tab: only the settings a service business needs.
export function ServicesMore({ rows }: { rows: { key: string; title: string; detail: string; Icon: LucideIcon; onPress: () => void }[] }) {
  const palette = usePaymentsPalette();
  const { isMobile } = useBreakpoint();
  const tabBarHeight = useTabBarHeight();
  return (
    <View style={{ flex: 1, backgroundColor: palette.page }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: isMobile ? 20 : 32, paddingTop: 24, paddingBottom: tabBarHeight + 24, gap: 22, width: '100%', maxWidth: 760 }}>
          <Text style={{ color: palette.text, fontSize: 22, fontWeight: '600' }}>More</Text>
          <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, overflow: 'hidden' }}>
            {rows.map((row, index) => (
              <Pressable key={row.key} accessibilityRole="button" onPress={row.onPress} style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 68, paddingHorizontal: 18, paddingVertical: 12, borderTopWidth: index ? 1 : 0, borderTopColor: palette.hairline, backgroundColor: isHovered(state) || state.pressed ? palette.cardHover : 'transparent' })}>
                <row.Icon size={19} color={palette.muted} strokeWidth={2} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>{row.title}</Text>
                  <Text style={{ color: palette.muted, fontSize: 13 }} numberOfLines={1}>{row.detail}</Text>
                </View>
                <ChevronRight size={18} color={palette.faint} strokeWidth={2.2} />
              </Pressable>
            ))}
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
