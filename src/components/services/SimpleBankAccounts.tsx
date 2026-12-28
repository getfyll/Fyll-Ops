import React, { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Plus } from 'lucide-react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-aware-scroll-view';
import { BackButton, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { Chip, ErrorLine, Field, Group, SavedLine, ServicesButton, TextButton } from '@/components/services/services-ui';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import {
  bankAccountFormIsComplete, bankAccountFromForm, bankAccountToForm, emptyBankAccountForm, getBankAccountRegion, getBankAccountTransferFields, type BankAccountForm,
} from '@/lib/bank-account-regions';
import { useSettingsHeadingStyle } from '@/lib/page-heading';
import useAuthStore from '@/lib/state/auth-store';
import type { BankAccount } from '@/lib/state/fyll-store';
import { supabaseSettings } from '@/lib/supabase/settings';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useSettingsBack } from '@/lib/useSettingsBack';
import { useTabBarHeight } from '@/lib/useTabBarHeight';

// Fyll Services bank accounts: the same saved accounts as Fyll Ops, laid out like the More page.
// One plain list; tapping an account opens its form in place of the list.
export function SimpleBankAccounts() {
  const palette = usePaymentsPalette();
  const { isDesktop, isMobile } = useBreakpoint();
  const heading = useSettingsHeadingStyle(isMobile);
  const tabBarHeight = useTabBarHeight();
  const goBack = useSettingsBack();
  const queryClient = useQueryClient();
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const isAdmin = useAuthStore((s) => (s.currentUser?.role ?? 'staff') === 'admin');
  const staff = useAuthStore((s) => s.currentUser?.name ?? null);
  const { country, currency } = useBusinessSettings();
  const [editing, setEditing] = useState<string | null>(null); // an account id, or 'new'
  const [form, setForm] = useState<BankAccountForm>(() => emptyBankAccountForm(country));
  const [removing, setRemoving] = useState<boolean>(false);
  // What the last save did, shown on the list so people know it went through.
  const [notice, setNotice] = useState<string>('');

  // Same key as invoices use, so a new account shows there straight away.
  const queryKey = ['invoice-bank-accounts', businessId];
  const query = useQuery({
    queryKey,
    enabled: Boolean(businessId),
    queryFn: async () => (await supabaseSettings.fetchSettings<BankAccount>('payment_accounts', businessId!)).map((row) => row.data),
  });
  const accounts = query.data ?? [];
  const save = useMutation({
    mutationFn: async (next: BankAccount[]) => {
      if (!businessId) throw new Error('Sign in again to save this.');
      await supabaseSettings.upsertSettings('payment_accounts', businessId, next, staff);
      return next;
    },
    onSuccess: (next) => {
      queryClient.setQueryData(queryKey, next);
      setNotice(next.length < accounts.length ? 'Bank account removed.' : next.length > accounts.length ? 'Bank account added.' : 'Saved.');
      setEditing(null);
      setRemoving(false);
    },
  });

  const open = (account?: BankAccount) => {
    save.reset();
    setNotice('');
    setRemoving(false);
    setForm(account ? bankAccountToForm(account, country) : emptyBankAccountForm(country));
    setEditing(account?.id ?? 'new');
  };
  const current = editing && editing !== 'new' ? accounts.find((account) => account.id === editing) : undefined;
  const region = getBankAccountRegion(form.countryCode);
  const submit = () => save.mutate(current
    ? accounts.map((account) => (account.id === current.id ? bankAccountFromForm({ id: account.id, form, currency, isDefault: account.isDefault }) : account))
    : [bankAccountFromForm({ id: `bank-${Date.now()}`, form, currency, isDefault: accounts.length === 0 }), ...accounts]);
  const makeDefault = () => current && save.mutate(accounts.map((account) => ({ ...account, isDefault: account.id === current.id })));
  const remove = () => {
    if (!current) return;
    let next = accounts.filter((account) => account.id !== current.id);
    if (current.isDefault && next.length) next = next.map((account, index) => ({ ...account, isDefault: index === 0 }));
    save.mutate(next);
  };

  const title = editing === 'new' ? 'Add bank account' : current ? current.bankName : 'Bank accounts';
  const back = editing ? () => setEditing(null) : goBack;

  return (
    <View style={{ flex: 1, backgroundColor: palette.page }}>
      <SafeAreaView style={{ flex: 1 }} edges={isDesktop ? [] : ['top']}>
        <KeyboardAwareScrollView
          enableOnAndroid
          keyboardShouldPersistTaps="handled"
          extraScrollHeight={110}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: isMobile ? 24 : 28, paddingTop: isMobile ? 14 : 36, paddingBottom: isDesktop ? 48 : tabBarHeight + 24, gap: 18, width: '100%', maxWidth: 760, alignSelf: isMobile && Platform.OS === 'web' ? 'center' : undefined }}
        >
          <View style={{ gap: 14 }}>
            <BackButton onPress={back} palette={palette} />
            <View style={{ gap: 4 }}>
              <Text accessibilityRole="header" style={{ color: palette.text, ...heading }} numberOfLines={1}>{title}</Text>
              {editing ? null : <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>Where customers pay you. The default one shows on your invoices.</Text>}
            </View>
          </View>

          {!isAdmin ? (
            <Text style={{ color: palette.muted, fontSize: 15, lineHeight: 22 }}>Only the business owner or an admin can change bank accounts.</Text>
          ) : editing ? (
            <View style={{ gap: 16 }}>
              {region.fields.map((field) => field.options ? (
                <Group key={field.key} title={field.label}>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {field.options.map((option) => <Chip key={option} label={option} selected={form[field.key] === option} onPress={() => setForm((value) => ({ ...value, [field.key]: option }))} />)}
                  </View>
                </Group>
              ) : (
                <Field
                  key={field.key}
                  label={`${field.label}${field.required === false ? ' (optional)' : ''}`}
                  value={form[field.key]}
                  onChangeText={(text) => setForm((value) => ({ ...value, [field.key]: text }))}
                  placeholder={field.placeholder}
                  keyboardType={field.keyboardType}
                  autoCapitalize={field.keyboardType === 'number-pad' ? 'none' : 'words'}
                />
              ))}
              <ErrorLine text={save.error instanceof Error ? save.error.message || 'That did not save. Try again.' : ''} />
              <ServicesButton label={current ? 'Save' : 'Add account'} onPress={submit} busy={save.isPending} disabled={!bankAccountFormIsComplete(form)} />
              {current ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 18 }}>
                  {current.isDefault ? null : <TextButton label="Make this the default" onPress={makeDefault} disabled={save.isPending} />}
                  <TextButton label={removing ? 'Yes, remove it' : 'Remove account'} danger onPress={() => (removing ? remove() : setRemoving(true))} disabled={save.isPending} />
                </View>
              ) : null}
            </View>
          ) : (
            <>
              <SavedLine text={notice} />
              {accounts.length ? (
                <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, overflow: 'hidden' }}>
                  {accounts.map((account, index) => (
                    <Pressable
                      key={account.id}
                      accessibilityRole="button"
                      onPress={() => open(account)}
                      style={(state) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 68, paddingHorizontal: 18, paddingVertical: 12, borderTopWidth: index ? 1 : 0, borderTopColor: palette.hairline, backgroundColor: isHovered(state) || state.pressed ? palette.cardHover : 'transparent' })}
                    >
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <Text style={{ color: palette.text, fontSize: 15, fontWeight: '500' }} numberOfLines={1}>{account.bankName}{account.isDefault ? <Text style={{ color: palette.limeOnSurface, fontSize: 13, fontWeight: '600' }}>  · Default</Text> : null}</Text>
                        <Text style={{ color: palette.muted, fontSize: 13 }} numberOfLines={1}>
                          {[account.accountName, ...getBankAccountTransferFields(account).slice(0, 1).map((field) => field.value)].filter(Boolean).join(' · ')}
                        </Text>
                      </View>
                      <ChevronRight size={18} color={palette.faint} />
                    </Pressable>
                  ))}
                </View>
              ) : query.isLoading ? null : (
                <Text style={{ color: palette.muted, fontSize: 15, lineHeight: 22 }}>No bank account yet. Add the one customers should pay into.</Text>
              )}
              {query.isError ? <ErrorLine text="Could not load your bank accounts. Check your connection." /> : null}
              <View style={{ alignSelf: isMobile ? 'stretch' : 'flex-start' }}>
                <ServicesButton label="Add bank account" Icon={Plus} kind={accounts.length ? 'plain' : 'primary'} onPress={() => open()} disabled={query.isLoading} />
              </View>
            </>
          )}
        </KeyboardAwareScrollView>
      </SafeAreaView>
    </View>
  );
}
