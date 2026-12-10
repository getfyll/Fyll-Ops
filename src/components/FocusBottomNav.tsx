import React from 'react';
import { FYLL_LIME, FYLL_LIME_INK } from '@/components/payments/payments-ui';
import { Platform, Pressable, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { useMobileNavMetrics } from '@/lib/tab-bar-style';
import { LayoutDashboard } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeColors } from '@/lib/theme';

export type FocusNavItem = {
  key: string;
  label: string;
  Icon: LucideIcon;
  active?: boolean;
  // Small red count on the icon (for example open issues).
  badge?: number;
  onPress: () => void;
};

// The bottom nav for pages that are a task of their own (Fyll Print, Finance): a round Home button on the left, then a
// pill with that area's places. The page you are on is highlighted like on the main nav.
export function FocusBottomNav({ items, onHome }: { items: FocusNavItem[]; onHome: () => void }) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const isLight = colors.text.primary !== '#FFFFFF';
  const nav = useMobileNavMetrics();
  const tabBarHeight = nav.barHeight;
  const glassStyle = {
    overflow: 'hidden' as const,
    borderWidth: 1,
    borderColor: isLight ? 'rgba(255, 255, 255, 0.72)' : 'rgba(255, 255, 255, 0.12)',
    backgroundColor: isLight ? 'rgba(255, 255, 255, 0.9)' : 'rgba(24, 24, 24, 0.9)',
    shadowColor: '#000000',
    shadowOpacity: isLight ? 0.14 : 0.28,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 18,
  };
  const blurIntensity = Platform.OS === 'ios' ? 38 : 26;
  const noWebFocus = Platform.OS === 'web' ? ({ outlineStyle: 'none', outlineWidth: 0, outlineColor: 'transparent' } as any) : null;

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 28,
        zIndex: 200,
        elevation: 200,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: nav.sideInset,
        paddingBottom: Math.max(14, insets.bottom + 6),
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Home"
        onPress={onHome}
        style={{ width: tabBarHeight, height: tabBarHeight, borderRadius: tabBarHeight / 2, ...glassStyle }}
      >
        <BlurView
          intensity={blurIntensity}
          tint={isLight ? 'light' : 'dark'}
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 7, paddingBottom: Platform.OS === 'ios' ? 12 : 8 }}
        >
          <View style={{ width: nav.pillWidth, height: nav.pillHeight, marginTop: 2, alignItems: 'center', justifyContent: 'center' }}>
            <LayoutDashboard size={nav.iconSize} color={colors.tabBar.inactive} strokeWidth={2} />
          </View>
          <Text style={{ color: colors.tabBar.inactive, fontSize: nav.labelSize, fontWeight: '600', lineHeight: nav.labelLineHeight, height: nav.labelLineHeight }}>Home</Text>
        </BlurView>
      </Pressable>
      <View style={{ flex: 1, height: tabBarHeight, borderRadius: 999, ...glassStyle }}>
        <BlurView
          intensity={blurIntensity}
          tint={isLight ? 'light' : 'dark'}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingTop: 7, paddingBottom: Platform.OS === 'ios' ? 12 : 8, paddingHorizontal: 6 }}
        >
          {items.map((item) => {
            const color = item.active ? colors.tabBar.active : colors.tabBar.inactive;
            return (
              <Pressable
                key={item.key}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                accessibilityState={{ selected: Boolean(item.active) }}
                onPress={item.onPress}
                style={{ flex: 1, height: nav.itemHeight, alignItems: 'center', justifyContent: 'center', ...(noWebFocus ?? {}) }}
              >
                <View style={{ width: nav.pillWidth, height: nav.pillHeight, marginTop: 2, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: item.active ? FYLL_LIME : 'transparent' }}>
                  <item.Icon size={nav.iconSize} color={item.active ? FYLL_LIME_INK : color} strokeWidth={item.active ? 2.5 : 2} />
                  {item.badge && item.badge > 0 ? (
                    <View style={{ position: 'absolute', top: 2, right: 6, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EF4444' }}>
                      <Text style={{ color: '#FFFFFF', fontSize: 9, fontWeight: '700' }}>{item.badge > 99 ? '99+' : item.badge}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={{ color, fontSize: nav.labelSize, fontWeight: item.active ? '700' : '600', lineHeight: nav.labelLineHeight, height: nav.labelLineHeight }}>{item.label}</Text>
              </Pressable>
            );
          })}
        </BlurView>
      </View>
    </View>
  );
}
