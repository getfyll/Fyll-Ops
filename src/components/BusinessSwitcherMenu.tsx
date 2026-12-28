import React, { useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Check, ChevronsUpDown, Link2, LogOut, Plus } from 'lucide-react-native';
import { FYLL_LIME, FYLL_LIME_INK, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import useAuthStore from '@/lib/state/auth-store';
import { useBusinessSwitcherStore } from '@/lib/state/business-switcher-store';
import { fetchIsPrimaryAccount, fetchMyBusinesses } from '@/lib/primary-account';
import { switchPrimaryBusiness, switchToSavedBusiness } from '@/lib/switch-business';
import { openSwitchBusiness } from '@/lib/state/switch-business-modal';
import { areBusinessIdsEquivalent } from '@/lib/business-id';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';

type Entry = { key: string; businessId: string; name: string; canQuickSwitch: boolean; switchTo: () => Promise<void> };

// The sidebar's business button: opens a menu right under it with every business this person can open, the one
// in use ticked, then Add a business, Claim an existing business (one sign-in for several businesses) and Sign out.
// Switching works as on the Switch business page; anything that needs a sign-in opens that page.
// Free Fyll Lite gets no Add or Claim: the menu only lists businesses this person already has, and only when there is
// more than one.
export function BusinessSwitcherMenu({ businessName, modeName, isCollapsed, onLogout }: { businessName: string; modeName: string; isCollapsed: boolean; onLogout: () => void }) {
  const router = useRouter();
  const palette = usePaymentsPalette();
  const queryClient = useQueryClient();
  const triggerRef = useRef<View>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [open, setOpen] = useState<boolean>(false);

  const businessId = useAuthStore((s) => s.businessId);
  const userId = useAuthStore((s) => s.currentUser?.id);
  const userName = useAuthStore((s) => s.currentUser?.name ?? '');
  const saved = useBusinessSwitcherStore((s) => s.businesses);
  const { isLite, isLiteLocked: liteLocked } = useBusinessSettings();
  const isLiteLocked = isLite || liteLocked;

  const isPrimaryQuery = useQuery({ queryKey: ['is-primary-account'], queryFn: fetchIsPrimaryAccount, staleTime: 60_000 });
  const isPrimary = isPrimaryQuery.data === true;
  const primaryList = useQuery({ queryKey: ['primary-businesses', userId], enabled: isPrimary && Boolean(userId), queryFn: fetchMyBusinesses });

  const goHome = () => router.replace('/(tabs)' as never);
  const entries: Entry[] = isPrimary
    ? (primaryList.data ?? []).map((business) => ({
      key: business.businessId,
      businessId: business.businessId,
      name: business.name,
      canQuickSwitch: true,
      switchTo: () => switchPrimaryBusiness(business.businessId, queryClient, goHome),
    }))
    : [
      // This business first, even before it has been saved on this device.
      ...(saved.some((b) => areBusinessIdsEquivalent(b.businessId, businessId) && b.userId === userId) || !businessId
        ? []
        : [{ key: `${businessId}:current`, businessId, name: businessName, canQuickSwitch: true, switchTo: async () => undefined }]),
      ...saved.map((business) => ({
        key: `${business.businessId}:${business.userId}`,
        businessId: business.businessId,
        name: business.name,
        canQuickSwitch: Boolean(business.session),
        switchTo: () => switchToSavedBusiness(business, queryClient, goHome),
      })),
    ];
  const count = entries.length;
  const showList = !isLiteLocked || count > 1;
  const firstName = userName.trim().split(/\s+/)[0];
  const title = isPrimary && firstName ? `${firstName}'s account` : businessName || 'Your business';
  const subtitle = count > 1 ? `${count} businesses` : isPrimary ? '1 business' : 'Business';

  const switchTo = useMutation({
    mutationFn: async (entry: Entry) => {
      if (!entry.canQuickSwitch) {
        openSwitchBusiness();
        return;
      }
      await entry.switchTo();
    },
    onSuccess: () => setOpen(false),
  });

  const openMenu = () => {
    switchTo.reset();
    if (!triggerRef.current) { setAnchor(null); setOpen(true); return; }
    triggerRef.current.measureInWindow((x, y, width, height) => { setAnchor({ x, y, width, height }); setOpen(true); });
  };

  const initial = (title.trim()[0] ?? 'F').toUpperCase();
  const footerRow = (key: string, label: string, Icon: typeof Plus, onPress: () => void, tone: 'lime' | 'muted') => (
    <Pressable
      key={key}
      accessibilityRole="button"
      onPress={onPress}
      style={(state) => ({ minHeight: 48, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: isHovered(state) || state.pressed ? palette.softFill : 'transparent' })}
    >
      <Icon size={18} color={tone === 'lime' ? palette.limeOnSurface : palette.muted} strokeWidth={2.2} />
      <Text style={{ flex: 1, color: tone === 'lime' ? palette.text : palette.muted, fontSize: 14, fontWeight: '500' }}>{label}</Text>
    </Pressable>
  );

  return (
    <>
      <Pressable
        ref={triggerRef}
        collapsable={false}
        accessibilityRole="button"
        accessibilityLabel="Switch business"
        onPress={openMenu}
        style={(state) => ({
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: isCollapsed ? 'center' : 'flex-start',
          gap: 12,
          marginHorizontal: 12,
          marginTop: Platform.OS === 'web' ? 8 : 0,
          marginBottom: 8,
          paddingHorizontal: isCollapsed ? 0 : 12,
          paddingVertical: 10,
          borderRadius: 16,
          backgroundColor: isHovered(state) || open ? palette.cardHover : palette.card,
          borderWidth: 1,
          borderColor: open ? palette.outline : palette.border,
        })}
      >
        <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: FYLL_LIME }}>
          <Text style={{ color: FYLL_LIME_INK, fontSize: 15, fontWeight: '600' }}>{initial}</Text>
        </View>
        {!isCollapsed ? (
          <>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: palette.text, fontSize: 14, fontWeight: '600' }} numberOfLines={1}>{title}</Text>
              <Text style={{ color: palette.muted, fontSize: 12.5, marginTop: 1 }} numberOfLines={1}>{subtitle}</Text>
            </View>
            <ChevronsUpDown size={16} color={palette.faint} strokeWidth={2.2} />
          </>
        ) : null}
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable onPress={() => setOpen(false)} style={[{ flex: 1 }, Platform.OS === 'web' ? ({ position: 'fixed', inset: 0 } as object) : null]}>
          <Pressable
            onPress={(event) => event.stopPropagation?.()}
            style={[
              {
                position: 'absolute',
                top: (anchor?.y ?? 120) + (anchor?.height ?? 0) + 8,
                left: anchor?.x ?? 12,
                width: Math.max(260, anchor?.width ?? 260),
                borderRadius: 20,
                borderWidth: 1,
                borderColor: palette.border,
                backgroundColor: palette.card,
                padding: 8,
              },
              Platform.OS === 'web' ? ({ boxShadow: '0 8px 16px rgba(0,0,0,0.08)' } as object) : { shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 4 },
            ]}
          >
            {showList ? <Text style={{ color: palette.faint, fontSize: 12, fontWeight: '600', letterSpacing: 0.8, textTransform: 'uppercase', paddingHorizontal: 12, paddingTop: 10, paddingBottom: 8 }}>Switch business</Text> : null}
            {showList && isPrimary && primaryList.isLoading ? <ActivityIndicator style={{ marginVertical: 14 }} color={palette.muted} /> : null}
            {(showList ? entries : []).map((entry) => {
              const active = areBusinessIdsEquivalent(entry.businessId, businessId);
              const pending = switchTo.isPending && switchTo.variables?.key === entry.key;
              return (
                <Pressable
                  key={entry.key}
                  accessibilityRole="button"
                  accessibilityLabel={active ? `${entry.name}, current business` : `Switch to ${entry.name}`}
                  disabled={active || switchTo.isPending}
                  onPress={() => switchTo.mutate(entry)}
                  style={(state) => ({ minHeight: 56, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: !active && (isHovered(state) || state.pressed) ? palette.softFill : 'transparent' })}
                >
                  <View style={{ width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.softFill }}>
                    {entry.name.trim() ? <Text style={{ color: palette.text, fontSize: 14, fontWeight: '600' }}>{entry.name.trim()[0].toUpperCase()}</Text> : <Building2 size={16} color={palette.text} strokeWidth={2} />}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ color: palette.text, fontSize: 13, fontWeight: '600' }} numberOfLines={1}>{entry.name || 'Business'}</Text>
                    <Text style={{ color: palette.muted, fontSize: 11.5, marginTop: 1 }} numberOfLines={1}>
                      {active ? `Open in ${modeName}` : entry.canQuickSwitch ? 'Switch and open' : 'Sign in to switch'}
                    </Text>
                  </View>
                  {pending ? <ActivityIndicator size="small" color={palette.muted} /> : active ? <Check size={18} color={palette.limeOnSurface} strokeWidth={2.6} /> : null}
                </Pressable>
              );
            })}
            {switchTo.error ? <Text style={{ color: palette.danger, fontSize: 13, paddingHorizontal: 12, paddingVertical: 6 }}>{switchTo.error instanceof Error ? switchTo.error.message : 'Could not switch. Try again.'}</Text> : null}
            {showList ? <View style={{ height: 1, backgroundColor: palette.hairline, marginVertical: 6, marginHorizontal: 4 }} /> : null}
            {isLiteLocked ? null : footerRow('add', 'Add a business', Plus, () => { setOpen(false); openSwitchBusiness('add'); }, 'lime')}
            {isPrimary && !isLiteLocked ? footerRow('claim', 'Claim an existing business', Link2, () => { setOpen(false); openSwitchBusiness(); }, 'lime') : null}
            {footerRow('sign-out', 'Sign out', LogOut, () => { setOpen(false); onLogout(); }, 'muted')}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
