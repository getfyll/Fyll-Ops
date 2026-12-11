// Quick product labels from the product page: pick copies per variant, then print straight away or
// add to the Fyll Print queue, without leaving the page. "More options" opens the full label screen.
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import * as Print from 'expo-print';
import { ListPlus, Minus, Plus, Printer, SlidersHorizontal, X } from 'lucide-react-native';
import { useMutation } from '@tanstack/react-query';
import type { Product, ProductVariant } from '@/lib/state/fyll-store';
import useAuthStore from '@/lib/state/auth-store';
import { FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { addFyllPrintQueueItem, createInventoryPrintQueueItems } from '@/lib/fyll-print-queue';
import { buildProductLabelsHtml } from '@/lib/product-label-html';
import { printHtmlDirect, waitForSheetsToClose } from '@/lib/printer/direct-print';
import { downloadInventoryLabelPdf } from '@/lib/shipping-label-pdf';
import { printHtmlOnWeb } from '@/lib/print-html-web';
import { useSavedPrinter } from '@/lib/printer/useSavedPrinter';
import { ProductLabelPreview } from '@/components/labels/ProductLabelPreview';

const LABEL_SIZE = { widthMm: 50, heightMm: 30 };
const MAX_COPIES = 99;

const variantName = (variant: ProductVariant) => Object.values(variant.variableValues ?? {}).filter(Boolean).join(' — ');
const productCode = (variant: ProductVariant) => variant.barcode || variant.sku || 'fyll';

export function QuickLabelSheet({
  product,
  variantId,
  visible,
  onClose,
  onDone,
}: {
  product: Product;
  variantId?: string | null; // one variant, or all of them when empty
  visible: boolean;
  onClose: () => void;
  onDone?: (message: string, kind?: 'success' | 'error') => void;
}) {
  const palette = usePaymentsPalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const isWide = screenWidth >= 700;
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const printer = useSavedPrinter('product');
  const [copies, setCopies] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState<string>('');

  const variants = useMemo(() => {
    if (variantId) return product.variants.filter((variant) => variant.id === variantId);
    return product.variants;
  }, [product.variants, variantId]);

  useEffect(() => {
    if (!visible) return;
    setCopies(Object.fromEntries(variants.map((variant) => [variant.id, 1])));
    setNotice('');
  }, [visible, variants]);

  const copiesFor = (variant: ProductVariant) => copies[variant.id] ?? 1;
  const chosen = variants.filter((variant) => copiesFor(variant) > 0);
  const total = chosen.reduce((sum, variant) => sum + copiesFor(variant), 0);
  const step = (variant: ProductVariant, delta: number) => {
    Haptics.selectionAsync();
    setCopies((current) => ({ ...current, [variant.id]: Math.max(0, Math.min(MAX_COPIES, (current[variant.id] ?? 1) + delta)) }));
  };

  const buildHtml = () => buildProductLabelsHtml(
    chosen.flatMap((variant) => Array.from({ length: copiesFor(variant) }, () => {
      const code = productCode(variant);
      return {
        title: product.name,
        variant: variantName(variant) || undefined,
        code,
        codeLine: variant.sku && variant.sku !== code ? `${code} · ${variant.sku}` : code,
      };
    })),
    LABEL_SIZE,
  );

  // Close this sheet first: the printing pop-up (or print dialog) can't open on top of it on iPhone.
  const printNow = useMutation({
    mutationFn: async () => {
      const html = buildHtml();
      const count = total;
      const pdfItems = chosen.flatMap((variant) => Array.from({ length: copiesFor(variant) }, () => ({
        sku: variant.sku ?? '',
        barcode: variant.barcode ?? '',
        productName: product.name,
        variantName: variantName(variant),
      })));
      onClose();
      await waitForSheetsToClose();
      if (await printHtmlDirect(html, LABEL_SIZE, 'product')) return count;
      if (Platform.OS === 'web' && isWide) await printHtmlOnWeb(html, `${product.name} labels`);
      else if (Platform.OS === 'web') downloadInventoryLabelPdf(pdfItems, LABEL_SIZE.widthMm, LABEL_SIZE.heightMm, `${product.name} labels.pdf`);
      else await Print.printAsync({ html, width: Math.round(LABEL_SIZE.widthMm * 2.83465), height: Math.round(LABEL_SIZE.heightMm * 2.83465) });
      return count;
    },
    onSuccess: (count) => onDone?.(`${count} label${count === 1 ? '' : 's'} printed`),
    onError: (error) => onDone?.(error instanceof Error ? error.message : 'Could not print.', 'error'),
  });

  const addToQueue = useMutation({
    mutationFn: async () => {
      const items = createInventoryPrintQueueItems(product, chosen, Object.fromEntries(chosen.map((variant) => [variant.id, copiesFor(variant)])));
      for (const item of items) await addFyllPrintQueueItem(item, businessId);
    },
    onSuccess: () => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onDone?.(`${total} label${total === 1 ? '' : 's'} added to the Fyll Print queue`);
      onClose();
    },
    onError: () => setNotice('Could not add to the queue. Try again.'),
  });

  const busy = printNow.isPending || addToQueue.isPending;
  const canAct = total > 0 && !busy;
  const first = chosen[0] ?? variants[0];

  return (
    <Modal visible={visible} transparent animationType={isWide ? 'fade' : 'slide'} onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: palette.isDark ? 'rgba(0,0,0,0.62)' : 'rgba(20,20,20,0.38)', justifyContent: isWide ? 'center' : 'flex-end', alignItems: 'center', padding: isWide ? 24 : 0 }}>
        <Pressable
          onPress={() => undefined}
          style={{
            width: '100%',
            maxWidth: isWide ? 460 : undefined,
            maxHeight: '88%',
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
              <Text style={{ color: palette.text, fontSize: 20, fontFamily: 'BricolageGrotesque_700Bold', letterSpacing: -0.4 }}>Product labels</Text>
              <Text style={{ color: palette.faint, fontSize: 13, marginTop: 2 }} numberOfLines={1}>
                {product.name} · 50 × 30 mm{printer ? ` · ${printer.name}` : ''}
              </Text>
            </View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={(state) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: state.pressed ? palette.softFill : palette.inset, borderWidth: 1, borderColor: palette.border })}>
              <X size={16} color={palette.muted} strokeWidth={2.4} />
            </Pressable>
          </View>

          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, gap: 14 }} showsVerticalScrollIndicator={false}>
            {first ? (
              <View style={{ alignItems: 'center', paddingVertical: 6 }}>
                <ProductLabelPreview
                  title={product.name}
                  sub={variantName(first) || undefined}
                  code={productCode(first)}
                  codeLine={productCode(first)}
                  width={220}
                  aspectRatio={LABEL_SIZE.widthMm / LABEL_SIZE.heightMm}
                />
              </View>
            ) : null}

            <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.inset, paddingHorizontal: 14 }}>
              {variants.map((variant, index) => {
                const count = copiesFor(variant);
                return (
                  <View key={variant.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: palette.hairline, opacity: count > 0 ? 1 : 0.5 }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ color: palette.text, fontSize: 14, fontWeight: '600' }} numberOfLines={1}>{variantName(variant) || product.name}</Text>
                      <Text style={{ color: palette.faint, fontSize: 12, marginTop: 1 }} numberOfLines={1}>{productCode(variant)} · {variant.stock ?? 0} in stock</Text>
                    </View>
                    <Pressable onPress={() => step(variant, -1)} hitSlop={6} accessibilityLabel="One less" style={(state) => ({ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: palette.outline, backgroundColor: state.pressed ? palette.softFill : 'transparent' })}>
                      <Minus size={14} color={palette.text} strokeWidth={2.2} />
                    </Pressable>
                    <Text style={{ color: palette.text, fontSize: 15, fontWeight: '700', minWidth: 24, textAlign: 'center' }}>{count}</Text>
                    <Pressable onPress={() => step(variant, 1)} hitSlop={6} accessibilityLabel="One more" style={(state) => ({ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: palette.outline, backgroundColor: state.pressed ? palette.softFill : 'transparent' })}>
                      <Plus size={14} color={palette.text} strokeWidth={2.2} />
                    </Pressable>
                  </View>
                );
              })}
            </View>

            {notice ? <Text style={{ color: '#DC2626', fontSize: 13, lineHeight: 19 }}>{notice}</Text> : null}
          </ScrollView>

          <View style={{ paddingHorizontal: 20, paddingTop: 16, gap: 10 }}>
            <Pressable
              onPress={() => printNow.mutate()}
              disabled={!canAct}
              accessibilityRole="button"
              style={(state) => ({ height: 52, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: canAct ? (isHovered(state) || state.pressed ? FYLL_LIME_HOVER : FYLL_LIME) : palette.softFill })}
            >
              {printNow.isPending ? <ActivityIndicator color={FYLL_LIME_INK} /> : (
                <>
                  <Printer size={17} color={canAct ? FYLL_LIME_INK : palette.faint} strokeWidth={2.2} />
                  <Text style={{ color: canAct ? FYLL_LIME_INK : palette.faint, fontSize: 15, fontFamily: 'BricolageGrotesque_600SemiBold' }}>Print {total} label{total === 1 ? '' : 's'} now</Text>
                </>
              )}
            </Pressable>
            <Pressable
              onPress={() => addToQueue.mutate()}
              disabled={!canAct}
              accessibilityRole="button"
              style={(state) => ({ height: 50, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: palette.outline, opacity: canAct ? 1 : 0.5, backgroundColor: isHovered(state) || state.pressed ? palette.softFill : 'transparent' })}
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
                router.push({ pathname: '/label-print', params: variantId ? { productId: product.id, variantId } : { productId: product.id, bulk: '1' } });
              }}
              hitSlop={6}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 6 }}
            >
              <SlidersHorizontal size={14} color={palette.muted} strokeWidth={2} />
              <Text style={{ color: palette.muted, fontSize: 13, fontFamily: 'BricolageGrotesque_600SemiBold' }}>More options (size, price, SKU)</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
