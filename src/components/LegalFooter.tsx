import React from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';
import { FyllProductLockup } from '@/components/FyllLogo';
import { isHovered } from '@/components/payments/payments-ui';

// The small sign-off every Fyll product ends with (FYLL_FOOTER_GUIDE.md).
// Support uses getfyll@gmail.com until the fyll.app mailbox (Zoho) is ready.
// a tiny product logo, Privacy · Terms · Support, and the copyright.
const LINKS = [
  { label: 'Privacy', url: 'https://fyll.app/privacy', newTab: true },
  { label: 'Terms', url: 'https://fyll.app/terms', newTab: true },
  { label: 'Support', url: 'mailto:getfyll@gmail.com', newTab: false },
];

const open = (url: string, newTab: boolean) => {
  if (Platform.OS === 'web' && newTab && typeof window !== 'undefined') { window.open(url, '_blank', 'noopener'); return; }
  void Linking.openURL(url);
};

export function LegalFooter({ product, dark, color, hoverColor, align = 'left' }: {
  product: string;
  dark: boolean;
  /** The product's muted hint colour. */
  color: string;
  hoverColor: string;
  align?: 'center' | 'left';
}) {
  const alignItems = align === 'center' ? 'center' : 'flex-start';
  const text = { fontFamily: 'PublicSans_400Regular', fontSize: 10, lineHeight: 14 } as const;
  return (
    <View style={{ gap: 8, alignItems }}>
      <FyllProductLockup label={product} dark={dark} size={11} />
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {LINKS.map((link) => (
          <Pressable key={link.label} accessibilityRole="link" onPress={() => open(link.url, link.newTab)}>
            {(state) => <Text style={[text, { color: isHovered(state) || state.pressed ? hoverColor : color }]}>{link.label}</Text>}
          </Pressable>
        ))}
      </View>
      <Text style={[text, { color }]}>© {new Date().getFullYear()} Fyll. All rights reserved.</Text>
    </View>
  );
}
