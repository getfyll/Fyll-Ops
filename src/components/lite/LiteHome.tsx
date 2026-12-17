import React, { useMemo } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react-native';
import { FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, InitialsAvatar, MoneyText, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { SkeletonBox } from '@/components/SkeletonLoader';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { buildLiteBillRows, sumReceivedThisWeek } from '@/lib/lite-bills';
import { POLL_MS } from '@/lib/polling';
import { fetchSocialCheckoutDrafts, getSocialCheckoutQueryKey } from '@/lib/social-checkout-query';
import useAuthStore from '@/lib/state/auth-store';
import useFyllStore from '@/lib/state/fyll-store';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';
import { useTabBarHeight } from '@/lib/useTabBarHeight';

const MAX_ROWS = 40;

// The whole of Fyll Lite's first screen: what came in this week, one button, and the list of bills.
export function LiteHome() {
  const palette = usePaymentsPalette();
  const buttonLabel = useBricolageButtonLabel();
  const router = useRouter();
  const { isDesktop } = useBreakpoint();
  const tabBarHeight = useTabBarHeight();
  const { businessName } = useBusinessSettings();
  const { formatMoney } = useBusinessCurrency();
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const orders = useFyllStore((s) => s.orders);
  const billsQuery = useQuery({
    queryKey: getSocialCheckoutQueryKey(businessId),
    enabled: Boolean(businessId),
    queryFn: () => fetchSocialCheckoutDrafts(businessId!),
    refetchInterval: POLL_MS.payments,
  });
  const drafts = billsQuery.data;
  const rows = useMemo(() => buildLiteBillRows(drafts ?? [], orders), [drafts, orders]);
  const received = useMemo(() => sumReceivedThisWeek(drafts ?? []), [drafts]);
  const newBill = () => router.push('/social-checkout/new' as never);

  return (
    <View style={{ flex: 1, backgroundColor: palette.page }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={billsQuery.isRefetching && !billsQuery.isLoading} onRefresh={() => { void billsQuery.refetch(); }} tintColor={palette.muted} />}
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 24, paddingBottom: isDesktop ? 48 : tabBarHeight + 24, gap: 20, width: '100%', maxWidth: 720, alignSelf: isDesktop ? 'center' : undefined }}
        >
          <Text style={{ color: palette.text, fontSize: 22, fontWeight: '700' }} numberOfLines={1}>{businessName || 'Your business'}</Text>

          <View style={{ borderRadius: 26, backgroundColor: '#1E1E1E', padding: 20, gap: 16 }}>
            <View style={{ gap: 2 }}>
              <Text style={{ color: '#C9CABF', fontSize: 14 }}>Received this week</Text>
              <MoneyText style={{ color: '#FFFFFF', fontSize: 34, lineHeight: 42 }} numberOfLines={1} adjustsFontSizeToFit>{drafts ? formatMoney(received) : '…'}</MoneyText>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={newBill}
              style={(state) => ({ height: 54, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: isHovered(state) ? FYLL_LIME_HOVER : FYLL_LIME, opacity: state.pressed ? 0.85 : 1 })}
            >
              <Plus size={18} color={FYLL_LIME_INK} strokeWidth={2.6} />
              <Text style={[{ color: FYLL_LIME_INK, fontSize: 16 }, buttonLabel]}>New bill</Text>
            </Pressable>
          </View>

          <View style={{ gap: 10 }}>
            <Text style={{ color: palette.text, fontSize: 16, fontWeight: '600' }}>Your bills</Text>
            <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, overflow: 'hidden' }}>
              {billsQuery.isLoading ? (
                <View style={{ padding: 16, gap: 16 }}>
                  {[0, 1, 2].map((key) => <SkeletonBox key={key} width="100%" height={38} />)}
                </View>
              ) : billsQuery.isError && !drafts ? (
                <Pressable accessibilityRole="button" onPress={() => { void billsQuery.refetch(); }} style={{ padding: 24, gap: 4 }}>
                  <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600', textAlign: 'center' }}>Could not load your bills</Text>
                  <Text style={{ color: palette.muted, fontSize: 14, textAlign: 'center' }}>Check your connection, then tap to try again.</Text>
                </Pressable>
              ) : rows.length === 0 ? (
                <View style={{ padding: 24, gap: 4 }}>
                  <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600', textAlign: 'center' }}>No bills yet</Text>
                  <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' }}>Tap New bill, type what they are buying, and send the link.</Text>
                </View>
              ) : rows.slice(0, MAX_ROWS).map((row, index) => (
                <Pressable
                  key={row.id}
                  accessibilityRole="button"
                  onPress={() => router.push(`/social-checkout/${row.id}` as never)}
                  style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 66, paddingVertical: 12, paddingHorizontal: 16, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: palette.hairline, backgroundColor: isHovered(state) || state.pressed ? palette.cardHover : 'transparent' })}
                >
                  <InitialsAvatar name={row.name} palette={palette} />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }} numberOfLines={1}>{row.name}</Text>
                    <Text style={{ color: palette.muted, fontSize: 13 }} numberOfLines={1}>{row.detail}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 2 }}>
                    <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{formatMoney(row.amount)}</Text>
                    <Text style={{ color: palette.tones[row.tone].ink, fontSize: 13, fontWeight: '600' }}>{row.label}</Text>
                  </View>
                </Pressable>
              ))}
            </View>
            {rows.length > MAX_ROWS ? (
              <Pressable accessibilityRole="button" onPress={() => router.push('/(tabs)/payments' as never)} style={{ height: 46, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={[{ color: palette.limeOnSurface, fontSize: 14 }, buttonLabel]}>See all bills</Text>
              </Pressable>
            ) : null}
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
