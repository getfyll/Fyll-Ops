import React, { useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react-native';
import { DesktopSidebar } from '@/components/DesktopSidebar';
import { LiteRows, useLitePageStyle } from '@/components/lite/LiteRowList';
import { BackButton, FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { readMoney } from '@/lib/bill-draft';
import { buildLiteProducts, matchesProductSearch, soldLabel } from '@/lib/lite-products';
import { shortLiteDate, type LiteRow } from '@/lib/lite-rows';
import { usePageHeadingStyle } from '@/lib/page-heading';
import useAuthStore from '@/lib/state/auth-store';
import useFyllStore, { generateProductId, generateVariantBarcode, type Product } from '@/lib/state/fyll-store';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';

// Fyll Lite · More · Products: everything the seller has billed, saved on its own when a bill becomes an order, most
// sold first. Fix a name or price, or add one. No stock counts: that is what Fyll Ops is for.

type Editing = { id: string | null; name: string; price: string };

export default function LiteProductsScreen() {
  const router = useRouter();
  const palette = usePaymentsPalette();
  const buttonLabel = useBricolageButtonLabel();
  const { isDesktop, isMobile } = useBreakpoint();
  const pageStyle = useLitePageStyle();
  const headingStyle = usePageHeadingStyle(isMobile);
  const { formatMoney, currencySymbol } = useBusinessCurrency();
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const staffName = useAuthStore((s) => s.currentUser?.name ?? 'Staff');
  const products = useFyllStore((s) => s.products);
  const orders = useFyllStore((s) => s.orders);
  const addProduct = useFyllStore((s) => s.addProduct);
  const updateProduct = useFyllStore((s) => s.updateProduct);
  const deleteProduct = useFyllStore((s) => s.deleteProduct);

  const [query, setQuery] = useState<string>('');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<boolean>(false);

  const list = useMemo(() => buildLiteProducts(products, orders), [products, orders]);
  const shown = useMemo(() => list.filter((product) => matchesProductSearch(product, query)), [list, query]);
  const rows: LiteRow[] = shown.map((product) => ({
    id: product.id,
    name: product.name,
    amount: product.price,
    detail: product.lastSoldMs ? `Last sold ${shortLiteDate(new Date(product.lastSoldMs))}` : 'Added to your products',
    label: soldLabel(product.timesSold),
    tone: product.timesSold > 0 ? 'verified' : 'closed',
    needsAction: false,
    createdAtMs: product.lastSoldMs,
  }));

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/settings' as never));
  const open = (id: string) => {
    const product = products.find((entry) => entry.id === id);
    if (!product) return;
    setConfirmRemove(false);
    setEditing({ id, name: product.name, price: String(product.variants[0]?.sellingPrice ?? '') });
  };

  const save = useMutation({
    mutationFn: async (draft: Editing) => {
      const name = draft.name.trim();
      const price = readMoney(draft.price);
      if (!name) throw new Error('Give it a name.');
      if (draft.id) {
        const product = products.find((entry) => entry.id === draft.id);
        if (!product) throw new Error('This product is no longer here.');
        const [first, ...rest] = product.variants;
        await updateProduct(product.id, { name, variants: first ? [{ ...first, sellingPrice: price }, ...rest] : product.variants }, businessId);
        return;
      }
      // Same shape as a product saved from a bill (see order-from-bill.ts).
      const productId = generateProductId();
      const product: Product = {
        id: productId,
        name,
        description: 'Added in Fyll Lite.',
        categories: ['Custom'],
        variants: [{
          id: `${productId}-1`,
          sku: `CUSTOM-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
          barcode: generateVariantBarcode(),
          variableValues: {},
          stock: 0,
          sellingPrice: price,
        }],
        lowStockThreshold: 0,
        createdAt: new Date().toISOString(),
        productType: 'product',
        createdBy: staffName,
        useGlobalStock: false,
      };
      await addProduct(product, businessId);
    },
    onSuccess: () => setEditing(null),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => { await deleteProduct(id, businessId); },
    onSuccess: () => { setEditing(null); setConfirmRemove(false); },
  });

  const addButton = (
    <Pressable
      accessibilityRole="button"
      onPress={() => { save.reset(); setConfirmRemove(false); setEditing({ id: null, name: '', price: '' }); }}
      style={(state) => ({ height: 46, paddingHorizontal: 20, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, backgroundColor: isHovered(state) || state.pressed ? FYLL_LIME_HOVER : FYLL_LIME })}
    >
      <Plus size={17} color={FYLL_LIME_INK} strokeWidth={2.6} />
      <Text style={{ color: FYLL_LIME_INK, fontSize: 15, ...buttonLabel }}>Add product</Text>
    </Pressable>
  );

  const field = (label: string, value: string, onChangeText: (value: string) => void, options: { prefix?: string; numeric?: boolean; placeholder: string; autoFocus?: boolean }) => (
    <View style={{ gap: 6 }}>
      <Text style={{ color: palette.muted, fontSize: 13, fontWeight: '600' }}>{label}</Text>
      <View style={{ height: 50, borderRadius: 14, borderWidth: 1, borderColor: palette.outline, backgroundColor: palette.inset, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {options.prefix ? <Text style={{ color: palette.faint, fontSize: 15 }}>{options.prefix}</Text> : null}
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={options.placeholder}
          placeholderTextColor={palette.faint}
          keyboardType={options.numeric ? 'number-pad' : 'default'}
          autoCapitalize={options.numeric ? 'none' : 'sentences'}
          autoFocus={options.autoFocus}
          style={[{ flex: 1, minWidth: 0, height: 48, color: palette.text, fontSize: 15 }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null]}
        />
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: palette.page }}>
      {isDesktop ? <DesktopSidebar /> : null}
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={[pageStyle, { width: '100%' }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <BackButton onPress={goBack} palette={palette} label="Back to More" />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: palette.text, ...headingStyle }} numberOfLines={1}>Products</Text>
            </View>
            {isDesktop ? addButton : null}
          </View>
          <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>
            Saved from your bills, most sold first. Fix a name or price any time.
          </Text>
          {isDesktop ? null : addButton}

          {list.length > 8 ? (
            <View style={{ height: 48, borderRadius: 999, borderWidth: 1, borderColor: palette.outline, backgroundColor: palette.card, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Search size={17} color={palette.faint} strokeWidth={2} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search products"
                placeholderTextColor={palette.faint}
                style={[{ flex: 1, minWidth: 0, height: 46, color: palette.text, fontSize: 15 }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null]}
              />
            </View>
          ) : null}

          {list.length === 0 ? (
            <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, padding: 24, gap: 6, alignItems: 'center' }}>
              <Text style={{ color: palette.text, fontSize: 16, fontWeight: '600' }}>No products yet</Text>
              <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20, textAlign: 'center', maxWidth: 360 }}>
                When a customer pays a bill, each thing on it is saved here with its price. You can also add one yourself.
              </Text>
            </View>
          ) : shown.length === 0 ? (
            <Text style={{ color: palette.muted, fontSize: 14, textAlign: 'center', paddingVertical: 20 }}>Nothing matches "{query.trim()}".</Text>
          ) : (
            <LiteRows rows={rows} onOpen={open} />
          )}

          {list.length > 0 ? (
            <Text style={{ color: palette.faint, fontSize: 13, lineHeight: 19 }}>
              Want to know how many are left? Fyll Ops counts your stock after every sale. Switch in More.
            </Text>
          ) : null}
        </ScrollView>
      </SafeAreaView>

      <Modal visible={editing !== null} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <Pressable onPress={() => setEditing(null)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
            <Pressable
              onPress={(event) => event.stopPropagation?.()}
              style={{ width: '100%', maxWidth: 460, backgroundColor: palette.card, borderRadius: 24, borderWidth: 1, borderColor: palette.border, padding: 20, gap: 16 }}
            >
              {editing ? (
                <>
                  <Text style={{ color: palette.text, fontSize: 18, fontWeight: '600' }}>{editing.id ? 'Edit product' : 'Add a product'}</Text>
                  {field('Name', editing.name, (name) => setEditing({ ...editing, name }), { placeholder: 'Face serum 30ml', autoFocus: !editing.id })}
                  {field('Price', editing.price, (price) => setEditing({ ...editing, price: price.replace(/[^\d,.]/g, '') }), { prefix: currencySymbol, numeric: true, placeholder: '8,500' })}
                  {save.error ? <Text style={{ color: palette.danger, fontSize: 13 }}>{save.error instanceof Error ? save.error.message : 'Could not save. Try again.'}</Text> : null}
                  <Pressable
                    accessibilityRole="button"
                    disabled={save.isPending || !editing.name.trim()}
                    onPress={() => save.mutate(editing)}
                    style={(state) => ({ height: 50, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: isHovered(state) || state.pressed ? FYLL_LIME_HOVER : FYLL_LIME, opacity: editing.name.trim() ? 1 : 0.5 })}
                  >
                    {save.isPending ? <ActivityIndicator color={FYLL_LIME_INK} /> : <Text style={{ color: FYLL_LIME_INK, fontSize: 15, ...buttonLabel }}>{editing.id ? 'Save' : `Add${readMoney(editing.price) > 0 ? ` · ${formatMoney(readMoney(editing.price))}` : ''}`}</Text>}
                  </Pressable>
                  {editing.id ? (
                    confirmRemove ? (
                      <View style={{ gap: 10 }}>
                        <Text style={{ color: palette.muted, fontSize: 13, lineHeight: 19 }}>Remove it from your products? Past bills and orders keep it.</Text>
                        <View style={{ flexDirection: 'row', gap: 10 }}>
                          <Pressable accessibilityRole="button" onPress={() => setConfirmRemove(false)} style={{ flex: 1, height: 44, borderRadius: 999, borderWidth: 1, borderColor: palette.outline, alignItems: 'center', justifyContent: 'center' }}>
                            <Text style={{ color: palette.text, fontSize: 14, ...buttonLabel }}>Keep it</Text>
                          </Pressable>
                          <Pressable accessibilityRole="button" disabled={remove.isPending} onPress={() => editing.id && remove.mutate(editing.id)} style={{ flex: 1, height: 44, borderRadius: 999, borderWidth: 1, borderColor: palette.danger, alignItems: 'center', justifyContent: 'center' }}>
                            <Text style={{ color: palette.danger, fontSize: 14, ...buttonLabel }}>{remove.isPending ? 'Removing…' : 'Remove'}</Text>
                          </Pressable>
                        </View>
                      </View>
                    ) : (
                      <Pressable accessibilityRole="button" onPress={() => setConfirmRemove(true)} style={{ alignSelf: 'center', minHeight: 36, justifyContent: 'center' }}>
                        <Text style={{ color: palette.danger, fontSize: 14, fontWeight: '600' }}>Remove product</Text>
                      </Pressable>
                    )
                  ) : null}
                </>
              ) : null}
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
