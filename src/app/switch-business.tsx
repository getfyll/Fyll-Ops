import React, { useCallback } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { usePaymentsPalette } from '@/components/payments/payments-ui';
import { SwitchBusinessPanel } from '@/components/SwitchBusinessPanel';
import { useBreakpoint } from '@/lib/useBreakpoint';

// The app opens Switch business as a modal (SwitchBusinessModal). This page stays for old links and bookmarks.
export default function SwitchBusinessScreen() {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string | string[] }>();
  const palette = usePaymentsPalette();
  const { isMobile } = useBreakpoint();
  const returnSource = Array.isArray(from) ? from[0] : from;
  const returnRoute = returnSource === 'settings' ? '/(tabs)/settings' : '/(tabs)';
  const goBack = useCallback(() => router.replace(returnRoute as never), [router, returnRoute]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: palette.page }} edges={['top']}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: isMobile ? 16 : 24, paddingTop: isMobile ? 14 : 36, paddingBottom: 48 }}
      >
        <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center' }}>
          <SwitchBusinessPanel variant="page" onClose={goBack} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
