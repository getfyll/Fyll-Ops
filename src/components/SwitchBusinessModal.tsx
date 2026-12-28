import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePaymentsPalette } from '@/components/payments/payments-ui';
import { SwitchBusinessPanel } from '@/components/SwitchBusinessPanel';
import { useSwitchBusinessModal } from '@/lib/state/switch-business-modal';
import { useBreakpoint } from '@/lib/useBreakpoint';

// Switch business over the current screen: a sheet from the bottom on phones, a centred card on bigger screens.
// Mounted once in the root layout; open it with openSwitchBusiness() from lib/state/switch-business-modal.
export function SwitchBusinessModal() {
  const isOpen = useSwitchBusinessModal((s) => s.isOpen);
  const startAdding = useSwitchBusinessModal((s) => s.startAdding);
  const close = useSwitchBusinessModal((s) => s.close);
  const palette = usePaymentsPalette();
  const { isMobile } = useBreakpoint();
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={isOpen} transparent animationType={isMobile ? 'slide' : 'fade'} onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <View style={{ flex: 1, justifyContent: isMobile ? 'flex-end' : 'center', alignItems: 'center', padding: isMobile ? 0 : 24 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close switch business" onPress={close} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(10,10,8,0.5)' }} />
          <View
            accessibilityViewIsModal
            style={{
              width: '100%', maxWidth: isMobile ? undefined : 460, maxHeight: isMobile ? '92%' : '88%',
              borderRadius: 24, borderBottomLeftRadius: isMobile ? 0 : 24, borderBottomRightRadius: isMobile ? 0 : 24,
              backgroundColor: palette.page, borderWidth: 1, borderColor: palette.border, overflow: 'hidden',
            }}
          >
            {isMobile ? <View style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginTop: 8, backgroundColor: palette.border }} /> : null}
            <ScrollView
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: isMobile ? 16 : 22, paddingTop: isMobile ? 12 : 20, paddingBottom: (isMobile ? insets.bottom : 0) + 22 }}
            >
              {isOpen ? <SwitchBusinessPanel key={startAdding ? 'add' : 'list'} variant="modal" onClose={close} startAdding={startAdding} /> : null}
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
