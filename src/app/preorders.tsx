import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView, Platform, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, ChevronLeft, ChevronRight, Printer } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import * as Print from 'expo-print';
import { useFonts, BricolageGrotesque_600SemiBold } from '@expo-google-fonts/bricolage-grotesque';
import useFyllStore, { formatCurrency, type Order } from '@/lib/state/fyll-store';
import useAuthStore from '@/lib/state/auth-store';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import { useThemeColors } from '@/lib/theme';
import { usePageHeadingStyle } from '@/lib/page-heading';
import { formatPersonName } from '@/lib/display-format';
import { supabaseData } from '@/lib/supabase/data';
import { printHtmlOnWeb } from '@/lib/print-html-web';
import { EmptyState } from '@/components/EmptyState';
import { FYLL_LIME, FYLL_LIME_INK, getInitials } from '@/components/payments/payments-ui';
import {
  buildPaymentLookup,
  buildPreorderGroups,
  buildPrepList,
  buildPrepProductResolver,
  formatDeliveryDayLong,
  getOrderArea,
  pickDefaultGroup,
  usePreorderSettings,
  type PreorderGroup,
  type PreorderPaymentRecord,
  type PrepLine,
} from '@/lib/preorders';

// Same colours as the Orders table.
const SEPARATOR_LIGHT = '#EEEEEE';
const SEPARATOR_DARK = '#333333';

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const groupHeading = (group: PreorderGroup) => {
  if (group.kind === 'day') return formatDeliveryDayLong(group.key);
  if (group.kind === 'mto') return group.due ? `Made to order · due ${group.due}` : 'Made to order';
  return 'Pre-orders with no delivery day yet';
};

const itemsSummary = (order: Order) => (order.items ?? [])
  .map((item) => {
    const loose = item as typeof item & Record<string, unknown>;
    const name = item.productName?.trim() || (typeof loose.name === 'string' ? loose.name : '') || 'Item';
    return `${item.quantity} × ${name}`;
  })
  .join(', ');

function buildPrintHtml(group: PreorderGroup, lines: PrepLine[], totalQuantity: number, paidCount: number, businessName: string) {
  const rows = lines.map((line) => `
    <tr>
      <td class="qty">${line.quantity}</td>
      <td><div class="name">${escapeHtml(line.name)}</div>${line.variants.length > 1 || (line.variants.length === 1 && line.variants[0].quantity !== line.quantity)
        ? `<div class="sub">${line.variants.map((variant) => `${escapeHtml(variant.label)} × ${variant.quantity}`).join(' · ')}</div>`
        : line.variants.length === 1 ? `<div class="sub">${escapeHtml(line.variants[0].label)}</div>` : ''}</td>
      <td class="tick"></td>
    </tr>`).join('');
  const orders = group.entries.map((entry) => `
    <tr>
      <td>${escapeHtml(entry.order.customerName || 'Customer')}<div class="sub">#${escapeHtml(entry.order.orderNumber)}${getOrderArea(entry.order) ? ` · ${escapeHtml(getOrderArea(entry.order))}` : ''}</div></td>
      <td>${escapeHtml(itemsSummary(entry.order))}</td>
      <td>${entry.payment === 'paid' ? 'Paid' : 'Check receipt'}</td>
    </tr>`).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8" /><title>Prep list</title>
<style>
  body { font-family: -apple-system, 'Helvetica Neue', Arial, sans-serif; color: #111; margin: 28px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  .meta { color: #666; font-size: 13px; margin-bottom: 18px; }
  h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.06em; color: #666; margin: 26px 0 8px; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  td { padding: 9px 8px; border-bottom: 1px solid #E5E5E5; vertical-align: top; }
  .qty { width: 56px; font-size: 20px; font-weight: 700; }
  .name { font-weight: 600; }
  .sub { color: #666; font-size: 12px; margin-top: 2px; }
  .tick { width: 28px; }
  .tick::after { content: ''; display: inline-block; width: 16px; height: 16px; border: 1.5px solid #999; border-radius: 4px; }
</style></head><body>
  <h1>Prep list · ${escapeHtml(groupHeading(group))}</h1>
  <div class="meta">${escapeHtml(businessName)}${businessName ? ' · ' : ''}${plural(totalQuantity, 'item')} · ${plural(paidCount, 'paid order')}</div>
  <table>${rows || '<tr><td>Nothing paid yet for this day.</td></tr>'}</table>
  <h2>Orders</h2>
  <table>${orders}</table>
</body></html>`;
}

export default function PreordersScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const { isDesktop, isMobile } = useBreakpoint();
  const pageHeadingStyle = usePageHeadingStyle(isMobile);
  const isDark = colors.bg.primary === '#111111';
  const separatorColor = isDark ? SEPARATOR_DARK : SEPARATOR_LIGHT;
  const isWebDesktop = Platform.OS === 'web' && isDesktop;
  const horizontalPadding = isMobile ? 16 : isDesktop ? 28 : 20;
  const contentMaxWidth = isWebDesktop ? 1456 : isDesktop ? 980 : undefined;
  const [bricolageLoaded] = useFonts({ BricolageGrotesque_600SemiBold });
  // Room under the last row so the floating nav bar on phones never sits on it (same as Orders).
  const tabBarHeight = useTabBarHeight();

  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const { businessName } = useBusinessSettings();
  const isOfflineMode = useAuthStore((s) => s.isOfflineMode);
  const orders = useFyllStore((s) => s.orders);
  const products = useFyllStore((s) => s.products);
  const orderStatuses = useFyllStore((s) => s.orderStatuses);

  const settingsQuery = usePreorderSettings(businessId);
  // Same query as the Orders screen, so the payments are fetched once.
  const paymentsQuery = useQuery({
    queryKey: ['orders-unlinked-verified-payments', businessId],
    enabled: Boolean(businessId) && !isOfflineMode,
    queryFn: async () => {
      const rows = await supabaseData.fetchCollection<PreorderPaymentRecord>('payments', businessId!);
      return rows.map((row) => row.data);
    },
    staleTime: 30_000,
  });

  const groups = useMemo(() => {
    const paymentFor = buildPaymentLookup((paymentsQuery.data ?? []) as PreorderPaymentRecord[]);
    return buildPreorderGroups(orders, paymentFor, { store: settingsQuery.data?.store ?? null }, orderStatuses);
  }, [orders, orderStatuses, paymentsQuery.data, settingsQuery.data?.store]);

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  useEffect(() => {
    if (selectedKey && groups.some((group) => group.key === selectedKey)) return;
    setSelectedKey(pickDefaultGroup(groups)?.key ?? null);
  }, [groups, selectedKey]);
  const selected = groups.find((group) => group.key === selectedKey) ?? null;

  const resolveProduct = useMemo(() => buildPrepProductResolver(products), [products]);
  const prepLines = useMemo(() => (selected ? buildPrepList(selected.entries, resolveProduct) : []), [resolveProduct, selected]);
  const totalQuantity = prepLines.reduce((sum, line) => sum + line.quantity, 0);
  const paidCount = selected?.entries.filter((entry) => entry.payment === 'paid').length ?? 0;
  const checkCount = (selected?.entries.length ?? 0) - paidCount;
  const paidValue = selected?.entries.filter((entry) => entry.payment === 'paid').reduce((sum, entry) => sum + (entry.order.totalAmount || 0), 0) ?? 0;
  const maxQuantity = prepLines[0]?.quantity ?? 1;

  const sortedEntries = useMemo(() => [...(selected?.entries ?? [])].sort((a, b) => (
    // Receipts to check first, then by when they came in.
    (a.payment === 'check' ? 0 : 1) - (b.payment === 'check' ? 0 : 1)
    || new Date(a.order.orderDate ?? a.order.createdAt).getTime() - new Date(b.order.orderDate ?? b.order.createdAt).getTime()
  )), [selected]);

  const handlePrint = async () => {
    if (!selected) return;
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const html = buildPrintHtml(selected, prepLines, totalQuantity, paidCount, businessName);
    const title = `Prep list ${selected.kind === 'day' ? selected.key : selected.title}`;
    try {
      if (Platform.OS === 'web') await printHtmlOnWeb(html, title);
      else await Print.printAsync({ html });
    } catch (error) {
      console.warn('Prep list print failed', error);
    }
  };

  const openOrder = (order: Order) => {
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push((isWebDesktop ? `/orders/${order.id}?returnTo=preorders` : `/order/${order.id}`) as never);
  };

  const loading = settingsQuery.isLoading && paymentsQuery.isLoading && groups.length === 0;
  const tones = {
    paid: { ink: isDark ? '#B9C46A' : '#5B6A0E', dot: isDark ? '#B9C46A' : '#97A91E' },
    check: { ink: isDark ? '#E3B15A' : '#A5650C', dot: isDark ? '#E3B15A' : '#E0A23A' },
  };
  const labelStyle = { color: colors.text.muted, fontSize: 10, fontWeight: '600' as const, letterSpacing: 0.6 };
  const tableShell = { borderWidth: 1, borderColor: separatorColor, borderRadius: 18, overflow: 'hidden' as const, backgroundColor: colors.bg.card };

  const stats: [string, string, string, string | null][] = selected ? [
    [groupHeading(selected), plural(selected.entries.length, 'order'), selected.kind === 'day' ? (selected.open ? 'Open for orders' : 'Closed for orders') : selected.kind === 'mto' ? 'Made to order' : 'Give these a delivery day', null],
    ['To make', String(totalQuantity), plural(prepLines.length, 'product'), FYLL_LIME],
    ['Paid', String(paidCount), formatCurrency(paidValue), tones.paid.dot],
    ['Check receipt', String(checkCount), checkCount ? 'Not on the prep list yet' : 'All checked', tones.check.dot],
  ] : [];

  return (
    <View className="flex-1" style={{ backgroundColor: colors.bg.primary }}>
      <SafeAreaView className="flex-1" edges={isWebDesktop ? [] : ['top']}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ width: '100%', maxWidth: contentMaxWidth, alignSelf: isWebDesktop ? 'flex-start' : isDesktop ? 'center' : undefined, paddingHorizontal: horizontalPadding, paddingTop: isWebDesktop ? 28 : 14, paddingBottom: isMobile ? tabBarHeight + 16 : 48, gap: isWebDesktop ? 18 : 14 }}
          showsVerticalScrollIndicator={false}
        >
          <View className="flex-row items-start justify-between" style={{ gap: 12 }}>
            <View className="flex-row items-center" style={{ flex: 1, gap: 10 }}>
              {!isWebDesktop ? (
                <Pressable
                  onPress={() => (router.canGoBack() ? router.back() : router.replace('/orders' as never))}
                  accessibilityRole="button"
                  accessibilityLabel="Back"
                  style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 999, borderWidth: 1, borderColor: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(17,17,17,0.14)', alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.72 : 1 })}
                >
                  <ChevronLeft size={18} color={colors.text.secondary} strokeWidth={2.2} />
                </Pressable>
              ) : null}
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text.primary, ...pageHeadingStyle }}>Pre-orders</Text>
                {isWebDesktop ? <Text style={{ color: colors.text.muted, fontSize: 14, marginTop: 4 }}>Orders by delivery day, from your shop and your DMs, with a list of what to make.</Text> : null}
              </View>
            </View>
            {selected ? (
              <Pressable onPress={handlePrint} accessibilityRole="button" style={({ pressed }) => ({ height: 40, paddingHorizontal: 16, borderRadius: 999, backgroundColor: FYLL_LIME, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.78 : 1 })}>
                <Printer size={15} color={FYLL_LIME_INK} strokeWidth={2.4} />
                <Text style={{ color: FYLL_LIME_INK, fontFamily: bricolageLoaded ? 'BricolageGrotesque_600SemiBold' : undefined, fontSize: 14, fontWeight: bricolageLoaded ? '400' : '600' }}>{isMobile ? 'Print' : 'Print list'}</Text>
              </Pressable>
            ) : null}
          </View>

          {loading ? (
            <View style={{ paddingVertical: 60, alignItems: 'center' }}><ActivityIndicator size="small" color={colors.text.tertiary} /></View>
          ) : groups.length === 0 || !selected ? (
            <View style={{ paddingVertical: isMobile ? 36 : 56 }}>
              <EmptyState
                icon={CalendarClock}
                title="No pre-orders yet"
                description="When a customer pre-orders from your shop, or you give a new order a delivery day, it shows up here by day with a list of what to make."
              />
            </View>
          ) : (
            <>
              {/* Delivery days, as pills like the status filters on Orders. */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginRight: isWebDesktop ? 0 : -horizontalPadding }} contentContainerStyle={{ gap: 8, paddingRight: isWebDesktop ? 0 : horizontalPadding }}>
                {groups.map((group) => {
                  const active = group.key === selected.key;
                  const suffix = group.kind === 'day' ? (group.open ? 'Open' : 'Closed') : group.kind === 'mto' && group.due ? `Due ${group.due}` : '';
                  return (
                    <Pressable
                      key={group.key}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                      onPress={() => {
                        if (Platform.OS !== 'web') Haptics.selectionAsync();
                        setSelectedKey(group.key);
                      }}
                      style={{ height: 36, paddingHorizontal: 14, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: active ? FYLL_LIME : 'transparent', borderWidth: 1, borderColor: active ? FYLL_LIME : colors.border.medium }}
                    >
                      {group.kind === 'day' ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: group.open ? (active ? FYLL_LIME_INK : tones.paid.dot) : (active ? 'rgba(30,30,30,0.35)' : colors.text.muted) }} /> : null}
                      <Text style={{ color: active ? FYLL_LIME_INK : colors.text.secondary, fontSize: 12, fontWeight: '600' }}>
                        {group.title} <Text style={{ opacity: 0.55 }}>{group.entries.length}</Text>
                        {suffix ? <Text style={{ opacity: 0.55, fontWeight: '500' }}> · {suffix}</Text> : null}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {/* Summary, in the same strip as Orders. */}
              {isMobile ? (
                <View style={{ borderRadius: 20, borderWidth: 1, borderColor: separatorColor, backgroundColor: colors.bg.card, padding: 18, gap: 14 }}>
                  <View style={{ gap: 4 }}>
                    <Text maxFontSizeMultiplier={1} style={{ color: colors.text.tertiary, fontSize: 10, lineHeight: 12, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' }}>{stats[0][0]}</Text>
                    <Text style={{ color: colors.text.primary, fontSize: 28, lineHeight: 34, fontWeight: '500', letterSpacing: -0.8 }}>{stats[0][1]}</Text>
                    <Text style={{ color: colors.text.muted, fontSize: 13 }}>{stats[0][2]}</Text>
                  </View>
                  <View style={{ height: 1, backgroundColor: separatorColor }} />
                  <View className="flex-row" style={{ gap: 10 }}>
                    {stats.slice(1).map(([label, value, , dot]) => (
                      <View key={label} style={{ flex: 1, gap: 3 }}>
                        <View className="flex-row items-center" style={{ gap: 6 }}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: dot ?? colors.text.muted }} /><Text style={{ color: colors.text.tertiary, fontSize: 12 }} numberOfLines={1}>{label}</Text></View>
                        <Text style={{ color: colors.text.primary, fontSize: 18, fontWeight: '500' }}>{value}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              ) : (
                <View className="flex-row" style={{ borderRadius: 20, borderWidth: 1, borderColor: separatorColor, backgroundColor: colors.bg.card, overflow: 'hidden' }}>
                  {stats.map(([label, value, sub, dot], index) => (
                    <View key={label} style={{ flex: index ? 1 : 1.3, paddingHorizontal: 22, paddingVertical: 18, gap: 4, borderLeftWidth: index ? 1 : 0, borderLeftColor: separatorColor }}>
                      <View className="flex-row items-center" style={{ gap: 6 }}>{dot ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: dot }} /> : null}<Text style={{ color: colors.text.tertiary, fontSize: 12, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' }} numberOfLines={1}>{label}</Text></View>
                      <Text style={{ color: colors.text.primary, fontSize: index ? 22 : 26, fontWeight: '500', letterSpacing: -0.6 }}>{value}</Text>
                      <Text style={{ color: colors.text.muted, fontSize: 13 }} numberOfLines={1}>{sub}</Text>
                    </View>
                  ))}
                </View>
              )}

              {/* Prep list */}
              <View style={{ gap: 8 }}>
                <Text style={{ color: colors.text.muted, fontSize: 10, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase', paddingHorizontal: 4 }}>Prep list · {plural(totalQuantity, 'item')} · {plural(paidCount, 'paid order')}</Text>
                <View style={tableShell}>
                  {!isMobile ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 22, paddingVertical: 14, gap: 16, borderBottomWidth: 1, borderBottomColor: separatorColor }}>
                      <Text style={[labelStyle, { flex: 1.2 }]}>PRODUCT</Text>
                      <Text style={[labelStyle, { flex: 1.4 }]}>OPTIONS</Text>
                      <Text style={[labelStyle, { width: 64, textAlign: 'right' }]}>QTY</Text>
                      <Text style={[labelStyle, { width: 220 }]}>SHARE</Text>
                    </View>
                  ) : null}
                  {prepLines.length === 0 ? (
                    <Text style={{ color: colors.text.muted, fontSize: 12, paddingHorizontal: isMobile ? 14 : 22, paddingVertical: 18 }}>Nothing to make yet. Paid orders for this day add up here.</Text>
                  ) : prepLines.map((line, index) => {
                    const share = Math.max(0.04, line.quantity / Math.max(1, maxQuantity));
                    const options = line.variants.length > 1
                      ? line.variants.map((variant) => `${variant.label} × ${variant.quantity}`).join(' · ')
                      : line.variants[0]?.label ?? '';
                    const bar = (
                      <View style={{ height: 6, borderRadius: 999, backgroundColor: colors.border.light, overflow: 'hidden', flex: 1 }}>
                        <View style={{ width: `${share * 100}%`, height: '100%', borderRadius: 999, backgroundColor: FYLL_LIME }} />
                      </View>
                    );
                    const last = index === prepLines.length - 1;
                    return isMobile ? (
                      <View key={line.key} style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 6, borderBottomWidth: last ? 0 : 1, borderBottomColor: separatorColor }}>
                        <View className="flex-row items-center" style={{ gap: 8 }}>
                          <Text style={{ color: colors.text.primary, fontSize: 12, fontWeight: '500', flex: 1 }} numberOfLines={1}>{line.name}</Text>
                          <Text style={{ color: colors.text.primary, fontSize: 12, fontWeight: '600' }}>{line.quantity}</Text>
                        </View>
                        {options ? <Text style={{ color: colors.text.muted, fontSize: 10 }} numberOfLines={2}>{options}</Text> : null}
                        <View className="flex-row">{bar}</View>
                      </View>
                    ) : (
                      <View key={line.key} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 22, gap: 16, borderBottomWidth: last ? 0 : 1, borderBottomColor: separatorColor }}>
                        <Text style={{ color: colors.text.primary, flex: 1.2, fontSize: 12, fontWeight: '500' }} numberOfLines={1}>{line.name}</Text>
                        <Text style={{ color: colors.text.secondary, flex: 1.4, fontSize: 12 }} numberOfLines={1}>{options || '-'}</Text>
                        <Text style={{ color: colors.text.primary, width: 64, textAlign: 'right', fontSize: 12, fontWeight: '600' }}>{line.quantity}</Text>
                        <View style={{ width: 220, flexDirection: 'row' }}>{bar}</View>
                      </View>
                    );
                  })}
                </View>
                {checkCount > 0 ? <Text style={{ color: tones.check.ink, fontSize: 12, paddingHorizontal: 4 }}>{plural(checkCount, 'order')} not counted yet: receipt to check.</Text> : null}
              </View>

              {/* Orders for the day, in the Orders table. */}
              <View style={{ gap: 8 }}>
                <Text style={{ color: colors.text.muted, fontSize: 10, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase', paddingHorizontal: 4 }}>{plural(selected.entries.length, 'order')}</Text>
                <View style={tableShell}>
                  {!isMobile ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 22, paddingVertical: 14, gap: 16, borderBottomWidth: 1, borderBottomColor: separatorColor }}>
                      <Text style={[labelStyle, { width: 130 }]}>ORDER</Text>
                      <Text style={[labelStyle, { flex: 1.2 }]}>CUSTOMER</Text>
                      <Text style={[labelStyle, { flex: 1.5 }]}>PRODUCT</Text>
                      <Text style={[labelStyle, { width: 130 }]}>{selected.kind === 'day' ? 'AREA' : 'DELIVERY'}</Text>
                      <Text style={[labelStyle, { width: 110, textAlign: 'right' }]}>TOTAL</Text>
                      <Text style={[labelStyle, { width: 130 }]}>PAYMENT</Text>
                      <View style={{ width: 24 }} />
                    </View>
                  ) : null}
                  {sortedEntries.map((entry, index) => {
                    const { order } = entry;
                    const tone = entry.payment === 'paid' ? tones.paid : tones.check;
                    const paymentLabel = entry.payment === 'paid' ? 'Paid' : 'Check receipt';
                    const area = getOrderArea(order);
                    const where = selected.kind === 'day' ? area : entry.info.label || area;
                    const last = index === sortedEntries.length - 1;
                    return (
                      <Pressable
                        key={order.id}
                        onPress={() => openOrder(order)}
                        className="active:opacity-70"
                        style={{ borderBottomWidth: last ? 0 : 1, borderBottomColor: separatorColor, opacity: entry.finished ? 0.6 : 1 }}
                      >
                        {isMobile ? (
                          <View className="flex-row items-center" style={{ gap: 12, paddingHorizontal: 14, paddingVertical: 12 }}>
                            <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: isDark ? '#2A2B24' : colors.bg.secondary }}>
                              <Text style={{ color: colors.text.secondary, fontSize: 11, fontWeight: '600' }}>{getInitials(order.customerName || 'Customer')}</Text>
                            </View>
                            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                              <View className="flex-row items-center justify-between" style={{ gap: 8 }}>
                                <Text style={{ color: colors.text.primary, fontSize: 12, fontWeight: '500', flexShrink: 1 }} numberOfLines={1}>{formatPersonName(order.customerName) || 'Customer'}</Text>
                                <Text style={{ color: colors.text.primary, fontSize: 12, fontWeight: '600' }}>{formatCurrency(order.totalAmount)}</Text>
                              </View>
                              <Text style={{ color: colors.text.muted, fontSize: 10 }} numberOfLines={1}>{order.orderNumber} · {itemsSummary(order)}</Text>
                              <View className="flex-row items-center justify-between" style={{ gap: 8 }}>
                                <View className="flex-row items-center" style={{ gap: 5 }}>
                                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: tone.dot }} />
                                  <Text style={{ color: tone.ink, fontSize: 10, fontWeight: '600' }}>{paymentLabel}</Text>
                                </View>
                                {where ? <Text style={{ color: colors.text.muted, fontSize: 10, flexShrink: 1 }} numberOfLines={1}>{where}</Text> : null}
                              </View>
                            </View>
                          </View>
                        ) : (
                          <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 58, paddingHorizontal: 22, gap: 16 }}>
                            <Text style={{ color: colors.text.primary, width: 130, fontSize: 12, fontWeight: '600' }} numberOfLines={1}>{order.orderNumber}</Text>
                            <View style={{ flex: 1.2, flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 }}>
                              <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: isDark ? '#2A2B24' : colors.bg.secondary }}>
                                <Text style={{ color: colors.text.secondary, fontSize: 12, fontWeight: '600' }}>{getInitials(order.customerName || 'Customer')}</Text>
                              </View>
                              <Text style={{ color: colors.text.primary, fontSize: 12, fontWeight: '500', flex: 1 }} numberOfLines={1}>{formatPersonName(order.customerName) || 'Customer'}</Text>
                            </View>
                            <Text style={{ color: colors.text.secondary, flex: 1.5, fontSize: 12 }} numberOfLines={1}>{itemsSummary(order)}</Text>
                            <Text style={{ color: colors.text.tertiary, width: 130, fontSize: 12 }} numberOfLines={1}>{where || '-'}</Text>
                            <Text style={{ color: colors.text.primary, width: 110, textAlign: 'right', fontSize: 12, fontWeight: '600' }} numberOfLines={1}>{formatCurrency(order.totalAmount)}</Text>
                            <View style={{ width: 130, flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: tone.dot }} />
                              <Text style={{ color: tone.ink, fontSize: 12, fontWeight: '600' }} numberOfLines={1}>{paymentLabel}</Text>
                            </View>
                            <View style={{ width: 24, alignItems: 'flex-end' }}><ChevronRight size={16} color={colors.text.muted} strokeWidth={2} /></View>
                          </View>
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
