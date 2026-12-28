import React from 'react';
import { openSwitchBusiness } from '@/lib/state/switch-business-modal';
import { Linking, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { usePaymentsPalette } from '@/components/payments/payments-ui';
import { ServicesButton, TextButton } from '@/components/services/services-ui';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { FYLL_DASHBOARD_APP_ORIGIN } from '@/lib/fyll-app-url';
import useAuthStore from '@/lib/state/auth-store';

// Shown on services.fyll.app when the open business uses Fyll Ops. Nobody is moved or signed out without choosing it.
export function ServicesHostNotice() {
  const palette = usePaymentsPalette();
  const router = useRouter();
  const { businessName } = useBusinessSettings();
  const logout = useAuthStore((s) => s.logout);
  return (
    <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 400, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: palette.page }}>
      <View style={{ width: '100%', maxWidth: 400, gap: 12 }}>
        <Text style={{ color: palette.text, fontSize: 22, fontWeight: '600' }}>{businessName || 'This business'} uses Fyll Ops</Text>
        <Text style={{ color: palette.muted, fontSize: 15, lineHeight: 22, marginBottom: 10 }}>This address is for Fyll Services. Open Fyll Ops to carry on, or switch to a business that takes bookings.</Text>
        <ServicesButton label="Open Fyll Ops" onPress={() => { void Linking.openURL(FYLL_DASHBOARD_APP_ORIGIN); }} />
        <ServicesButton kind="plain" label="Switch business" onPress={() => openSwitchBusiness()} />
        <View style={{ alignItems: 'center' }}><TextButton label="Log out" onPress={() => { void logout().then(() => router.replace('/login')); }} /></View>
      </View>
    </View>
  );
}
