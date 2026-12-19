import React, { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { Check } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import useAuthStore from '@/lib/state/auth-store';
import type { SocialCheckoutDraft } from '@/lib/state/fyll-store';
import { DEFAULT_READY_DAYS } from '@/lib/bill-order-plan';
import { confirmPaymentAndCreateOrder, type BillOrderResult } from '@/lib/order-from-bill';
import { ReadyDaysPicker } from '@/components/lite/ReadyDaysPicker';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';

// One step from "they say they paid" to an order: pick (or type) how many days, see the date, tap once.
export function QuickOrderCard({ draft, title, hint, onDone, children, notReceived }: {
  draft: SocialCheckoutDraft;
  title: string;
  hint: string;
  onDone: (result: BillOrderResult) => void | Promise<void>;
  children?: React.ReactNode;
  /** Shown left of the main button: the customer says they paid but the money never came. */
  notReceived?: { onPress: () => void; isPending: boolean };
}) {
  const palette = usePaymentsPalette();
  const buttonLabel = useBricolageButtonLabel();
  const { currencySymbol } = useBusinessCurrency();
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const staffName = useAuthStore((s) => s.currentUser?.name);
  const [days, setDays] = useState<number | null>(DEFAULT_READY_DAYS);
  const alreadyVerified = draft.status === 'verified';
  const firstName = draft.customerName?.trim().split(/\s+/)[0];

  const createOrder = useMutation({
    mutationFn: async (readyDays: number) => {
      if (!businessId) throw new Error('Your workspace is still loading. Please try again in a moment.');
      return confirmPaymentAndCreateOrder({ draft, readyDays, businessId, staffName, currencySymbol });
    },
    onSuccess: (result) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      return onDone(result);
    },
  });

  const canSubmit = days !== null && !createOrder.isPending;
  return (
    <View style={{ borderRadius: 18, backgroundColor: palette.card, borderWidth: 1, borderColor: palette.border, padding: 16, gap: 16 }}>
      <View style={{ gap: 4 }}>
        <Text style={{ color: palette.text, fontSize: 16, fontWeight: '600' }}>{title}</Text>
        <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>{hint}</Text>
      </View>

      {children}

      <ReadyDaysPicker label="Ready in how many days?" value={days} onChange={setDays} disabled={createOrder.isPending} customerFirstName={firstName} />

      {createOrder.isError ? (
        <View style={{ padding: 12, borderRadius: 12, backgroundColor: palette.dangerBg, borderWidth: 1, borderColor: palette.dangerBorder }}>
          <Text style={{ color: palette.danger, fontSize: 14, lineHeight: 20 }}>
            {createOrder.error instanceof Error && /^(This bill|An order was|Your workspace)/.test(createOrder.error.message)
              ? createOrder.error.message
              : 'Could not finish. Check your connection and tap again. It will not make two orders.'}
          </Text>
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 10 }}>
      {notReceived ? (
        <Pressable
          accessibilityRole="button"
          disabled={notReceived.isPending || createOrder.isPending}
          onPress={notReceived.onPress}
          style={(state) => ({ flex: 1, height: 52, borderRadius: 999, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: palette.dangerBorder, backgroundColor: isHovered(state) || state.pressed ? palette.dangerBg : 'transparent' })}
        >
          {notReceived.isPending ? <ActivityIndicator size="small" color={palette.danger} /> : <Text style={[{ color: palette.danger, fontSize: 16 }, buttonLabel]}>Not received</Text>}
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !canSubmit, busy: createOrder.isPending }}
        disabled={!canSubmit}
        onPress={() => { if (days !== null) createOrder.mutate(days); }}
        style={(state) => ({
          flex: notReceived ? 1.6 : undefined,
          height: 52,
          borderRadius: 999,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          backgroundColor: days === null ? palette.softFill : isHovered(state) ? FYLL_LIME_HOVER : FYLL_LIME,
          opacity: state.pressed || createOrder.isPending ? 0.8 : 1,
        })}
      >
        {createOrder.isPending ? <ActivityIndicator size="small" color={FYLL_LIME_INK} /> : <Check size={17} color={days === null ? palette.faint : FYLL_LIME_INK} strokeWidth={2.6} />}
        <Text style={[{ color: days === null ? palette.faint : FYLL_LIME_INK, fontSize: 16 }, buttonLabel]}>
          {createOrder.isPending ? 'Making the order' : alreadyVerified ? 'Create order' : 'Payment received'}
        </Text>
      </Pressable>
      </View>
    </View>
  );
}
