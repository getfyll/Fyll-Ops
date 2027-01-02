import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react-native';
import { BackButton, FYLL_LIME, FYLL_LIME_INK, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { SwitcherActionRow, SwitcherBusinessRow, SwitcherButton, SwitcherCard, SwitcherDivider, SwitcherField, SwitcherNote } from '@/components/switcher-ui';
import useAuthStore from '@/lib/state/auth-store';
import { useBusinessSwitcherStore, type SavedBusiness, type SavedBusinessSession } from '@/lib/state/business-switcher-store';
import { supabase } from '@/lib/supabase';
import { switchBusiness, switchToSavedBusiness, validateSavedBusinessSession } from '@/lib/switch-business';
import { PrimaryBusinessSwitcher } from '@/components/PrimaryBusinessSwitcher';
import { fetchIsPrimaryAccount } from '@/lib/primary-account';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';

// Switch business: the businesses saved on this device, and the form to add one. Shown in the Switch business modal
// (SwitchBusinessModal, opened from anywhere) and on the /switch-business page that old links still open.
// Sessions stay one per business login (lib/switch-business); a password is never saved.
export function SwitchBusinessPanel({ variant, onClose, startAdding = false }: {
  variant: 'modal' | 'page';
  onClose: () => void; // the modal closes; the page goes back
  startAdding?: boolean;
}) {
  const router = useRouter();
  const palette = usePaymentsPalette();
  const inModal = variant === 'modal';
  const queryClient = useQueryClient();
  const businessId = useAuthStore((s) => s.businessId);
  const userId = useAuthStore((s) => s.currentUser?.id);
  const currentEmail = useAuthStore((s) => s.currentUser?.email ?? '');
  const businesses = useBusinessSwitcherStore((s) => s.businesses);
  const remember = useBusinessSwitcherStore((s) => s.remember);
  const forget = useBusinessSwitcherStore((s) => s.forget);
  const [adding, setAdding] = useState<boolean>(startAdding);
  const [selected, setSelected] = useState<SavedBusiness | null>(null);
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [formMessage, setFormMessage] = useState<string>('');
  const [removing, setRemoving] = useState<SavedBusiness | null>(null);
  const [checkingKeys, setCheckingKeys] = useState<Set<string>>(new Set());
  const validatedKeysRef = useRef<Set<string>>(new Set());
  // After a switch: close the modal, then open the new business's home.
  const goHome = () => { if (inModal) onClose(); router.replace('/(tabs)'); };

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
    if (isLiteLocked && isPrimaryQuery.isSuccess && !isPrimary && !hasOtherSaved) onClose();
  }, [isLiteLocked, isPrimaryQuery.isSuccess, isPrimary, hasOtherSaved, onClose]);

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
        goHome);
    },
  });
  const quickSwitch = useMutation({
    mutationFn: async (business: SavedBusiness) => {
      await switchToSavedBusiness(business, queryClient, goHome);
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
  const visibleBusinesses = [...businesses].sort((a, b) => {
    const aActive = a.businessId === businessId && a.userId === userId;
    const bActive = b.businessId === businessId && b.userId === userId;
    return Number(bActive) - Number(aActive);
  });

  const busy = login.isPending || quickSwitch.isPending;
  const canSignIn = Boolean(email.trim() && password) && !login.isPending;
  const title = !adding || isPrimary ? 'Switch business' : selected ? 'Sign in' : 'Add a business';

  const closeAll = () => { if (busy) return; onClose(); };

  // In the modal the list has a heading with a + beside it; while the form is open the + turns into Cancel.
  const sectionLabel = isPrimary ? null : adding ? (selected ? `Sign in to ${selected.name}` : 'Add a business') : 'Businesses on this device';
  const canAdd = !isPrimary && !isLiteLocked;
  const modalHeader = (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text accessibilityRole="header" style={{ flex: 1, color: palette.text, fontSize: 18, lineHeight: 24, fontWeight: '600', letterSpacing: -0.2 }} numberOfLines={1}>Switch business</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={closeAll}
          disabled={busy}
          hitSlop={6}
          style={(state) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: isHovered(state) || state.pressed ? palette.softFill : 'transparent', opacity: busy ? 0.5 : 1 })}
        >
          <X size={18} color={palette.muted} strokeWidth={2.2} />
        </Pressable>
      </View>
      {sectionLabel ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 34 }}>
          <Text style={{ flex: 1, color: palette.muted, fontSize: 13, fontWeight: '600' }} numberOfLines={1}>{sectionLabel}</Text>
          {adding ? (
            <Pressable
              accessibilityRole="button"
              onPress={closeLogin}
              disabled={busy}
              style={(state) => ({ height: 34, paddingHorizontal: 14, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: isHovered(state) || state.pressed ? palette.softFill : 'transparent', borderWidth: 1, borderColor: (state as { focused?: boolean }).focused ? palette.limeOnSurface : palette.border, opacity: busy ? 0.5 : 1 })}
            >
              <Text style={{ color: palette.text, fontSize: 13, fontWeight: '600' }}>Cancel</Text>
            </Pressable>
          ) : canAdd ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add a business"
              onPress={() => openLogin(null)}
              disabled={busy}
              style={(state) => ({ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: isHovered(state) || state.pressed ? '#C8D44A' : FYLL_LIME, borderWidth: 2, borderColor: (state as { focused?: boolean }).focused ? palette.text : 'transparent', opacity: busy ? 0.5 : 1 })}
            >
              <Plus size={17} color={FYLL_LIME_INK} strokeWidth={2.6} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
  const pageHeader = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <BackButton palette={palette} onPress={() => { if (busy) return; if (adding) closeLogin(); else onClose(); }} />
      <Text accessibilityRole="header" style={{ flex: 1, color: palette.text, fontSize: 20, lineHeight: 26, fontWeight: '600', letterSpacing: -0.3 }} numberOfLines={1}>{title}</Text>
    </View>
  );

  return (
    <View style={{ gap: inModal ? 16 : 20 }}>
      {inModal ? modalHeader : pageHeader}

      {isPrimary ? (
        <PrimaryBusinessSwitcher navigateHome={goHome} />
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
            {inModal ? null : <SwitcherButton kind="outline" label="Cancel" onPress={closeLogin} disabled={login.isPending} />}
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
                    onPressActive={inModal ? onClose : undefined}
                    onRemove={active ? undefined : () => setRemoving(isRemoving ? null : business)}
                  />
                  {isRemoving ? (
                    <View style={{ margin: 6, padding: 14, borderRadius: 14, backgroundColor: palette.inset, gap: 12 }}>
                      <View style={{ gap: 4 }}>
                        <Text style={{ color: palette.text, fontSize: 14.5, fontWeight: '600' }}>Remove {business.name} from this device?</Text>
                        <Text style={{ color: palette.muted, fontSize: 13, lineHeight: 19 }}>Nothing in the business is deleted. You can add it again with its login.</Text>
                      </View>
                      <View style={{ flexDirection: 'row', gap: 10 }}>
                        <View style={{ flex: 1 }}><SwitcherButton kind="outline" size="small" label="Keep" onPress={() => setRemoving(null)} /></View>
                        <View style={{ flex: 1 }}><SwitcherButton kind="danger" size="small" label="Remove" onPress={() => { forget(business.businessId, business.userId); setRemoving(null); }} /></View>
                      </View>
                    </View>
                  ) : null}
                </View>
              );
            })}
            {isLiteLocked || inModal ? null : <SwitcherDivider />}
            {isLiteLocked || inModal ? null : <SwitcherActionRow label="Add a business" Icon={Plus} onPress={() => openLogin(null)} />}
          </SwitcherCard>
          <SwitcherNote>These businesses are saved on this device. Each keeps its own orders, team and settings.</SwitcherNote>
        </>
      )}
    </View>
  );
}
