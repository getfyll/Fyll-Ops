import React, { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { BellRing } from 'lucide-react-native';
import { FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { useIsServices } from '@/lib/services-api';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';

// Fyll Services asks once, in a proper window, to turn on notifications for payments. Fyll Ops keeps its
// small corner card (passed in as `fallback`). The browser's own Allow box only shows after the tap.
export function NotificationAsk({ show, onEnable, onDismiss, fallback }: { show: boolean; onEnable: () => Promise<void>; onDismiss: () => void; fallback: React.ReactNode }) {
  const isServices = useIsServices();
  const palette = usePaymentsPalette();
  const buttonLabel = useBricolageButtonLabel();
  const [busy, setBusy] = useState<boolean>(false);
  if (!show) return null;
  if (!isServices) return <>{fallback}</>;

  const enable = async () => {
    setBusy(true);
    try { await onEnable(); } finally { setBusy(false); onDismiss(); }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onDismiss}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.55)' }}>
        <Pressable accessibilityLabel="Not now" onPress={onDismiss} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
        <View style={{ width: '100%', maxWidth: 380, borderRadius: 28, padding: 24, gap: 18, alignItems: 'center', backgroundColor: palette.card, borderWidth: 1, borderColor: palette.border }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(213,224,87,0.16)' }}>
            <View style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: FYLL_LIME }}>
              <BellRing size={22} color={FYLL_LIME_INK} strokeWidth={2.3} />
            </View>
          </View>
          <View style={{ gap: 6, alignItems: 'center' }}>
            <Text style={{ color: palette.text, fontSize: 20, fontWeight: '700', textAlign: 'center' }}>Know the moment you are paid</Text>
            <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' }}>Get a notification when a customer pays a deposit or balance, or uploads a receipt for you to check.</Text>
          </View>
          <View style={{ alignSelf: 'stretch', gap: 6 }}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => { void enable(); }}
              style={(state) => ({ height: 52, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: isHovered(state) || state.pressed ? FYLL_LIME_HOVER : FYLL_LIME, opacity: busy ? 0.7 : 1 })}
            >
              <Text style={{ color: FYLL_LIME_INK, fontSize: 16, ...buttonLabel }}>{busy ? 'One moment…' : 'Allow notifications'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={onDismiss} style={{ height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: palette.muted, fontSize: 14, fontWeight: '600' }}>Not now</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
