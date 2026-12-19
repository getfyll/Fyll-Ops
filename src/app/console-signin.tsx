import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import useAuthStore from '@/lib/state/auth-store';
import { FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { HOME_BUTTON_TEXT_STYLE } from '@/components/home/home-ui';

// Signs an owner in from the Fyll Business console (business.fyll.app) without a second login.
// The console opens /console-signin#token_hash=…&business=… with a one-time magic-link code.
// Never log the token or the full address.
type Stage = 'working' | 'failed';

const readFragment = () => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return { tokenHash: '', businessId: '' };
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const tokenHash = params.get('token_hash') ?? '';
  const businessId = params.get('business') ?? '';
  // Take the code out of the address straight away, so it isn't left in history.
  if (window.location.hash) window.history.replaceState(null, '', '/console-signin');
  return { tokenHash, businessId };
};

export default function ConsoleSignInScreen() {
  const router = useRouter();
  const palette = usePaymentsPalette();
  const [stage, setStage] = useState<Stage>('working');
  const [businessName, setBusinessName] = useState<string>('');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const { tokenHash, businessId } = readFragment();
    if (!tokenHash) { router.replace('/login'); return; }

    void (async () => {
      try {
        // Someone else signed in on this browser? Sign them out first.
        const { data: current } = await supabase.auth.getSession();
        if (current.session) {
          await supabase.auth.signOut();
          await useAuthStore.getState().logout();
        }

        const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' });
        if (error || !data.session) throw new Error('verify failed');

        if (businessId) {
          const { data: biz } = await supabase.from('businesses').select('name').eq('id', businessId).maybeSingle();
          const name = (biz as { name?: string } | null)?.name;
          if (name) setBusinessName(name);
        }

        const result = await useAuthStore.getState().syncWithSupabaseSession();
        if (!result.success) throw new Error('sync failed');
        router.replace('/');
      } catch {
        setStage('failed');
      }
    })();
  }, [router]);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: palette.page }}>
      {stage === 'working' ? (
        <View style={{ alignItems: 'center', gap: 14 }}>
          <ActivityIndicator color={palette.text} />
          <Text style={{ color: palette.faint, fontSize: 14, fontFamily: 'PublicSans_500Medium' }}>
            {businessName ? `Opening ${businessName}…` : 'Opening Fyll Ops…'}
          </Text>
        </View>
      ) : (
        <View style={{ width: '100%', maxWidth: 380, borderRadius: 20, padding: 24, gap: 16, backgroundColor: palette.card, borderWidth: 1, borderColor: palette.border }}>
          <Text style={{ color: palette.text, fontSize: 16, fontFamily: 'PublicSans_600SemiBold' }}>That link has expired. Sign in to continue.</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace('/login')}
            style={(s) => ({ height: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: isHovered(s) ? FYLL_LIME_HOVER : FYLL_LIME })}
          >
            <Text style={[HOME_BUTTON_TEXT_STYLE, { color: FYLL_LIME_INK }]}>Sign in</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
