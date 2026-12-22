import React, { useEffect } from 'react';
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
import { useDismissedNotices } from '@/lib/dismissed-notices';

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
  const prefix = `turnOn:${businessId ?? ''}:`;
  // "Not now" is saved in the account, so a tool waved off stays hidden on every device and log in.
  const notices = useDismissedNotices();
  const legacy = useQuery({
    queryKey: ['turn-on-dismissed', businessId ?? ''],
    enabled: isAdmin && !!businessId,
    queryFn: async () => {
      const raw = await AsyncStorage.getItem(`${DISMISS_KEY}:${businessId ?? ''}`);
      return (raw ? JSON.parse(raw) : []) as string[];
    },
  });
  const dismissedKeys = new Set([
    ...(legacy.data ?? []),
    ...Object.keys(notices.account).filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length)),
  ]);

  // Tools waved off before this was saved in the account: copy them there once.
  const legacyOnly = (legacy.data ?? []).filter((key) => !notices.account[`${prefix}${key}`]).join(',');
  useEffect(() => {
    if (!notices.ready || !legacyOnly) return;
    legacyOnly.split(',').forEach((key) => { void notices.dismiss(`${prefix}${key}`); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notices.ready, legacyOnly, prefix]);

  const notNow = (key: string) => {
    void notices.dismiss(`${prefix}${key}`);
    const next = Array.from(new Set([...(legacy.data ?? []), key]));
    queryClient.setQueryData(['turn-on-dismissed', businessId ?? ''], next);
    void AsyncStorage.setItem(`${DISMISS_KEY}:${businessId ?? ''}`, JSON.stringify(next)).catch(() => undefined);
  };

  const turnOn = useMutation({
    mutationFn: async (key: string) => { if (businessId) await setMerchantFeature(businessId, key, true); },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['businessSettings'] }),
  });

  if (!isAdmin || isLoading || !legacy.data || !notices.ready) return null;
  const suggestion = pickToolSuggestion({ orders, products, customers, team }, featureAccess, platformFeatureAccess, dismissedKeys);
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
          onPress={() => notNow(suggestion.key)}
          style={(s) => ({ height: 38, paddingHorizontal: 18, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: isHovered(s) || s.pressed ? palette.softFill : 'transparent' })}
        >
          <Text style={[HOME_BUTTON_TEXT_STYLE, { color: palette.text }]}>Not now</Text>
        </Pressable>
      </View>
    </HomeCard>
  );
}
