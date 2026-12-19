import React, { useState } from 'react';
import { ActivityIndicator, Keyboard, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2 } from 'lucide-react-native';
import { usePaymentsPalette } from '@/components/payments/payments-ui';
import { SwitcherActionRow, SwitcherBusinessRow, SwitcherButton, SwitcherCard, SwitcherDivider, SwitcherField, SwitcherNote } from '@/components/switcher-ui';
import useAuthStore from '@/lib/state/auth-store';
import { claimBusiness, fetchMyBusinesses, type MyBusiness } from '@/lib/primary-account';
import { switchPrimaryBusiness } from '@/lib/switch-business';
import { areBusinessIdsEquivalent } from '@/lib/business-id';

// Switch Business for a primary Fyll account: one sign-in, several businesses. Switching
// never asks for a password; claiming another business proves ownership once with that
// business's own admin login.
export function PrimaryBusinessSwitcher({ navigateHome }: { navigateHome: () => void }) {
  const palette = usePaymentsPalette();
  const queryClient = useQueryClient();
  const activeBusinessId = useAuthStore((s) => s.businessId);
  const userId = useAuthStore((s) => s.currentUser?.id);

  const [claiming, setClaiming] = useState<boolean>(false);
  const [workEmail, setWorkEmail] = useState<string>('');
  const [workPassword, setWorkPassword] = useState<string>('');
  const [notice, setNotice] = useState<string>('');

  const businessesQuery = useQuery({
    queryKey: ['primary-businesses', userId],
    enabled: Boolean(userId),
    queryFn: fetchMyBusinesses,
  });

  const switchTo = useMutation({
    mutationFn: (business: MyBusiness) => switchPrimaryBusiness(business.businessId, queryClient, navigateHome),
  });

  const claim = useMutation({
    mutationFn: async () => {
      Keyboard.dismiss();
      const password = workPassword;
      setWorkPassword('');
      return claimBusiness({ workEmail: workEmail.trim().toLowerCase(), workPassword: password });
    },
    onSuccess: async () => {
      setNotice('Business added. You can switch to it now.');
      setClaiming(false);
      setWorkEmail('');
      await queryClient.invalidateQueries({ queryKey: ['primary-businesses', userId] });
    },
  });

  const businesses = businessesQuery.data ?? [];
  const errorText = switchTo.error?.message ?? claim.error?.message ?? '';

  const canClaim = Boolean(workEmail.trim() && workPassword) && !claim.isPending;

  if (claiming) {
    return (
      <View style={{ gap: 20 }}>
        <SwitcherNote>Sign in as the other business&apos;s admin once to show it&apos;s yours. We use this only to link it to your account. The password isn&apos;t saved.</SwitcherNote>
        <View style={{ gap: 16 }}>
          <SwitcherField label="Business login email" value={workEmail} onChangeText={setWorkEmail} keyboardType="email-address" editable={!claim.isPending} placeholder="admin@business.com" />
          <SwitcherField label="Password" password value={workPassword} onChangeText={setWorkPassword} editable={!claim.isPending} returnKeyType="go" onSubmitEditing={() => { if (canClaim) claim.mutate(); }} />
        </View>
        {errorText ? <SwitcherNote tone="danger">{errorText}</SwitcherNote> : null}
        <View style={{ gap: 10 }}>
          <SwitcherButton label="Claim business" onPress={() => claim.mutate()} disabled={!canClaim} pending={claim.isPending} />
          <SwitcherButton kind="outline" label="Cancel" disabled={claim.isPending} onPress={() => { claim.reset(); setClaiming(false); setWorkPassword(''); }} />
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: 20 }}>
      {businessesQuery.isError ? <SwitcherNote tone="danger">Could not load your businesses.</SwitcherNote> : null}
      {notice ? <SwitcherNote tone="good">{notice}</SwitcherNote> : null}
      <SwitcherCard>
        {businessesQuery.isLoading ? <ActivityIndicator style={{ marginVertical: 20 }} color={palette.muted} /> : null}
        {businesses.map((business) => {
          const active = areBusinessIdsEquivalent(business.businessId, activeBusinessId);
          return (
            <SwitcherBusinessRow
              key={business.businessId}
              name={business.name}
              detail={active ? 'Open now' : 'Switch and open'}
              active={active}
              pending={switchTo.isPending && switchTo.variables?.businessId === business.businessId}
              disabled={switchTo.isPending}
              onPress={() => { setNotice(''); switchTo.mutate(business); }}
            />
          );
        })}
        <SwitcherDivider />
        <SwitcherActionRow label="Claim an existing business" Icon={Link2} onPress={() => { setNotice(''); switchTo.reset(); setClaiming(true); }} />
      </SwitcherCard>
      {errorText ? <SwitcherNote tone="danger">{errorText}</SwitcherNote> : null}
      <SwitcherNote>One sign-in opens all of these. You won&apos;t be asked for a password when you switch.</SwitcherNote>
    </View>
  );
}
