import React, { useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, Text, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { APP_MODE_NAME, ASK_ABOUT_OPS_URL, saveAppMode, type AppMode } from '@/lib/app-mode';
import useAuthStore from '@/lib/state/auth-store';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';

const COPY: Record<AppMode, { title: string; body: string; button: string; confirm: string }> = {
  // Shown while on Lite, offering Ops; and the other way round.
  lite: {
    title: 'Need more than bills?',
    body: 'Turn on Fyll Ops for stock, profit, labels, your team and an online store. Your bills, orders and customers come with you.',
    button: 'Turn on Fyll Ops',
    confirm: 'Everyone in your business will see the full app. You can go back to Fyll Lite at any time.',
  },
  full: {
    title: 'Want it simpler?',
    body: 'Fyll Lite shows only bills, orders and customers. Nothing is deleted, and you can come back to Fyll Ops at any time.',
    button: 'Use Fyll Lite',
    confirm: 'Everyone in your business will see bills, orders and customers only. Stock, finance and the rest are hidden, not deleted.',
  },
};

// The switch between Fyll Lite and Fyll Ops. Admins only, because it changes the app for the whole team.
export function AppModeCard() {
  const palette = usePaymentsPalette();
  const buttonLabel = useBricolageButtonLabel();
  const router = useRouter();
  const queryClient = useQueryClient();
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const isAdmin = useAuthStore((s) => s.currentUser?.role === 'admin');
  const { appMode, platformFeatureAccess } = useBusinessSettings();
  const opsLocked = !platformFeatureAccess.fyllOps;
  const [confirming, setConfirming] = useState<boolean>(false);
  const nextMode: AppMode = appMode === 'lite' ? 'full' : 'lite';
  const copy = COPY[appMode];

  const switchMode = useMutation({
    mutationFn: async (mode: AppMode) => {
      if (!businessId) throw new Error('No business selected.');
      await saveAppMode(businessId, mode);
      await queryClient.invalidateQueries({ queryKey: ['businessSettings'] });
    },
    onSuccess: () => {
      setConfirming(false);
      router.navigate('/(tabs)' as never);
    },
  });

  if (!isAdmin) return null;

  return (
    <View style={{ borderRadius: 26, borderWidth: 1, borderColor: palette.nudgeBorder, backgroundColor: palette.nudgeBg, padding: 20, gap: 14 }}>
      <View style={{ gap: 4 }}>
        <Text style={{ color: palette.text, fontSize: 18, fontWeight: '700' }}>{copy.title}</Text>
        <Text style={{ color: palette.nudgeSub, fontSize: 14, lineHeight: 20 }}>{opsLocked ? 'Fyll Ops adds stock, profit, labels, your team and an online store. Your bills, orders and customers come with you.' : copy.body}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          if (opsLocked) { void Linking.openURL(ASK_ABOUT_OPS_URL); return; }
          switchMode.reset();
          setConfirming(true);
        }}
        style={(state) => ({ alignSelf: 'flex-start', height: 46, paddingHorizontal: 20, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: isHovered(state) ? FYLL_LIME_HOVER : FYLL_LIME, opacity: state.pressed ? 0.85 : 1 })}
      >
        <Text style={[{ color: FYLL_LIME_INK, fontSize: 15 }, buttonLabel]}>{opsLocked ? 'Ask about Fyll Ops' : copy.button}</Text>
      </Pressable>

      <Modal transparent visible={confirming} animationType="fade" onRequestClose={() => setConfirming(false)}>
        <Pressable onPress={() => setConfirming(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <Pressable onPress={(event) => event.stopPropagation?.()} style={{ width: '100%', maxWidth: 400, borderRadius: 24, padding: 22, backgroundColor: palette.card, borderWidth: 1, borderColor: palette.border }}>
            <Text style={{ color: palette.text, fontSize: 20, fontWeight: '700' }}>Switch to {APP_MODE_NAME[nextMode]}?</Text>
            <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20, marginTop: 8 }}>{copy.confirm}</Text>
            {switchMode.isError ? <Text style={{ color: palette.danger, fontSize: 14, lineHeight: 20, marginTop: 10 }}>Could not switch. Check your connection and try again.</Text> : null}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
              <Pressable accessibilityRole="button" disabled={switchMode.isPending} onPress={() => setConfirming(false)} style={{ flex: 1, height: 48, borderRadius: 999, borderWidth: 1, borderColor: palette.outline, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={[{ color: palette.text, fontSize: 15 }, buttonLabel]}>Not now</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={switchMode.isPending} onPress={() => switchMode.mutate(nextMode)} style={{ flex: 1, height: 48, borderRadius: 999, backgroundColor: FYLL_LIME, alignItems: 'center', justifyContent: 'center' }}>
                {switchMode.isPending ? <ActivityIndicator size="small" color={FYLL_LIME_INK} /> : <Text style={[{ color: FYLL_LIME_INK, fontSize: 15 }, buttonLabel]}>Switch</Text>}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
