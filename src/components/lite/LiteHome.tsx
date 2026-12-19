import { BusinessConsoleCard } from '@/components/home/BusinessConsoleCard';
import React, { useMemo } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react-native';
import { FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, MoneyText, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { LiteRowList, useLitePageStyle } from '@/components/lite/LiteRowList';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { buildLiteBillRows, sumReceivedThisWeek } from '@/lib/lite-bills';
import { greetingFor } from '@/lib/lite-rows';
import { usePageHeadingStyle } from '@/lib/page-heading';
import { POLL_MS } from '@/lib/polling';
import { fetchSocialCheckoutDrafts, getSocialCheckoutQueryKey } from '@/lib/social-checkout-query';
import useAuthStore from '@/lib/state/auth-store';
import useFyllStore from '@/lib/state/fyll-store';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';

// The whole of Fyll Lite's first screen: a hello, what came in this week, one button, and the bills by date.
export function LiteHome() {
  const palette = usePaymentsPalette();
  const buttonLabel = useBricolageButtonLabel();
  const router = useRouter();
  const pageStyle = useLitePageStyle();
  const { isMobile, isDesktop } = useBreakpoint();
  const headingStyle = usePageHeadingStyle(isMobile);
  const { businessName } = useBusinessSettings();
  const { formatMoney } = useBusinessCurrency();
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const firstName = useAuthStore((s) => s.currentUser?.name?.trim().split(/\s+/)[0] ?? '');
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
  const loadFailed = billsQuery.isError && !drafts;
  const newBill = () => router.push('/social-checkout/new' as never);

  return (
    <View style={{ flex: 1, backgroundColor: palette.page }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={billsQuery.isRefetching && !billsQuery.isLoading} onRefresh={() => { void billsQuery.refetch(); }} tintColor={palette.muted} />}
          contentContainerStyle={pageStyle}
        >
          <View style={{ gap: 2 }}>
            <Text style={{ color: palette.text, ...headingStyle }} numberOfLines={1}>{firstName ? `${greetingFor()}, ${firstName}` : greetingFor()}</Text>
            {businessName ? <Text style={{ color: palette.muted, fontSize: 14 }} numberOfLines={1}>{businessName}</Text> : null}
          </View>

          <View style={{ borderRadius: 26, backgroundColor: palette.isDark ? '#262622' : '#1E1E1E', borderWidth: palette.isDark ? 1 : 0, borderColor: palette.border, padding: isDesktop ? 24 : 20, gap: 16, flexDirection: isDesktop ? 'row' : 'column', alignItems: isDesktop ? 'center' : 'stretch', justifyContent: 'space-between' }}>
            <View style={{ gap: 2 }}>
              <Text style={{ color: '#C9CABF', fontSize: 14 }}>Received this week</Text>
              <MoneyText style={{ color: '#FFFFFF', fontSize: 34, lineHeight: 42 }} numberOfLines={1} adjustsFontSizeToFit>{drafts ? formatMoney(received) : '…'}</MoneyText>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={newBill}
              style={(state) => ({ height: 54, paddingHorizontal: 28, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: isHovered(state) ? FYLL_LIME_HOVER : FYLL_LIME, opacity: state.pressed ? 0.85 : 1 })}
            >
              <Plus size={18} color={FYLL_LIME_INK} strokeWidth={2.6} />
              <Text style={[{ color: FYLL_LIME_INK, fontSize: 16 }, buttonLabel]}>New bill</Text>
            </Pressable>
          </View>

          <LiteRowList
            rows={rows}
            actionTitle="Needs you"
            isLoading={billsQuery.isLoading}
            emptyTitle={loadFailed ? 'Could not load your bills' : 'No bills yet'}
            emptyHint={loadFailed ? 'Check your connection, then tap to try again.' : 'Tap New bill, type what they are buying, and send the link.'}
            onEmptyPress={loadFailed ? () => { void billsQuery.refetch(); } : undefined}
            onOpen={(id) => router.push(`/social-checkout/${id}` as never)}
          />
          <BusinessConsoleCard />
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
