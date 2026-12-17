import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Check, ChevronRight, Copy, MessageCircle } from 'lucide-react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { buildOrderTrackingMessage } from '@/lib/order-from-bill';
import { openWhatsApp } from '@/lib/open-whatsapp';
import type { Order } from '@/lib/state/fyll-store';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';

// The order is made: send the customer the message with the Fyll tracking page.
export function SendTrackingCard({ order, onOpenOrder }: { order: Order; onOpenOrder: () => void }) {
  const palette = usePaymentsPalette();
  const buttonLabel = useBricolageButtonLabel();
  const { businessName, businessSlug } = useBusinessSettings();
  const [copied, setCopied] = useState<boolean>(false);
  const message = buildOrderTrackingMessage(order, { businessName, businessSlug });
  const firstName = order.customerName !== 'Customer' ? order.customerName.trim().split(/\s+/)[0] : '';

  const handleSend = () => openWhatsApp(order.customerPhone, message);

  const handleCopy = async () => {
    await Clipboard.setStringAsync(message);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <View style={{ borderRadius: 18, backgroundColor: palette.card, borderWidth: 1, borderColor: palette.border, overflow: 'hidden' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open order ${order.orderNumber}`}
        onPress={onOpenOrder}
        style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderBottomWidth: 1, borderBottomColor: palette.hairline, backgroundColor: isHovered(state) || state.pressed ? palette.cardHover : 'transparent' })}
      >
        <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: FYLL_LIME, alignItems: 'center', justifyContent: 'center' }}>
          <Check size={17} color={FYLL_LIME_INK} strokeWidth={2.8} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: palette.text, fontSize: 16, fontWeight: '600' }}>{firstName ? `Order made for ${firstName}` : 'Order made'}</Text>
          <Text style={{ color: palette.muted, fontSize: 14 }}>{order.orderNumber} · {order.status}</Text>
        </View>
        <ChevronRight size={18} color={palette.faint} strokeWidth={2.2} />
      </Pressable>
      <View style={{ padding: 16, gap: 12 }}>
        <Text style={{ color: palette.text, fontSize: 14, fontWeight: '600' }}>{firstName ? `Tell ${firstName}` : 'Tell your customer'}</Text>
        <Text selectable style={{ color: palette.textSoft, fontSize: 14, lineHeight: 21 }}>{message}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => { void handleSend(); }}
          style={(state) => ({ height: 52, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: isHovered(state) ? FYLL_LIME_HOVER : FYLL_LIME, opacity: state.pressed ? 0.85 : 1 })}
        >
          <MessageCircle size={17} color={FYLL_LIME_INK} strokeWidth={2.2} />
          <Text style={[{ color: FYLL_LIME_INK, fontSize: 16 }, buttonLabel]}>Send on WhatsApp</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => { void handleCopy(); }}
          style={(state) => ({ height: 46, borderRadius: 999, borderWidth: 1, borderColor: palette.outline, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: isHovered(state) || state.pressed ? palette.softFill : 'transparent' })}
        >
          {copied ? <Check size={15} color={palette.text} strokeWidth={2.6} /> : <Copy size={15} color={palette.text} strokeWidth={2.2} />}
          <Text style={[{ color: palette.text, fontSize: 14 }, buttonLabel]}>{copied ? 'Copied' : 'Copy message'}</Text>
        </Pressable>
      </View>
    </View>
  );
}
