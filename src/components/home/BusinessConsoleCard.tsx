import React from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { useDismissedNotice } from '@/lib/dismissed-notices';
import { Building2, X } from 'lucide-react-native';
import { FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { HOME_BODY_SIZE, HOME_BUTTON_TEXT_STYLE, HOME_TITLE_SIZE, HomeCard } from '@/components/home/home-ui';
import useAuthStore from '@/lib/state/auth-store';
import { fetchIsPrimaryAccount } from '@/lib/primary-account';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';

export const BUSINESS_CONSOLE_URL = 'https://business.fyll.app';
const DISMISS_KEY = 'fyll.consoleCard.dismissed';

export const openBusinessConsole = () => {
  if (Platform.OS === 'web' && typeof window !== 'undefined') { window.open(BUSINESS_CONSOLE_URL, '_blank', 'noopener,noreferrer'); return; }
  void Linking.openURL(BUSINESS_CONSOLE_URL);
};

// Points owners and admins to business.fyll.app, where they manage all their businesses.
// Hidden for managers and staff, for someone already signed in with an owner account,
// and for good once closed (saved in their account, so it stays closed on every device and log in).
// Never shown on free Fyll Lite: one business, no business console, until Fyll switches Fyll Ops on.
export function BusinessConsoleCard() {
  const palette = usePaymentsPalette();
  const { isLite, isLiteLocked } = useBusinessSettings();
  const userId = useAuthStore((s) => s.currentUser?.id ?? '');
  const role = useAuthStore((s) => s.currentUser?.role ?? null);
  const isAdmin = role === 'admin' && !isLite && !isLiteLocked; // Fyll Lite is one business: no console
  const legacyKey = `${DISMISS_KEY}:${userId}`;
  const notice = useDismissedNotice(isAdmin && userId ? 'console' : null, async () => (await AsyncStorage.getItem(legacyKey)) === '1');

  const state = useQuery({
    queryKey: ['business-console-primary', userId],
    enabled: isAdmin && !!userId,
    queryFn: async () => ({ isPrimary: await fetchIsPrimaryAccount() }),
  });

  if (!isAdmin || !notice.ready || notice.dismissed || !state.data || state.data.isPrimary) return null;

  return (
    <HomeCard style={{ flexGrow: 0 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.softFill }}>
          <Building2 size={18} color={palette.text} strokeWidth={2} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={{ color: palette.text, fontSize: HOME_TITLE_SIZE, fontWeight: '600' }}>All your businesses in one place</Text>
          <Text style={{ color: palette.faint, fontSize: HOME_BODY_SIZE, lineHeight: 17 }}>Manage your businesses, team and billing at business.fyll.app.</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
          hitSlop={8}
          onPress={notice.dismiss}
          style={(s) => ({ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: isHovered(s) || s.pressed ? palette.softFill : 'transparent' })}
        >
          <X size={16} color={palette.faint} strokeWidth={2.2} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', marginTop: 14 }}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Open the Fyll Business console"
          onPress={openBusinessConsole}
          style={(s) => ({ height: 38, paddingHorizontal: 18, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: isHovered(s) ? FYLL_LIME_HOVER : FYLL_LIME })}
        >
          <Text style={[HOME_BUTTON_TEXT_STYLE, { color: FYLL_LIME_INK }]}>Open</Text>
        </Pressable>
      </View>
    </HomeCard>
  );
}
