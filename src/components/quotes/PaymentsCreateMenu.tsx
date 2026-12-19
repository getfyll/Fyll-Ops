import React from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { FileText, Link2, QrCode } from 'lucide-react-native';
import { FYLL_LIME, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';

// The "create" menu on Payments: a quote (price it first, get approval) or a bill (ask for payment
// now). It floats above the + button on phones (over a dimmed page) and drops down under the New
// button on desktop.
export function PaymentsCreateMenu({
  open,
  onClose,
  onNewQuote,
  onNewBill,
  onPaymentQr,
  placement,
}: {
  open: boolean;
  onClose: () => void;
  onNewQuote: () => void;
  onNewBill: () => void;
  onPaymentQr?: () => void;
  placement: { top?: number; bottom?: number; right: number };
}) {
  const buttonLabelStyle = useBricolageButtonLabel();
  const palette = usePaymentsPalette();
  if (!open) return null;

  const choose = (action: () => void) => () => {
    onClose();
    action();
  };
  const rows = [
    { key: 'bill', title: 'New bill', caption: 'Ask for payment now', icon: Link2, lime: true, onPress: choose(onNewBill) },
    { key: 'quote', title: 'New quote', caption: 'Price it first, get approval', icon: FileText, lime: false, onPress: choose(onNewQuote) },
    ...(onPaymentQr ? [{ key: 'qr', title: 'Payment QR', caption: 'Let customers scan to pay you', icon: QrCode, lime: false, onPress: choose(onPaymentQr) }] : []),
  ];

  return (
    <>
      <Pressable
        accessibilityLabel="Close menu"
        onPress={onClose}
        // On the web it covers the whole window (sidebar included). Under the desktop New button it is a
        // clear layer that only closes the menu; above the phone + button it dims the page.
        style={{ position: (Platform.OS === 'web' ? 'fixed' : 'absolute') as 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: placement.top !== undefined ? 'transparent' : 'rgba(0,0,0,0.55)', zIndex: 50, cursor: 'default' } as object}
      />
      <View
        accessibilityRole="menu"
        style={[
          {
            position: 'absolute',
            right: placement.right,
            top: placement.top,
            bottom: placement.bottom,
            width: 270,
            padding: 6,
            borderRadius: 20,
            zIndex: 60,
            backgroundColor: palette.isDark ? '#232323' : '#FFFFFF',
            borderWidth: 1,
            borderColor: palette.isDark ? 'rgba(255,255,255,0.1)' : palette.border,
          },
          // Same as the order page's menu: a light border and only a faint shadow.
          Platform.OS === 'web'
            ? ({ boxShadow: '0 8px 16px rgba(0,0,0,0.08)' } as object)
            : { shadowColor: '#000000', shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
        ]}
      >
        {rows.map((row) => {
          const Icon = row.icon;
          return (
            <Pressable
              key={row.key}
              accessibilityRole="menuitem"
              onPress={row.onPress}
              style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, backgroundColor: isHovered(state) || state.pressed ? palette.softFill : 'transparent' })}
            >
              <View style={{ width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: row.lime ? 'rgba(213,224,87,0.14)' : palette.softFill }}>
                <Icon size={19} color={row.lime ? (palette.isDark ? FYLL_LIME : palette.limeOnSurface) : palette.textSoft} strokeWidth={2} />
              </View>
              <View style={{ gap: 2, flex: 1 }}>
                <Text style={{ color: palette.text, fontSize: 15, ...buttonLabelStyle }}>{row.title}</Text>
                <Text style={{ color: palette.faint, fontSize: 12.5 }}>{row.caption}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}
