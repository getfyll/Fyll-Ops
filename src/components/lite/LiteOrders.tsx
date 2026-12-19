import React, { useMemo } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { LiteRowList, useLitePageStyle } from '@/components/lite/LiteRowList';
import { usePaymentsPalette } from '@/components/payments/payments-ui';
import { buildLiteOrderRows } from '@/lib/lite-orders';
import { usePageHeadingStyle } from '@/lib/page-heading';
import useAuthStore from '@/lib/state/auth-store';
import useFyllStore from '@/lib/state/fyll-store';
import { useBreakpoint } from '@/lib/useBreakpoint';

// Fyll Lite's Orders tab: the same list as Bills. Every order sits under the date it was made; late ones are marked.
export function LiteOrders() {
  const palette = usePaymentsPalette();
  const router = useRouter();
  const pageStyle = useLitePageStyle();
  const headingStyle = usePageHeadingStyle(useBreakpoint().isMobile);
  const businessId = useAuthStore((s) => s.businessId);
  const isOfflineMode = useAuthStore((s) => s.isOfflineMode);
  const orders = useFyllStore((s) => s.orders);
  const statuses = useFyllStore((s) => s.orderStatuses);
  const hasOrders = useFyllStore((s) => s.hasVerifiedOrdersData);
  const rows = useMemo(() => buildLiteOrderRows(orders, statuses), [orders, statuses]);

  return (
    <View style={{ flex: 1, backgroundColor: palette.page }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={pageStyle}>
          <Text style={{ color: palette.text, ...headingStyle }}>Orders</Text>
          <LiteRowList
            rows={rows}
            isLoading={Boolean(businessId) && !isOfflineMode && !hasOrders && orders.length === 0}
            emptyTitle="No orders yet"
            emptyHint="When a bill is paid, tap Payment received and the order shows here."
            onOpen={(id) => router.push(`/order/${id}` as never)}
          />
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
