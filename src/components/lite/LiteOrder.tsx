import React, { useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CalendarDays, Check, ChevronRight, MessageCircle, Phone, Plus, Share2, Truck, User, type LucideIcon } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import * as Linking from 'expo-linking';
import { ActivityCard } from '@/components/ActivityCard';
import { useLiteTableText } from '@/components/lite/LiteRowList';
import { ReadyDaysPicker } from '@/components/lite/ReadyDaysPicker';
import { BackButton, FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { DEFAULT_READY_DAYS } from '@/lib/bill-order-plan';
import { formatDeliveryLocation } from '@/lib/format-address';
import { getFulfillmentEffectiveEta } from '@/lib/fulfillment';
import { LITE_STEPS, buildReadyDateUpdate, getLiteStep, statusNameForStep, type LiteStep } from '@/lib/lite-orders';
import { openWhatsApp } from '@/lib/open-whatsapp';
import { buildOnTheWayMessage, buildOrderTrackingMessage, buildThankYouMessage, formatReadyDate } from '@/lib/order-from-bill';
import { describeOrderItem } from '@/lib/replacement';
import useAuthStore from '@/lib/state/auth-store';
import useFyllStore from '@/lib/state/fyll-store';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';

const confirmAction = (title: string, message: string, action: string, onConfirm: () => void) => {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [{ text: 'Not now', style: 'cancel' }, { text: action, style: 'destructive', onPress: onConfirm }]);
};

// Fyll Lite's order page: where the order is, one big button for the next step, and a message ready for the customer.
export function LiteOrder() {
  const palette = usePaymentsPalette();
  const buttonLabel = useBricolageButtonLabel();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isDesktop } = useBreakpoint();
  const strong = useLiteTableText();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { businessName, businessSlug } = useBusinessSettings();
  const { formatMoney } = useBusinessCurrency();
  const order = useFyllStore((s) => s.orders.find((entry) => entry.id === id));
  const statuses = useFyllStore((s) => s.orderStatuses);
  const updateOrder = useFyllStore((s) => s.updateOrder);
  const cancelOrder = useFyllStore((s) => s.cancelOrder);
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const staffName = useAuthStore((s) => s.currentUser?.name);
  const [isChangingDate, setIsChangingDate] = useState<boolean>(false);
  const [days, setDays] = useState<number | null>(DEFAULT_READY_DAYS);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/orders' as never));
  const cardStyle = { borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, overflow: 'hidden' } as const;

  if (!order) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: palette.page, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 }}>
        <Text style={{ color: palette.text, fontSize: 16, fontWeight: '600' }}>Order not found</Text>
        <Pressable accessibilityRole="button" onPress={goBack} style={{ height: 46, paddingHorizontal: 20, borderRadius: 999, borderWidth: 1, borderColor: palette.outline, justifyContent: 'center' }}>
          <Text style={[{ color: palette.text, fontSize: 14 }, buttonLabel]}>Back to orders</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const step = getLiteStep(order, statuses);
  const stepIndex = LITE_STEPS.findIndex((entry) => entry.key === step);
  const hasName = Boolean(order.customerName?.trim()) && order.customerName !== 'Customer';
  const firstName = hasName ? order.customerName.trim().split(/\s+/)[0] : '';
  const who = firstName || 'your customer';
  const business = { businessName, businessSlug };
  const address = formatDeliveryLocation([order.deliveryAddress, order.deliveryPostcode].filter(Boolean).join(', '), order.deliveryState);
  const eta = getFulfillmentEffectiveEta(order);

  const moveTo = (next: LiteStep) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setIsChangingDate(false);
    void updateOrder(order.id, { status: statusNameForStep(next, statuses), updatedBy: staffName }, businessId);
  };
  const saveDate = () => {
    if (days === null) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    void updateOrder(order.id, { ...buildReadyDateUpdate(order, days), updatedBy: staffName }, businessId);
    setIsChangingDate(false);
  };
  const newBill = () => {
    const params = new URLSearchParams();
    if (hasName) params.set('customerName', order.customerName);
    if (order.customerPhone) params.set('customerPhone', order.customerPhone);
    router.push(`/social-checkout/new?${params.toString()}` as never);
  };

  const title = step === 'cancelled' ? 'Order cancelled'
    : step === 'delivered' ? `Delivered to ${who}`
    : step === 'out-for-delivery' ? `On the way to ${who}`
    : `${firstName ? `${firstName}, ready` : 'Ready'} by ${formatReadyDate(eta)}`;

  const actionRow = (key: string, Icon: LucideIcon, label: string, detail: string, onPress: () => void, first = false) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      onPress={onPress}
      style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 62, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: first ? 0 : 1, borderTopColor: palette.hairline, backgroundColor: isHovered(state) || state.pressed ? palette.cardHover : 'transparent' })}
    >
      <Icon size={20} color={palette.limeOnSurface} strokeWidth={2} />
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>{label}</Text>
        <Text style={{ color: palette.muted, fontSize: 13 }} numberOfLines={1}>{detail}</Text>
      </View>
      <ChevronRight size={18} color={palette.faint} strokeWidth={2.2} />
    </Pressable>
  );
  const limeButton = (label: string, Icon: LucideIcon, onPress: () => void, enabled = true) => (
    <Pressable
      accessibilityRole="button"
      disabled={!enabled}
      onPress={onPress}
      style={(state) => ({ height: 54, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: !enabled ? palette.softFill : isHovered(state) ? FYLL_LIME_HOVER : FYLL_LIME, opacity: state.pressed ? 0.85 : 1 })}
    >
      <Icon size={18} color={enabled ? FYLL_LIME_INK : palette.faint} strokeWidth={2.4} />
      <Text style={[{ color: enabled ? FYLL_LIME_INK : palette.faint, fontSize: 16 }, buttonLabel]}>{label}</Text>
    </Pressable>
  );
  const moneyLine = (key: string, label: string, amount: number, bold = false, first = false) => (
    <View key={key} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: palette.hairline }}>
      <Text style={[bold ? strong : { fontSize: strong.fontSize }, { flex: 1, color: palette.text }]}>{label}</Text>
      <Text style={[bold ? strong : { fontSize: strong.fontSize }, { color: palette.text, fontVariant: ['tabular-nums'] }]}>{formatMoney(amount)}</Text>
    </View>
  );

  const nextStepButton = step === 'cancelled' || isChangingDate ? null
    : step === 'processing' ? limeButton("It's on the way", Truck, () => moveTo('out-for-delivery'))
    : step === 'out-for-delivery' ? limeButton("It's delivered", Check, () => moveTo('delivered'))
    : limeButton(firstName ? `New bill for ${firstName}` : 'New bill', Plus, newBill);

  return (
    <View style={{ flex: 1, backgroundColor: palette.page }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, paddingHorizontal: isDesktop ? 28 : 16, paddingTop: isDesktop ? 36 : 14, paddingBottom: 24, gap: 18, width: '100%', maxWidth: isDesktop ? 1456 : Platform.OS === 'web' ? 760 : undefined, alignSelf: isDesktop ? 'flex-start' : 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <BackButton onPress={goBack} palette={palette} label="Back to orders" />
            <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>Order {order.orderNumber}</Text>
          </View>
          <Text style={{ color: palette.text, fontSize: 26, lineHeight: 31, fontWeight: '700' }}>{title}</Text>

          {stepIndex >= 0 ? (
            <View accessibilityLabel={`Step ${stepIndex + 1} of 3, ${LITE_STEPS[stepIndex].label}`} style={{ flexDirection: 'row', gap: 6 }}>
              {LITE_STEPS.map((entry, index) => (
                <View key={entry.key} style={{ flex: 1, gap: 8 }}>
                  <View style={{ height: 8, borderRadius: 4, backgroundColor: index <= stepIndex ? FYLL_LIME : palette.outline }} />
                  <Text style={{ color: index === stepIndex ? palette.text : palette.muted, fontSize: 13, fontWeight: '600' }}>{entry.label}</Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={{ flexDirection: isDesktop ? 'row' : 'column', alignItems: isDesktop ? 'flex-start' : 'stretch', gap: 18 }}>
          <View style={[{ gap: 18 }, isDesktop ? { flex: 1.6, minWidth: 0 } : null]}>
          {step === 'processing' ? (
            <View style={cardStyle}>
              {actionRow('date', CalendarDays, 'Change the date', 'The tracking page updates too', () => setIsChangingDate((open) => !open), true)}
              {isChangingDate ? (
                <View style={{ padding: 16, gap: 14, borderTopWidth: 1, borderTopColor: palette.hairline }}>
                  <ReadyDaysPicker label="Ready how many days from today?" value={days} onChange={setDays} customerFirstName={firstName || undefined} />
                  {limeButton('Save date', Check, saveDate, days !== null)}
                </View>
              ) : null}
              {actionRow('track', Share2, 'Send the tracking link', 'Opens WhatsApp with the message ready', () => { void openWhatsApp(order.customerPhone, buildOrderTrackingMessage(order, business)); })}
            </View>
          ) : null}

          {step === 'out-for-delivery' ? (
            <View style={cardStyle}>
              {actionRow('onway', MessageCircle, `Tell ${who} it is on the way`, 'Opens WhatsApp with the tracking link', () => { void openWhatsApp(order.customerPhone, buildOnTheWayMessage(order, business)); }, true)}
            </View>
          ) : null}

          {step === 'delivered' ? (
            <View style={cardStyle}>
              {actionRow('thanks', MessageCircle, 'Say thank you', 'Opens WhatsApp with the message ready', () => { void openWhatsApp(order.customerPhone, buildThankYouMessage(business)); }, true)}
              {order.customerId ? actionRow('customer', User, firstName ? `See ${firstName}'s orders` : 'See their orders', 'Everything they have bought', () => router.push(`/customer/${order.customerId}` as never)) : null}
            </View>
          ) : null}

          <View style={[cardStyle, { paddingHorizontal: 16, paddingVertical: 4 }]}>
            {order.items.map((item, index) => {
              const name = describeOrderItem(item);
              return moneyLine(item.id ?? `${item.productId}-${index}`, `${item.quantity} ${item.productName ?? name.productName}${name.variantName ? `, ${name.variantName}` : ''}`, item.unitPrice * item.quantity, false, index === 0);
            })}
            {(order.services ?? []).map((service, index) => moneyLine(`service-${index}`, service.name, service.price, false, order.items.length === 0 && index === 0))}
            {order.deliveryFee ? moneyLine('delivery', 'Delivery', order.deliveryFee) : null}
            {order.additionalCharges ? moneyLine('extra', order.additionalChargesNote || 'Extra', order.additionalCharges) : null}
            {order.discountAmount ? moneyLine('discount', 'Discount', -order.discountAmount) : null}
            {moneyLine('total', 'Total', order.totalAmount, true)}
          </View>

          </View>
          <View style={[{ gap: 18 }, isDesktop ? { flex: 1, minWidth: 0 } : null]}>
          {isDesktop ? nextStepButton : null}
          {address || order.customerPhone ? (
            <View style={cardStyle}>
              {address ? (
                <View style={{ padding: 16, gap: 2 }}>
                  <Text style={{ color: palette.muted, fontSize: 13 }}>Deliver to</Text>
                  <Text selectable style={{ color: palette.text, fontSize: 15, lineHeight: 21 }}>{address}</Text>
                </View>
              ) : null}
              {order.customerPhone ? actionRow('call', Phone, firstName ? `Call ${firstName}` : 'Call customer', order.customerPhone, () => { void Linking.openURL(`tel:${order.customerPhone}`); }, !address) : null}
            </View>
          ) : null}

          <ActivityCard
            entries={(order.activityLog ?? []).length > 0
              ? (order.activityLog ?? []).map((entry, index) => ({ id: `${index}-${entry.date}`, action: entry.action, actor: entry.staffName || 'Staff', createdAt: entry.date }))
              : [{ id: 'created', action: 'Order created', actor: order.createdBy || 'Staff', createdAt: order.createdAt || order.orderDate }]}
          />

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 24 }}>
            {stepIndex > 0 ? (
              <Pressable accessibilityRole="button" onPress={() => moveTo(LITE_STEPS[stepIndex - 1].key)} style={{ minHeight: 44, justifyContent: 'center' }}>
                <Text style={{ color: palette.muted, fontSize: 14, fontWeight: '600' }}>Go back a step</Text>
              </Pressable>
            ) : null}
            {step === 'processing' || step === 'out-for-delivery' ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => confirmAction('Cancel this order?', 'The tracking page will say it was cancelled. Fyll does not send any money back, so refund the customer from your bank.', 'Cancel order', () => {
                  Promise.resolve(cancelOrder(order.id, businessId, staffName)).catch(() => {
                    const message = 'Could not cancel the order. Check your connection and try again.';
                    if (Platform.OS === 'web') window.alert(message);
                    else Alert.alert('Not cancelled', message);
                  });
                })}
                style={{ minHeight: 44, justifyContent: 'center' }}
              >
                <Text style={{ color: palette.danger, fontSize: 14, fontWeight: '600' }}>Cancel this order</Text>
              </Pressable>
            ) : null}
          </View>
          </View>
          </View>
        </ScrollView>

        {nextStepButton && !isDesktop ? (
          <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: Math.max(16, insets.bottom + 8), borderTopWidth: 1, borderTopColor: palette.hairline, width: '100%', maxWidth: Platform.OS === 'web' ? 760 : undefined, alignSelf: 'center' }}>
            {nextStepButton}
          </View>
        ) : null}
      </SafeAreaView>
    </View>
  );
}
