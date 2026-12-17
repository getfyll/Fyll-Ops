import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { AppModeCard } from '@/components/lite/AppModeCard';
import { isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { useTabBarHeight } from '@/lib/useTabBarHeight';

export type LiteMoreRow = { key: string; title: string; detail: string; Icon: LucideIcon; onPress: () => void };

// Fyll Lite's More tab: the few settings a small seller needs, then the switch to the full app.
export function LiteMore({ rows }: { rows: LiteMoreRow[] }) {
  const palette = usePaymentsPalette();
  const tabBarHeight = useTabBarHeight();
  return (
    <View style={{ flex: 1, backgroundColor: palette.page }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 24, paddingBottom: tabBarHeight + 24, gap: 20, width: '100%', maxWidth: 720 }}>
          <Text style={{ color: palette.text, fontSize: 22, fontWeight: '700' }}>More</Text>
          <View style={{ borderRadius: 26, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, overflow: 'hidden' }}>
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
          <AppModeCard />
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
