import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { CircleAlert, CircleCheck, RotateCcw } from 'lucide-react-native';
import useFyllStore, { type Order } from '@/lib/state/fyll-store';
import useAuthStore from '@/lib/state/auth-store';
import { usePaymentsPalette } from '@/components/payments/payments-ui';
import { describeShopperShareReason, sendShopperStage } from '@/lib/shopper-share';

const sentTime = (iso?: string | null) => {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const today = new Date().toDateString() === date.toDateString();
  return today ? time : `${date.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${time}`;
};

/** Where "Send to Fyll Shopper" got to for this order: sent, sending, or failed with the reason and Try again. */
export function ShopperShareStatus({ order }: { order: Order }) {
  const palette = usePaymentsPalette();
  const updateOrder = useFyllStore((s) => s.updateOrder);
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);

  const retry = useMutation({
    mutationFn: async () => {
      const latest = useFyllStore.getState().orders.find((entry) => entry.id === order.id) ?? order;
      return sendShopperStage(latest, 'confirmed', (id, updates) => updateOrder(id, updates, businessId), { retry: true });
    },
    onSuccess: (result) => {
      void Haptics.notificationAsync(result?.status === 'sent' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
    },
  });

  const share = order.shopperShare;
  if (!share?.enabled) return null;

  const sending = retry.isPending || share.status === 'pending';
  const sent = !sending && Boolean(share.lastStageSent) && share.status !== 'failed';
  const failed = !sending && !sent;

  const tone = sent ? palette.limeOnSurface : failed ? palette.danger : palette.muted;
  const label = sending
    ? 'Sending on WhatsApp…'
    : sent
      ? `Sent on WhatsApp${sentTime(share.sentAt) ? ` · ${sentTime(share.sentAt)}` : ''}`
      : share.status === 'failed'
        ? `Couldn't send: ${describeShopperShareReason(share.reason)}`
        : 'Not sent to Fyll Shopper yet';

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: failed ? palette.dangerBorder : palette.border, backgroundColor: failed ? palette.dangerBg : 'transparent' }}>
      {sending ? <ActivityIndicator size="small" color={palette.muted} /> : sent ? <CircleCheck size={17} color={tone} strokeWidth={2} /> : <CircleAlert size={17} color={tone} strokeWidth={2} />}
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Text style={{ color: palette.faint, fontSize: 12 }}>Fyll Shopper</Text>
        <Text style={{ color: failed ? palette.danger : palette.text, fontSize: 14 }}>{label}</Text>
      </View>
      {failed ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Try sending to Fyll Shopper again"
          onPress={() => retry.mutate()}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: palette.outline, opacity: pressed ? 0.6 : 1 })}
        >
          <RotateCcw size={14} color={palette.text} strokeWidth={2} />
          <Text style={{ color: palette.text, fontSize: 13.5, fontWeight: '600' }}>{share.status === 'failed' ? 'Try again' : 'Send now'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
