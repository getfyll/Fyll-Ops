import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react-native';
import { BackButton, usePaymentsPalette } from '@/components/payments/payments-ui';
import { SwitcherActionRow, SwitcherBusinessRow, SwitcherButton, SwitcherCard, SwitcherDivider, SwitcherField, SwitcherNote } from '@/components/switcher-ui';
import useAuthStore from '@/lib/state/auth-store';
import { useBusinessSwitcherStore, type SavedBusiness, type SavedBusinessSession } from '@/lib/state/business-switcher-store';
import { supabase } from '@/lib/supabase';
import { switchBusiness, switchToSavedBusiness, validateSavedBusinessSession } from '@/lib/switch-business';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { PrimaryBusinessSwitcher } from '@/components/PrimaryBusinessSwitcher';
import { fetchIsPrimaryAccount } from '@/lib/primary-account';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';

export default function SwitchBusinessScreen() {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string | string[] }>();
  const palette = usePaymentsPalette();
  const { isMobile } = useBreakpoint();
  const queryClient = useQueryClient();
  const businessId = useAuthStore((s) => s.businessId);
  const userId = useAuthStore((s) => s.currentUser?.id);
  const currentEmail = useAuthStore((s) => s.currentUser?.email ?? '');
  const businesses = useBusinessSwitcherStore((s) => s.businesses);
  const remember = useBusinessSwitcherStore((s) => s.remember);
  const forget = useBusinessSwitcherStore((s) => s.forget);
  const [adding, setAdding] = useState<boolean>(false);
  const [selected, setSelected] = useState<SavedBusiness | null>(null);
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [formMessage, setFormMessage] = useState<string>('');
  const [removing, setRemoving] = useState<SavedBusiness | null>(null);
  const [checkingKeys, setCheckingKeys] = useState<Set<string>>(new Set());
  const validatedKeysRef = useRef<Set<string>>(new Set());
  const returnSource = Array.isArray(from) ? from[0] : from;
  const returnRoute = returnSource === 'settings' ? '/(tabs)/settings' : '/(tabs)';

  // A primary Fyll account is one sign-in for several businesses: it gets its own switcher
  // and must never be saved as a per-business session below.
  const isPrimaryQuery = useQuery({ queryKey: ['is-primary-account'], queryFn: fetchIsPrimaryAccount, staleTime: 60_000 });
  const isPrimary = isPrimaryQuery.data === true;

  // Free Fyll Lite is one business: no adding or claiming another. Someone who already has other businesses saved
  // on this device can still move between them; everyone else goes back.
  const { isLite, isLiteLocked: liteLocked } = useBusinessSettings();
  const isLiteLocked = isLite || liteLocked;
  const hasOtherSaved = businesses.some((b) => !(b.businessId === businessId && b.userId === userId));
  useEffect(() => {
    if (isLiteLocked && isPrimaryQuery.isSuccess && !isPrimary && !hasOtherSaved) router.replace(returnRoute as never);
  }, [isLiteLocked, isPrimaryQuery.isSuccess, isPrimary, hasOtherSaved, router, returnRoute]);

  const currentBusiness = useQuery({
    queryKey: ['switcher-current-business', businessId, userId],
    enabled: Boolean(businessId && userId),
    queryFn: async () => {
      const { data, error } = await supabase.from('businesses').select('id, name').eq('id', businessId!).single();
      if (error) throw error;
      return data as { id: string; name: string };
    },
  });
  useEffect(() => {
    let mounted = true;
    const saveCurrentBusiness = async () => {
      if (!isPrimaryQuery.isSuccess || isPrimary) return;
      if (!currentBusiness.data?.name || !businessId || !userId || !currentEmail || currentBusiness.data.id !== businessId) return;
      const { data } = await supabase.auth.getSession();
      if (!mounted) return;
      const session = data.session ? ({
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
        expires_at: data.session.expires_at,
        expires_in: data.session.expires_in,
        token_type: data.session.token_type,
        user: data.session.user,
      } satisfies SavedBusinessSession) : undefined;
      remember({ businessId, userId, email: currentEmail, name: currentBusiness.data.name, session });
    };
    saveCurrentBusiness().catch(() => undefined);
    return () => { mounted = false; };
  }, [businessId, currentBusiness.data, currentEmail, isPrimary, isPrimaryQuery.isSuccess, remember, userId]);

  // Proactively check every OTHER saved business's session in the background so staleness
  // shows up as a badge here instead of surprising the user mid-switch.
  useEffect(() => {
    businesses.forEach((business) => {
      if (!business.session) return;
      const isActive = business.businessId === businessId && business.userId === userId;
      if (isActive) return;
      const key = `${business.businessId}:${business.userId}`;
      if (validatedKeysRef.current.has(key)) return;
      validatedKeysRef.current.add(key);
      setCheckingKeys((prev) => new Set(prev).add(key));
      validateSavedBusinessSession(business)
        .catch(() => undefined)
        .finally(() => {
          setCheckingKeys((prev) => {
            const next = new Set(prev);
            next.delete(key);
            return next;
          });
        });
    });
  }, [businesses, businessId, userId]);

  const login = useMutation({
    mutationFn: async () => {
      Keyboard.dismiss();
      setFormMessage('');
      const enteredPassword = password;
      setPassword('');
      await switchBusiness({ email, password: enteredPassword, expectedBusinessId: selected?.businessId }, queryClient,
        () => router.replace('/(tabs)'));
    },
  });
  const quickSwitch = useMutation({
    mutationFn: async (business: SavedBusiness) => {
      await switchToSavedBusiness(business, queryClient, () => router.replace('/(tabs)'));
    },
    onError: (error, business) => {
      login.reset();
      setSelected(business);
      setAdding(true);
      setEmail(business.email);
      setPassword('');
      const message = error instanceof Error ? error.message : 'Please sign in once to refresh this saved business.';
      setFormMessage(message.includes('saved sign-in') || message.includes('save this business')
        ? 'Your saved sign-in needs refreshing. Enter the password once and future switches will be instant again.'
        : message);
    },
  });
  const openLogin = (business: SavedBusiness | null) => {
    login.reset();
    quickSwitch.reset();
    setFormMessage('');
    setSelected(business);
    setAdding(true);
    setEmail(business?.email ?? '');
    setPassword('');
  };
  const closeLogin = () => {
    if (login.isPending || quickSwitch.isPending) return;
    setAdding(false);
    setSelected(null);
    setPassword('');
    login.reset();
    quickSwitch.reset();
    setFormMessage('');
  };
  const goBack = () => router.replace(returnRoute as never);
  const visibleBusinesses = [...businesses].sort((a, b) => {
    const aActive = a.businessId === businessId && a.userId === userId;
    const bActive = b.businessId === businessId && b.userId === userId;
    return Number(bActive) - Number(aActive);
  });

  const busy = login.isPending || quickSwitch.isPending;
  const canSignIn = Boolean(email.trim() && password) && !login.isPending;
  const title = !adding || isPrimary ? 'Switch business' : selected ? 'Sign in' : 'Add a business';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: palette.page }} edges={['top']}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: isMobile ? 16 : 24, paddingTop: isMobile ? 14 : 36, paddingBottom: 48 }}
      >
        <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', gap: 20 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <BackButton palette={palette} onPress={() => { if (busy) return; if (adding) closeLogin(); else goBack(); }} />
            <Text accessibilityRole="header" style={{ flex: 1, color: palette.text, fontSize: 20, lineHeight: 26, fontWeight: '600', letterSpacing: -0.3 }} numberOfLines={1}>{title}</Text>
          </View>

          {isPrimary ? (
            <PrimaryBusinessSwitcher navigateHome={() => router.replace('/(tabs)')} />
          ) : adding ? (
            <>
              <SwitcherNote>
                {selected
                  ? `Sign in to ${selected.name} once. After that, switching won't ask for the password.`
                  : "Sign in to the other business once. After that, switching won't ask for the password."}
              </SwitcherNote>
              <View style={{ gap: 16 }}>
                <SwitcherField label="Login email" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" editable={!login.isPending} placeholder="you@business.com" />
                <SwitcherField label="Password" password value={password} onChangeText={setPassword} autoComplete="current-password" editable={!login.isPending} returnKeyType="go" onSubmitEditing={() => { if (canSignIn) login.mutate(); }} />
              </View>
              {login.error || formMessage ? <SwitcherNote tone="danger">{login.error?.message ?? formMessage}</SwitcherNote> : null}
              <View style={{ gap: 10 }}>
                <SwitcherButton label={selected ? 'Sign in and switch' : 'Add and open'} onPress={() => login.mutate()} disabled={!canSignIn} pending={login.isPending} />
                <SwitcherButton kind="outline" label="Cancel" onPress={closeLogin} disabled={login.isPending} />
              </View>
              <SwitcherNote>The business must already be on Fyll. Your password is never saved, only the sign-in on this device.</SwitcherNote>
            </>
          ) : (
            <>
              {currentBusiness.isError ? <SwitcherNote tone="danger">Could not load your current business name.</SwitcherNote> : null}
              <SwitcherCard>
                {currentBusiness.isLoading && visibleBusinesses.length === 0 ? <ActivityIndicator style={{ marginVertical: 20 }} color={palette.muted} /> : null}
                {visibleBusinesses.map((business) => {
                  const key = `${business.businessId}:${business.userId}`;
                  const active = business.businessId === businessId && business.userId === userId;
                  const pending = quickSwitch.isPending && quickSwitch.variables?.businessId === business.businessId && quickSwitch.variables?.userId === business.userId;
                  const status = active ? 'Open now' : checkingKeys.has(key) ? 'Checking sign-in' : business.session ? 'Switch and open' : 'Sign in to switch';
                  const isRemoving = removing?.businessId === business.businessId && removing?.userId === business.userId;
                  return (
                    <View key={key}>
                      <SwitcherBusinessRow
                        name={business.name}
                        detail={business.email ? `${status} · ${business.email}` : status}
                        active={active}
                        pending={pending}
                        disabled={quickSwitch.isPending}
                        onPress={() => { if (business.session) quickSwitch.mutate(business); else openLogin(business); }}
                        onRemove={active ? undefined : () => setRemoving(isRemoving ? null : business)}
                      />
                      {isRemoving ? (
                        <View style={{ margin: 6, padding: 14, borderRadius: 14, backgroundColor: palette.inset, gap: 12 }}>
                          <View style={{ gap: 4 }}>
                            <Text style={{ color: palette.text, fontSize: 14.5, fontWeight: '600' }}>Remove {business.name} from this device?</Text>
                            <Text style={{ color: palette.muted, fontSize: 13, lineHeight: 19 }}>Nothing in the business is deleted. You can add it again with its login.</Text>
                          </View>
                          <View style={{ flexDirection: 'row', gap: 10 }}>
                            <View style={{ flex: 1 }}><SwitcherButton kind="outline" label="Keep" onPress={() => setRemoving(null)} /></View>
                            <View style={{ flex: 1 }}><SwitcherButton kind="danger" label="Remove" onPress={() => { forget(business.businessId, business.userId); setRemoving(null); }} /></View>
                          </View>
                        </View>
                      ) : null}
                    </View>
                  );
                })}
                {isLiteLocked ? null : <SwitcherDivider />}
                {isLiteLocked ? null : <SwitcherActionRow label="Add a business" Icon={Plus} onPress={() => openLogin(null)} />}
              </SwitcherCard>
              <SwitcherNote>These businesses are saved on this device. Each keeps its own orders, team and settings.</SwitcherNote>
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
