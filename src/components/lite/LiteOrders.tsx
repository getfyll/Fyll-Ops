import React, { useMemo } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { SkeletonBox } from '@/components/SkeletonLoader';
import { isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { getFulfillmentEffectiveEta } from '@/lib/fulfillment';
import { groupLiteOrders, type LiteOrderGroup } from '@/lib/lite-orders';
import useAuthStore from '@/lib/state/auth-store';
import useFyllStore, { type Order } from '@/lib/state/fyll-store';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useTabBarHeight } from '@/lib/useTabBarHeight';

const shortDate = (date: Date) => date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

// Fyll Lite's Orders tab: what still needs making, what is out, and what is done.
export function LiteOrders() {
  const palette = usePaymentsPalette();
  const router = useRouter();
  const { isDesktop } = useBreakpoint();
  const tabBarHeight = useTabBarHeight();
  const { formatMoney } = useBusinessCurrency();
  const businessId = useAuthStore((s) => s.businessId);
  const isOfflineMode = useAuthStore((s) => s.isOfflineMode);
  const orders = useFyllStore((s) => s.orders);
  const statuses = useFyllStore((s) => s.orderStatuses);
  const hasOrders = useFyllStore((s) => s.hasVerifiedOrdersData);
  const groups = useMemo(() => groupLiteOrders(orders, statuses), [orders, statuses]);
  const isLoading = Boolean(businessId) && !isOfflineMode && !hasOrders && orders.length === 0;

  const note = (order: Order, group: LiteOrderGroup['key']) => {
    if (group !== 'processing') {
      const changed = new Date(order.updatedAt ?? order.createdAt);
      return { text: Number.isNaN(changed.getTime()) ? '' : shortDate(changed), late: false };
    }
    const eta = getFulfillmentEffectiveEta(order);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (eta < today) return { text: `Late, was ${shortDate(eta)}`, late: true };
    return { text: eta.toDateString() === today.toDateString() ? 'Today' : shortDate(eta), late: false };
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.page }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 24, paddingBottom: isDesktop ? 48 : tabBarHeight + 24, gap: 22, width: '100%', maxWidth: 720, alignSelf: isDesktop ? 'center' : undefined }}>
          <Text style={{ color: palette.text, fontSize: 22, fontWeight: '700' }}>Orders</Text>
          {isLoading ? (
            <View style={{ gap: 14 }}>{[0, 1, 2].map((key) => <SkeletonBox key={key} width="100%" height={56} rounded="xl" />)}</View>
          ) : groups.length === 0 ? (
            <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, padding: 24, gap: 4 }}>
              <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600', textAlign: 'center' }}>No orders yet</Text>
              <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' }}>When a bill is paid, tap Money received and the order shows here.</Text>
            </View>
          ) : groups.map((group) => (
            <View key={group.key} style={{ gap: 10 }}>
              <Text style={{ color: palette.text, fontSize: 16, fontWeight: '600' }}>{group.title}</Text>
              <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, overflow: 'hidden' }}>
                {group.orders.map((order, index) => {
                  const when = note(order, group.key);
                  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0) + (order.services?.length ?? 0);
                  return (
                    <Pressable
                      key={order.id}
                      accessibilityRole="button"
                      onPress={() => router.push(`/order/${order.id}` as never)}
                      style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 66, paddingVertical: 12, paddingHorizontal: 16, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: palette.hairline, backgroundColor: isHovered(state) || state.pressed ? palette.cardHover : 'transparent' })}
                    >
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }} numberOfLines={1}>{order.customerName || 'Customer'}</Text>
                        <Text style={{ color: palette.muted, fontSize: 13 }} numberOfLines={1}>{itemCount === 1 ? '1 item' : `${itemCount} items`}</Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 2 }}>
                        <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{formatMoney(order.totalAmount)}</Text>
                        <Text style={{ color: when.late ? palette.danger : palette.muted, fontSize: 13, fontWeight: '600' }}>{when.text}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
