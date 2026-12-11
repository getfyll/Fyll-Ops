// Quick shipping label from an order: set parcels, then print straight away or add to the Fyll Print
// queue without leaving the order. "More options" opens the full label page.
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { ListPlus, Minus, Plus, Printer, SlidersHorizontal, X } from 'lucide-react-native';
import { useMutation } from '@tanstack/react-query';
import type { Order } from '@/lib/state/fyll-store';
import useAuthStore from '@/lib/state/auth-store';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { isPickupOrder } from '@/lib/pickup';
import { MAX_PARCELS } from '@/lib/shipping-label-options';
import { FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { addFyllPrintQueueItem, createShippingPrintQueueItem } from '@/lib/fyll-print-queue';
import { SHIPPING_LABEL_SIZE_PRESETS, prepareOrderLabelData, printOrderLabel } from '@/utils/printOrderLabel';
import { OrderLabel80x90Preview } from '@/components/labels/OrderLabel80x90';
import { useSavedPrinter } from '@/lib/printer/useSavedPrinter';
import { waitForSheetsToClose } from '@/lib/printer/direct-print';

const PREVIEW_BASE_WIDTH = 340;

export function QuickShippingLabelSheet({
  order,
  visible,
  onClose,
  onDone,
}: {
  order: Order;
  visible: boolean;
  onClose: () => void;
  onDone?: (message: string, kind?: 'success' | 'error') => void;
}) {
  const palette = usePaymentsPalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isDesktop } = useBreakpoint();
  const { width: screenWidth } = useWindowDimensions();
  const isWide = screenWidth >= 700;
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const printer = useSavedPrinter('shipping');
  const { businessName, businessSlug, businessLogo, businessPhone, businessWebsite, returnAddress } = useBusinessSettings();
  const [parcels, setParcels] = useState<number>(1);
  const [notice, setNotice] = useState<string>('');
  const labelSize = SHIPPING_LABEL_SIZE_PRESETS[0];
  const carrierName = order.logistics?.carrierName?.trim() ?? '';

  useEffect(() => {
    if (!visible) return;
    setParcels(1);
    setNotice('');
  }, [visible]);

  const labelData = useMemo(() => {
    const base = prepareOrderLabelData(
      {
        orderNumber: order.orderNumber,
        customerTrackingCode: order.customerTrackingCode,
        websiteOrderReference: order.websiteOrderReference,
        customerName: order.customerName,
        customerEmail: order.customerEmail,
        customerPhone: order.customerPhone,
        deliveryAddress: [order.deliveryAddress, order.deliveryPostcode].filter(Boolean).join(', '),
        deliveryState: order.deliveryState,
        itemCount: (order.items ?? []).reduce((sum, item) => sum + (item.quantity || 0), 0),
        logistics: order.logistics,
      },
      { businessName: businessName || 'FYLL', businessSlug, businessLogo, businessPhone, businessWebsite, returnAddress },
    );
    return { ...base, parcelCount: parcels, parcelNumber: 1 };
  }, [order, businessName, businessSlug, businessLogo, businessPhone, businessWebsite, returnAddress, parcels]);

  // Close this sheet first: the printing pop-up (or print dialog) can't open on top of it on iPhone.
  const printNow = useMutation({
    mutationFn: async () => {
      const data = labelData;
      onClose();
      await waitForSheetsToClose();
      const ok = await printOrderLabel(data, labelSize.size, { isDesktop });
      if (!ok) throw new Error('Could not print the label.');
    },
    onSuccess: () => onDone?.(`Label for ${order.orderNumber} printed`),
    onError: (error) => onDone?.(error instanceof Error ? error.message : 'Could not print.', 'error'),
  });

  const addToQueue = useMutation({
    mutationFn: async () => {
      await addFyllPrintQueueItem(createShippingPrintQueueItem({
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerName: order.customerName,
        destination: isPickupOrder(order) ? 'Pick up' : order.deliveryState || order.deliveryAddress || '',
        carrierName: carrierName || 'Shipping',
        labelData,
      }), businessId);
    },
    onSuccess: () => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onDone?.(`${order.orderNumber} added to the Fyll Print queue`);
      onClose();
    },
    onError: () => setNotice('Could not add to the queue. Try again.'),
  });

  const busy = printNow.isPending || addToQueue.isPending;
  const previewWidth = 190;
  const ratio = labelSize.size.heightMm / labelSize.size.widthMm;

  return (
    <Modal visible={visible} transparent animationType={isWide ? 'fade' : 'slide'} onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: palette.isDark ? 'rgba(0,0,0,0.62)' : 'rgba(20,20,20,0.38)', justifyContent: isWide ? 'center' : 'flex-end', alignItems: 'center', padding: isWide ? 24 : 0 }}>
        <Pressable
          onPress={() => undefined}
          style={{
            width: '100%',
            maxWidth: isWide ? 440 : undefined,
            maxHeight: '90%',
            borderRadius: 28,
            borderBottomLeftRadius: isWide ? 28 : 0,
            borderBottomRightRadius: isWide ? 28 : 0,
            backgroundColor: palette.card,
            borderWidth: 1,
            borderColor: palette.border,
            paddingTop: 20,
            paddingBottom: isWide ? 20 : Math.max(20, insets.bottom + 8),
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: palette.text, fontSize: 20, fontFamily: 'BricolageGrotesque_700Bold', letterSpacing: -0.4 }}>Shipping label</Text>
              <Text style={{ color: palette.faint, fontSize: 13, marginTop: 2 }} numberOfLines={1}>
                {order.orderNumber} · 4 × 6{printer ? ` · ${printer.name}` : ''}
              </Text>
            </View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={(state) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: state.pressed ? palette.softFill : palette.inset, borderWidth: 1, borderColor: palette.border })}>
              <X size={16} color={palette.muted} strokeWidth={2.4} />
            </Pressable>
          </View>

          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, gap: 14 }} showsVerticalScrollIndicator={false}>
            <View style={{ alignItems: 'center' }}>
              <View style={{ width: previewWidth, height: previewWidth * ratio, overflow: 'hidden', borderRadius: 8 }}>
                <View style={{ width: PREVIEW_BASE_WIDTH, transform: [{ scale: previewWidth / PREVIEW_BASE_WIDTH }], transformOrigin: 'top left' } as never}>
                  <OrderLabel80x90Preview data={labelData} widthMm={labelSize.size.widthMm} heightMm={labelSize.size.heightMm} />
                </View>
              </View>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.inset, paddingHorizontal: 14, paddingVertical: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: palette.text, fontSize: 14, fontWeight: '600' }}>Parcels</Text>
                <Text style={{ color: palette.faint, fontSize: 12, marginTop: 1 }}>One label per parcel</Text>
              </View>
              <Pressable onPress={() => { Haptics.selectionAsync(); setParcels((n) => Math.max(1, n - 1)); }} hitSlop={6} accessibilityLabel="One less parcel" style={(state) => ({ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: palette.outline, backgroundColor: state.pressed ? palette.softFill : 'transparent' })}>
                <Minus size={14} color={palette.text} strokeWidth={2.2} />
              </Pressable>
              <Text style={{ color: palette.text, fontSize: 15, fontWeight: '700', minWidth: 24, textAlign: 'center' }}>{parcels}</Text>
              <Pressable onPress={() => { Haptics.selectionAsync(); setParcels((n) => Math.min(MAX_PARCELS, n + 1)); }} hitSlop={6} accessibilityLabel="One more parcel" style={(state) => ({ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: palette.outline, backgroundColor: state.pressed ? palette.softFill : 'transparent' })}>
                <Plus size={14} color={palette.text} strokeWidth={2.2} />
              </Pressable>
            </View>

            {notice ? <Text style={{ color: '#DC2626', fontSize: 13, lineHeight: 19 }}>{notice}</Text> : null}
          </ScrollView>

          <View style={{ paddingHorizontal: 20, paddingTop: 16, gap: 10 }}>
            <Pressable
              onPress={() => printNow.mutate()}
              disabled={busy}
              accessibilityRole="button"
              style={(state) => ({ height: 52, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: isHovered(state) || state.pressed ? FYLL_LIME_HOVER : FYLL_LIME, opacity: busy && !printNow.isPending ? 0.6 : 1 })}
            >
              {printNow.isPending ? <ActivityIndicator color={FYLL_LIME_INK} /> : (
                <>
                  <Printer size={17} color={FYLL_LIME_INK} strokeWidth={2.2} />
                  <Text style={{ color: FYLL_LIME_INK, fontSize: 15, fontFamily: 'BricolageGrotesque_600SemiBold' }}>Print {parcels === 1 ? 'label' : `${parcels} labels`} now</Text>
                </>
              )}
            </Pressable>
            <Pressable
              onPress={() => addToQueue.mutate()}
              disabled={busy}
              accessibilityRole="button"
              style={(state) => ({ height: 50, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: palette.outline, opacity: busy && !addToQueue.isPending ? 0.5 : 1, backgroundColor: isHovered(state) || state.pressed ? palette.softFill : 'transparent' })}
            >
              {addToQueue.isPending ? <ActivityIndicator color={palette.text} /> : (
                <>
                  <ListPlus size={17} color={palette.text} strokeWidth={2} />
                  <Text style={{ color: palette.text, fontSize: 15, fontFamily: 'BricolageGrotesque_600SemiBold' }}>Add to print queue</Text>
                </>
              )}
            </Pressable>
            <Pressable
              onPress={() => {
                onClose();
                const carrierQuery = carrierName ? `&carrierName=${encodeURIComponent(carrierName)}` : '';
                router.push(`/order-label-preview?orderId=${order.id}${carrierQuery}`);
              }}
              hitSlop={6}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 6 }}
            >
              <SlidersHorizontal size={14} color={palette.muted} strokeWidth={2} />
              <Text style={{ color: palette.muted, fontSize: 13, fontFamily: 'BricolageGrotesque_600SemiBold' }}>More options (weight, courier, what's on the label)</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
