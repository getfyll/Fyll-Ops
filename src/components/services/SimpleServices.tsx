import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation } from '@tanstack/react-query';
import { Plus } from 'lucide-react-native';
import { isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { Chip, ErrorLine, Field, Group, ServicesButton, ServicesSheet, SheetBody, TextButton, parseMoney } from '@/components/services/services-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { DEFAULT_DURATION_MINUTES, formatDuration } from '@/lib/bookings';
import { errorText } from '@/lib/services-api';
import { serviceDetails, withDuration, type ServiceDetails } from '@/lib/simple-services';
import useAuthStore from '@/lib/state/auth-store';
import useFyllStore, { generateProductId, generateVariantBarcode } from '@/lib/state/fyll-store';
import { usePageHeadingStyle } from '@/lib/page-heading';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useTabBarHeight } from '@/lib/useTabBarHeight';

const DURATIONS = [30, 45, 60, 90, 120, 180, 240];

// What the business does: name, price, deposit and how long it takes. Same service records as Fyll Ops, with less to fill in.
export function SimpleServices() {
  const palette = usePaymentsPalette();
  const { isMobile, isDesktop } = useBreakpoint();
  const tabBarHeight = useTabBarHeight();
  const heading = usePageHeadingStyle(isMobile);
  const { formatMoney } = useBusinessCurrency();
  const products = useFyllStore((s) => s.products);
  const services = useMemo(() => products.map(serviceDetails).filter((item): item is ServiceDetails => item !== null).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)), [products]);
  const [editing, setEditing] = useState<string | null>(null); // a service id, or 'new'
  const close = () => setEditing(null);

  return (
    <View style={{ flex: 1, backgroundColor: palette.page }}>
      <SafeAreaView style={{ flex: 1 }} edges={isDesktop ? [] : ['top']}>
        {/* Same frame as Invoices and Customers: 1456 wide with 28px sides on a computer. */}
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: isDesktop ? 28 : isMobile ? 24 : 28, paddingTop: isDesktop ? 36 : 14, paddingBottom: isDesktop ? 48 : tabBarHeight + 24, gap: 18, width: '100%', maxWidth: isDesktop ? 1456 : 760, alignSelf: isDesktop ? undefined : 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <Text accessibilityRole="header" style={{ color: palette.text, ...heading }} numberOfLines={1}>Services</Text>
              {isDesktop ? <Text style={{ color: palette.faint, fontSize: 14 }}>What you do, the price, the deposit and how long it takes.</Text> : null}
            </View>
            <ServicesButton label="Add service" Icon={Plus} onPress={() => setEditing('new')} />
          </View>
          {services.length === 0 ? (
            <Text style={{ color: palette.muted, fontSize: 15, lineHeight: 22 }}>Add what you do, the price and how long it takes. You will pick from this list when you book someone.</Text>
          ) : (
            <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, overflow: 'hidden' }}>
              {isDesktop ? (
                <View style={{ flexDirection: 'row', gap: 16, paddingHorizontal: 22, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: palette.hairline }}>
                  {[['Service', 1], ['Length', 0], ['Deposit', 0], ['Price', 0]].map(([label, grow]) => (
                    <Text key={String(label)} style={{ flex: Number(grow) || undefined, width: grow ? undefined : 130, textAlign: grow ? 'left' : 'right', color: palette.muted, fontSize: 13, fontWeight: '500' }}>{label}</Text>
                  ))}
                </View>
              ) : null}
              {services.map((item, index) => isDesktop ? (
                <Pressable key={item.id} accessibilityRole="button" onPress={() => setEditing(item.id)} style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 60, paddingHorizontal: 22, borderTopWidth: index ? 1 : 0, borderTopColor: palette.hairline, opacity: item.active ? 1 : 0.55, backgroundColor: isHovered(state) || state.pressed ? palette.cardHover : 'transparent' })}>
                  <Text style={{ flex: 1, color: palette.text, fontSize: 15, fontWeight: '500' }} numberOfLines={1}>{item.name}{item.active ? '' : ' · hidden from booking'}</Text>
                  <Text style={{ width: 130, textAlign: 'right', color: palette.textSoft, fontSize: 14 }}>{formatDuration(item.durationMinutes)}</Text>
                  <Text style={{ width: 130, textAlign: 'right', color: palette.textSoft, fontSize: 14, fontVariant: ['tabular-nums'] }}>{item.deposit ? formatMoney(item.deposit) : 'None'}</Text>
                  <Text style={{ width: 130, textAlign: 'right', color: palette.text, fontSize: 15, fontWeight: '500', fontVariant: ['tabular-nums'] }}>{item.price ? formatMoney(item.price) : 'Changes'}</Text>
                </Pressable>
              ) : (
                <Pressable key={item.id} accessibilityRole="button" onPress={() => setEditing(item.id)} style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: index ? 1 : 0, borderTopColor: palette.hairline, opacity: item.active ? 1 : 0.55, backgroundColor: isHovered(state) || state.pressed ? palette.cardHover : 'transparent' })}>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }} numberOfLines={1}>{item.name}</Text>
                    <Text style={{ color: palette.muted, fontSize: 13 }} numberOfLines={1}>{item.active ? `${formatDuration(item.durationMinutes)}${item.deposit ? `, ${formatMoney(item.deposit)} deposit` : ''}` : 'Hidden from booking'}</Text>
                  </View>
                  <Text style={{ color: palette.text, fontSize: 15, fontWeight: '500', fontVariant: ['tabular-nums'] }}>{item.price ? formatMoney(item.price) : 'No set price'}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
      <ServicesSheet onClose={close}>
        {editing ? <ServiceForm key={editing} service={services.find((item) => item.id === editing)} onClose={close} /> : null}
      </ServicesSheet>
    </View>
  );
}

function ServiceForm({ service, onClose }: { service?: ServiceDetails; onClose: () => void }) {
  const { currencySymbol } = useBusinessCurrency();
  const addProduct = useFyllStore((s) => s.addProduct);
  const updateProduct = useFyllStore((s) => s.updateProduct);
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const staff = useAuthStore((s) => s.currentUser?.name);
  const [name, setName] = useState<string>(service?.name ?? '');
  const [price, setPrice] = useState<string>(service?.price ? String(service.price) : '');
  const [deposit, setDeposit] = useState<string>(service?.deposit ? String(service.deposit) : '');
  const [duration, setDuration] = useState<number>(service?.durationMinutes ?? DEFAULT_DURATION_MINUTES);
  const [problem, setProblem] = useState<string>('');
  const durations = DURATIONS.includes(duration) ? DURATIONS : [...DURATIONS, duration].sort((a, b) => a - b);

  const save = useMutation({
    mutationFn: async (active: boolean) => {
      const amount = parseMoney(price);
      const existing = service ? useFyllStore.getState().products.find((item) => item.id === service.id) : undefined;
      const shared = { name: name.trim(), serviceDeposit: parseMoney(deposit) || undefined, isDiscontinued: !active, discontinuedAt: active ? undefined : new Date().toISOString() };
      // Leave the saved length alone unless it was changed here, so wording like "3 days" set in Fyll Ops is kept.
      const serviceFields = existing && duration === service?.durationMinutes ? existing.serviceFields : withDuration(existing?.serviceFields, duration);
      if (existing) {
        await updateProduct(existing.id, { ...shared, serviceFields, variants: existing.variants.map((variant, index) => index === 0 ? { ...variant, sellingPrice: amount } : variant) }, businessId);
        return;
      }
      const id = generateProductId();
      await addProduct({
        ...shared, id, serviceFields, description: '', categories: [], lowStockThreshold: 0, productType: 'service', serviceTags: [], serviceUsesGlobalPricing: true, serviceVariables: [],
        variants: [{ id: `${id}-1`, sku: `${shared.name.substring(0, 3).toUpperCase()}-SRV`, barcode: generateVariantBarcode(), variableValues: {}, stock: 0, sellingPrice: amount }],
        createdAt: new Date().toISOString(), createdBy: staff,
      }, businessId);
    },
    onSuccess: onClose,
  });

  const submit = (active: boolean) => {
    if (!name.trim()) { setProblem('Give the service a name.'); return; }
    if (parseMoney(price) > 0 && parseMoney(deposit) > parseMoney(price)) { setProblem('The deposit cannot be more than the price.'); return; }
    setProblem('');
    save.mutate(active);
  };

  return (
    <SheetBody
      title={service ? 'Edit service' : 'Add service'}
      onClose={onClose}
      footer={<><ErrorLine text={problem || (save.isError ? errorText(save.error) : '')} /><ServicesButton label="Save service" onPress={() => submit(service?.active ?? true)} busy={save.isPending} /></>}
    >
      <Field label="Name" value={name} onChangeText={setName} placeholder="Like Knotless braids" autoCapitalize="sentences" />
      <Field label={`Price (${currencySymbol})`} value={price} onChangeText={setPrice} keyboardType="numeric" placeholder="Leave empty if it changes each time" />
      <Field label={`Deposit (${currencySymbol})`} value={deposit} onChangeText={setDeposit} keyboardType="numeric" placeholder="Leave empty for no deposit" />
      <Group title="How long it takes">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {durations.map((item) => <Chip key={item} label={formatDuration(item)} selected={duration === item} onPress={() => setDuration(item)} />)}
        </View>
      </Group>
      {service ? <View style={{ alignItems: 'center' }}><TextButton label={service.active ? 'Stop offering this service' : 'Offer this service again'} disabled={save.isPending} onPress={() => submit(!service.active)} /></View> : null}
    </SheetBody>
  );
}
