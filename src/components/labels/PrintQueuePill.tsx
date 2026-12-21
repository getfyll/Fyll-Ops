import React from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronRight, Printer } from 'lucide-react-native';
import { FYLL_LIME, FYLL_LIME_INK } from '@/components/payments/payments-ui';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { isBusinessFeatureEnabled } from '@/lib/feature-access';
import { useFyllPrintQueueCount } from '@/lib/useFyllPrintQueueCount';
import { shouldHideMobileTabBar, useMobileNavMetrics } from '@/lib/tab-bar-style';
import { useBreakpoint } from '@/lib/useBreakpoint';

// Floating "labels ready" button on Home, Orders and Inventory, so the Fyll Print queue can be
// printed from wherever you are. Sits bottom-left, clear of each page's round add button.
export function PrintQueuePill() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { isDesktop, isMobile } = useBreakpoint();
  const navMetrics = useMobileNavMetrics();
  const { featureAccess } = useBusinessSettings();
  const count = useFyllPrintQueueCount();

  const path = pathname.split('?')[0] ?? '';
  const showsHere = path === '/' || path.startsWith('/orders') || path.startsWith('/inventory');
  if (!showsHere || count === 0 || !isBusinessFeatureEnabled(featureAccess, 'fyllPrint')) return null;

  const tabBarHidden = !isMobile || shouldHideMobileTabBar(pathname);
  const bottom = isDesktop
    ? 24
    : tabBarHidden
      ? insets.bottom + 16
      : 28 + Math.max(14, insets.bottom + 6) + navMetrics.barHeight + 12;

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: isMobile ? 16 : 24, bottom }}>
      <Pressable
        onPress={() => router.push('/fyll-print' as never)}
        accessibilityRole="button"
        accessibilityLabel={`${count} label${count === 1 ? '' : 's'} ready. Open Fyll Print`}
        className="active:opacity-85"
        style={[
          {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            height: 46,
            paddingLeft: 8,
            paddingRight: 14,
            borderRadius: 999,
            backgroundColor: FYLL_LIME,
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.35)',
            shadowColor: FYLL_LIME,
            shadowOpacity: 0.35,
            shadowRadius: 14,
            shadowOffset: { width: 0, height: 6 },
            elevation: 6,
          },
          Platform.OS === 'web' ? ({ boxShadow: '0 8px 26px rgba(213,224,87,0.35), 0 2px 8px rgba(0,0,0,0.25)' } as object) : null,
        ]}
      >
        <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: FYLL_LIME_INK, alignItems: 'center', justifyContent: 'center' }}>
          <Printer size={15} color={FYLL_LIME} strokeWidth={2.2} />
        </View>
        <Text style={{ color: FYLL_LIME_INK, fontSize: 14, fontWeight: '600' }}>
          {count} to print
        </Text>
        <ChevronRight size={16} color={FYLL_LIME_INK} strokeWidth={2.2} />
      </Pressable>
    </View>
  );
}
