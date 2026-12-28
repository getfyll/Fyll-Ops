import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { Check } from 'lucide-react-native';
import { PrimaryEmailCard } from '@/components/PrimaryEmailCard';
import { usePaymentsPalette } from '@/components/payments/payments-ui';
import { SettingsFrame } from '@/components/services/SettingsFrame';
import { ErrorLine, Field, SavedLine, ServicesButton, TextButton } from '@/components/services/services-ui';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { supabase } from '@/lib/supabase';
import useAuthStore from '@/lib/state/auth-store';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useSettingsBack } from '@/lib/useSettingsBack';

// Fyll Services "My account", laid out like Bank accounts: name and email with Save, then password,
// then deleting the account (which asks you to type DELETE). Log out lives on the More page.
export function SimpleAccount() {
  const palette = usePaymentsPalette();
  const router = useRouter();
  const { isMobile } = useBreakpoint();
  const goBack = useSettingsBack();
  const currentUser = useAuthStore((s) => s.currentUser);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const updatePassword = useAuthStore((s) => s.updatePassword);
  const logout = useAuthStore((s) => s.logout);
  const { businessName } = useBusinessSettings();

  const [name, setName] = useState<string>(currentUser?.name ?? '');
  const [email, setEmail] = useState<string>(currentUser?.email ?? '');
  const [profileDone, setProfileDone] = useState<boolean>(false);
  const [profileProblem, setProfileProblem] = useState<string>('');
  const [passwordOpen, setPasswordOpen] = useState<boolean>(false);
  const [oldPassword, setOldPassword] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [again, setAgain] = useState<string>('');
  const [passwordNote, setPasswordNote] = useState<string>('');
  const [passwordProblem, setPasswordProblem] = useState<string>('');
  const [deleting, setDeleting] = useState<boolean>(false);
  const [typed, setTyped] = useState<string>('');
  const [deleteProblem, setDeleteProblem] = useState<string>('');

  const changed = name.trim() !== (currentUser?.name ?? '') || email.trim() !== (currentUser?.email ?? '');
  const role = currentUser?.role ?? 'staff';
  const buttonWrap = { alignSelf: isMobile ? 'stretch' as const : 'flex-start' as const, minWidth: isMobile ? undefined : 220 };

  const saveProfile = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error('Add your name.');
      if (!/^\S+@\S+\.\S+$/.test(email.trim())) throw new Error('Check your email address.');
      await updateProfile(name.trim(), email.trim());
    },
    onSuccess: () => setProfileDone(true),
    onError: (error) => setProfileProblem(error instanceof Error && error.message ? error.message : 'That did not save. Try again.'),
  });

  const savePassword = useMutation({
    mutationFn: async () => {
      if (!oldPassword || !newPassword || !again) throw new Error('Fill in all three.');
      if (newPassword.length < 6) throw new Error('Your new password needs at least 6 characters.');
      if (newPassword !== again) throw new Error('The new passwords do not match.');
      const result = await updatePassword(oldPassword, newPassword);
      if (!result.success) throw new Error(result.error ?? 'Could not change your password.');
    },
    onSuccess: () => { setOldPassword(''); setNewPassword(''); setAgain(''); setPasswordOpen(false); setPasswordNote('Password changed.'); },
    onError: (error) => setPasswordProblem(error instanceof Error && error.message ? error.message : 'Could not change your password. Try again.'),
  });

  const deleteAccount = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
      if (error) throw error;
      await logout();
    },
    onSuccess: () => router.replace('/login'),
    onError: () => setDeleteProblem('Could not delete your account. Try again, or contact support.'),
  });

  const editProfile = (next: { name?: string; email?: string }) => {
    setProfileDone(false);
    setProfileProblem('');
    if (next.name !== undefined) setName(next.name);
    if (next.email !== undefined) setEmail(next.email);
  };

  return (
    <SettingsFrame title="My account" sub={`${role.charAt(0).toUpperCase()}${role.slice(1)} at ${businessName?.trim() || 'your business'}`} onBack={goBack}>
      <View style={{ gap: 16 }}>
        <Field label="Your name" value={name} onChangeText={(text) => editProfile({ name: text })} placeholder="Your name" autoCapitalize="words" autoComplete="name" />
        <View style={{ gap: 6 }}>
          <Field label="Email" value={email} onChangeText={(text) => editProfile({ email: text })} placeholder="you@email.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
          <Text style={{ color: palette.faint, fontSize: 13 }}>A new email gets a link to confirm it.</Text>
        </View>
        <ErrorLine text={profileProblem} />
        {profileDone ? <SavedLine text="Saved. Your changes are in." /> : null}
        <View style={buttonWrap}>
          <ServicesButton label={profileDone ? 'Saved' : 'Save'} Icon={profileDone ? Check : undefined} onPress={() => saveProfile.mutate()} busy={saveProfile.isPending} disabled={!changed || profileDone} />
        </View>
      </View>

      {/* Owners only: the one email that signs in to every Fyll product. Shows nothing for anyone else. */}
      <PrimaryEmailCard fieldBorderColor={palette.outline} appearance={palette.isDark ? 'account-dark' : 'account-light'} servicesButtons />

      <View style={{ height: 1, backgroundColor: palette.hairline, marginVertical: 4 }} />

      <View style={{ gap: 14 }}>
        <View style={{ gap: 2 }}>
          <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>Password</Text>
          <Text style={{ color: palette.muted, fontSize: 13 }}>The password you sign in with.</Text>
        </View>
        <SavedLine text={passwordNote} />
        {passwordOpen ? (
          <View style={{ gap: 16 }}>
            <Field label="Current password" value={oldPassword} onChangeText={(text) => { setOldPassword(text); setPasswordProblem(''); }} secureTextEntry autoCapitalize="none" autoComplete="current-password" />
            <Field label="New password" value={newPassword} onChangeText={(text) => { setNewPassword(text); setPasswordProblem(''); }} placeholder="At least 6 characters" secureTextEntry autoCapitalize="none" autoComplete="new-password" />
            <Field label="New password again" value={again} onChangeText={(text) => { setAgain(text); setPasswordProblem(''); }} secureTextEntry autoCapitalize="none" autoComplete="new-password" />
            <ErrorLine text={passwordProblem} />
            <View style={buttonWrap}>
              <ServicesButton label="Change password" onPress={() => savePassword.mutate()} busy={savePassword.isPending} />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: isMobile ? 'center' : 'flex-start' }}>
              <TextButton label="Keep my password" onPress={() => { setPasswordOpen(false); setPasswordProblem(''); }} />
            </View>
          </View>
        ) : (
          <View style={{ flexDirection: 'row' }}>
            <TextButton label="Change password" onPress={() => { setPasswordOpen(true); setPasswordNote(''); }} />
          </View>
        )}
      </View>

      <View style={{ height: 1, backgroundColor: palette.hairline, marginVertical: 4 }} />

      <View style={{ gap: 14 }}>
        <View style={{ gap: 2 }}>
          <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>Delete account</Text>
          <Text style={{ color: palette.muted, fontSize: 13, lineHeight: 18 }}>Removes your Fyll login for good. Invoices, bookings and customers stay with your business.</Text>
        </View>
        {deleting ? (
          <View style={{ gap: 14 }}>
            <Field label="Type DELETE to confirm" value={typed} onChangeText={(text) => { setTyped(text); setDeleteProblem(''); }} autoCapitalize="characters" placeholder="DELETE" />
            <ErrorLine text={deleteProblem} />
            <View style={buttonWrap}>
              <ServicesButton label="Delete my account" kind="danger" onPress={() => deleteAccount.mutate()} busy={deleteAccount.isPending} disabled={typed.trim().toUpperCase() !== 'DELETE'} />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: isMobile ? 'center' : 'flex-start' }}>
              <TextButton label="Keep my account" onPress={() => { setDeleting(false); setTyped(''); }} />
            </View>
          </View>
        ) : (
          <View style={{ flexDirection: 'row' }}>
            <TextButton label="Delete my account" danger onPress={() => setDeleting(true)} />
          </View>
        )}
      </View>
    </SettingsFrame>
  );
}
