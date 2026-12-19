import React from 'react';
import { Pressable, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react-native';
import { FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { HOME_BODY_SIZE, HOME_BUTTON_TEXT_STYLE, HOME_TITLE_SIZE, HomeCard } from '@/components/home/home-ui';
import useAuthStore from '@/lib/state/auth-store';
import useFyllStore from '@/lib/state/fyll-store';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { pickToolSuggestion } from '@/lib/tool-suggestions';
import { setMerchantFeature } from '@/lib/business-features';

const DISMISS_KEY = 'fyll.turnOn.dismissed';

// "Turn this on?": one helpful tool at a time, for admins, once the business is ready for it.
export function TurnOnSuggestionCard() {
  const palette = usePaymentsPalette();
  const queryClient = useQueryClient();
  const role = useAuthStore((s) => s.currentUser?.role ?? null);
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const team = useAuthStore((s) => s.teamMembers.length);
  const orders = useFyllStore((s) => s.orders.length);
  const products = useFyllStore((s) => s.products.length);
  const customers = useFyllStore((s) => s.customers.length);
  const { featureAccess, platformFeatureAccess, isLoading } = useBusinessSettings();
  const isAdmin = role === 'admin';
  const queryKey = ['turn-on-dismissed', businessId ?? ''];

  const dismissed = useQuery({
    queryKey,
    enabled: isAdmin && !!businessId,
    queryFn: async () => {
      const raw = await AsyncStorage.getItem(`${DISMISS_KEY}:${businessId ?? ''}`);
      return (raw ? JSON.parse(raw) : []) as string[];
    },
  });

  const notNow = useMutation({
    mutationFn: async (key: string) => {
      const next = Array.from(new Set([...(dismissed.data ?? []), key]));
      queryClient.setQueryData(queryKey, next);
      await AsyncStorage.setItem(`${DISMISS_KEY}:${businessId ?? ''}`, JSON.stringify(next));
    },
  });

  const turnOn = useMutation({
    mutationFn: async (key: string) => { if (businessId) await setMerchantFeature(businessId, key, true); },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['businessSettings'] }),
  });

  if (!isAdmin || isLoading || !dismissed.data) return null;
  const suggestion = pickToolSuggestion({ orders, products, customers, team }, featureAccess, platformFeatureAccess, new Set(dismissed.data));
  if (!suggestion) return null;

  return (
    <HomeCard style={{ flexGrow: 0 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.softFill }}>
          <Sparkles size={18} color={palette.text} strokeWidth={2} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={{ color: palette.text, fontSize: HOME_TITLE_SIZE, fontWeight: '600' }}>{suggestion.title}</Text>
          <Text style={{ color: palette.faint, fontSize: HOME_BODY_SIZE, lineHeight: 17 }}>{suggestion.body}</Text>
          {turnOn.isError ? <Text style={{ color: '#DC2626', fontSize: HOME_BODY_SIZE, marginTop: 4 }}>Could not turn it on. Please try again.</Text> : null}
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
        <Pressable
          accessibilityRole="button"
          disabled={turnOn.isPending}
          onPress={() => turnOn.mutate(suggestion.key)}
          style={(s) => ({ height: 38, paddingHorizontal: 18, borderRadius: 999, alignItems: 'center', justifyContent: 'center', opacity: turnOn.isPending ? 0.6 : 1, backgroundColor: isHovered(s) ? FYLL_LIME_HOVER : FYLL_LIME })}
        >
          <Text style={[HOME_BUTTON_TEXT_STYLE, { color: FYLL_LIME_INK }]}>{turnOn.isPending ? 'Turning on…' : 'Turn on'}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => notNow.mutate(suggestion.key)}
          style={(s) => ({ height: 38, paddingHorizontal: 18, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: isHovered(s) || s.pressed ? palette.softFill : 'transparent' })}
        >
          <Text style={[HOME_BUTTON_TEXT_STYLE, { color: palette.text }]}>Not now</Text>
        </Pressable>
      </View>
    </HomeCard>
  );
}
