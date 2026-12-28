import React, { useEffect, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation } from '@tanstack/react-query';
import { Check, ChevronRight, ImagePlus } from 'lucide-react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-aware-scroll-view';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { ChangeRequestModal } from '@/components/ChangeRequestModal';
import { BackButton, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { ErrorLine, Field, SavedLine, ServicesButton, ServicesSheet, SheetBody, TextButton } from '@/components/services/services-ui';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { compressImage } from '@/lib/image-compression';
import { COUNTRIES, CURRENCIES, CURRENCY_CODES, getCountry, type CurrencyCode } from '@/lib/locale';
import { useSettingsHeadingStyle } from '@/lib/page-heading';
import useAuthStore from '@/lib/state/auth-store';
import { uploadBusinessPublicAsset } from '@/lib/storage-attachments';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useSettingsBack } from '@/lib/useSettingsBack';
import { useTabBarHeight } from '@/lib/useTabBarHeight';

const MAX_LOGO_BYTES = 400 * 1024;

const dataUrlBytes = (value: string) => {
  const marker = value.indexOf('base64,');
  if (marker === -1) return value.length;
  const base64 = value.slice(marker + 7);
  return Math.floor((base64.length * 3) / 4) - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);
};

type Draft = { logo: string | null; phone: string; website: string; country: string; currency: CurrencyCode };

// Fyll Services "Your business": the same saved details as Fyll Ops, laid out like Bank accounts.
// Only what a service business needs: logo, name, WhatsApp number, website, country and currency.
export function SimpleBusinessDetails() {
  const palette = usePaymentsPalette();
  const { isDesktop, isMobile } = useBreakpoint();
  const heading = useSettingsHeadingStyle(isMobile);
  const tabBarHeight = useTabBarHeight();
  const goBack = useSettingsBack();
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const isAdmin = useAuthStore((s) => (s.currentUser?.role ?? 'staff') === 'admin');
  const settings = useBusinessSettings();
  const saved: Draft = { logo: settings.businessLogo, phone: settings.businessPhone, website: settings.businessWebsite, country: settings.country, currency: settings.currency };
  const [draft, setDraft] = useState<Draft | null>(null);
  const [problem, setProblem] = useState<string>('');
  const [done, setDone] = useState<boolean>(false);
  const [picker, setPicker] = useState<'country' | 'currency' | null>(null);
  const [askingName, setAskingName] = useState<boolean>(false);

  useEffect(() => { if (!settings.isLoading && !draft) setDraft(saved); }, [settings.isLoading]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = draft ?? saved;
  const change = (next: Partial<Draft>) => { setDone(false); setProblem(''); setDraft({ ...current, ...next }); };
  const changed = current.logo !== saved.logo || current.phone.trim() !== saved.phone.trim() || current.website.trim() !== saved.website.trim()
    || current.country !== saved.country || current.currency !== saved.currency;

  const save = useMutation({
    mutationFn: async () => {
      if (current.phone.replace(/\D/g, '').length < 7) throw new Error('Add your WhatsApp number, with the country code.');
      let logo = current.logo;
      if (businessId && logo && /^(data:image\/|blob:|file:)/i.test(logo)) {
        const uploaded = await uploadBusinessPublicAsset({ businessId, folder: 'business-logo', uri: logo, fileName: `${settings.businessName || 'business'}-logo.png`, mimeType: 'image/png', compressImages: true });
        logo = uploaded.publicUrl;
      }
      const result = await settings.saveSettings({
        companyName: settings.companyName,
        businessName: settings.businessName,
        businessLogo: logo,
        businessPhone: current.phone.trim(),
        country: current.country,
        currency: current.currency,
        businessWebsite: current.website.trim(),
        returnAddress: settings.returnAddress,
      });
      if (!result.success) throw new Error(result.error ?? 'That did not save. Try again.');
      return { ...current, logo };
    },
    onSuccess: (next) => {
      setDraft(next);
      setDone(true);
      if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    onError: (error) => setProblem(error instanceof Error && error.message ? error.message : 'That did not save. Try again.'),
  });

  const pickLogo = async () => {
    setProblem('');
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { setProblem('Allow access to your photos to add a logo.'); return; }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      if (asset.fileSize && asset.fileSize > MAX_LOGO_BYTES) { setProblem('That logo is too big. Use an image under 400 KB.'); return; }
      const uri = await compressImage(asset.uri, { maxDimension: 900, quality: 0.62, format: 'png' });
      if (uri.startsWith('data:image/') && dataUrlBytes(uri) > MAX_LOGO_BYTES) { setProblem('That logo is still too big. Try a smaller image.'); return; }
      change({ logo: uri });
    } catch {
      setProblem('Could not open your photos. Try again.');
    }
  };

  const row = (label: string, value: string, onPress: () => void) => (
    <View style={{ gap: 7 }}>
      <Text style={{ color: palette.muted, fontSize: 13 }}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}`}
        onPress={onPress}
        style={(state) => ({ minHeight: 50, borderRadius: 14, borderWidth: 1, borderColor: palette.outline, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: isHovered(state) || state.pressed ? palette.softFill : palette.card })}
      >
        <Text style={{ flex: 1, color: palette.text, fontSize: 15 }} numberOfLines={1}>{value}</Text>
        <ChevronRight size={18} color={palette.faint} />
      </Pressable>
    </View>
  );

  const options = picker === 'country'
    ? COUNTRIES.map((item) => ({ value: item.code, label: item.name, hint: CURRENCIES[item.currency].code }))
    : CURRENCY_CODES.map((code) => ({ value: code, label: CURRENCIES[code].name, hint: `${code} · ${CURRENCIES[code].symbol.trim()}` }));
  const chosen = picker === 'country' ? current.country : current.currency;
  const choose = (value: string) => {
    // Picking a country suggests its usual currency; it can still be changed.
    if (picker === 'country') change({ country: value, currency: value !== current.country ? getCountry(value).currency : current.currency });
    else change({ currency: value as CurrencyCode });
    setPicker(null);
  };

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
            <BackButton onPress={goBack} palette={palette} />
            <View style={{ gap: 4 }}>
              <Text accessibilityRole="header" style={{ color: palette.text, ...heading }} numberOfLines={1}>Your business</Text>
              <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>What customers see on your invoices and payment pages.</Text>
            </View>
          </View>

          {!isAdmin ? (
            <Text style={{ color: palette.muted, fontSize: 15, lineHeight: 22 }}>Only the business owner or an admin can change these.</Text>
          ) : (
            <View style={{ gap: 18 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <Pressable accessibilityRole="button" accessibilityLabel={current.logo ? 'Change logo' : 'Add logo'} onPress={() => { void pickLogo(); }} style={{ width: 64, height: 64, borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: palette.outline, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.softFill }}>
                  {current.logo ? <Image source={{ uri: current.logo }} style={{ width: 64, height: 64 }} resizeMode="cover" /> : <ImagePlus size={22} color={palette.muted} strokeWidth={2} />}
                </Pressable>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>Logo</Text>
                  <Text style={{ color: palette.muted, fontSize: 13 }}>Square PNG or JPG, under 400 KB</Text>
                  <View style={{ flexDirection: 'row', gap: 16 }}>
                    <TextButton label={current.logo ? 'Change' : 'Add logo'} onPress={() => { void pickLogo(); }} />
                    {current.logo ? <TextButton label="Remove" danger onPress={() => change({ logo: null })} /> : null}
                  </View>
                </View>
              </View>

              <View style={{ gap: 7 }}>
                <Text style={{ color: palette.muted, fontSize: 13 }}>Business name</Text>
                <View style={{ minHeight: 50, borderRadius: 14, borderWidth: 1, borderColor: palette.outline, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: palette.softFill }}>
                  <Text style={{ color: palette.text, fontSize: 15 }} numberOfLines={1}>{settings.businessName || 'Your business'}</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 6 }}>
                  <Text style={{ color: palette.faint, fontSize: 13 }}>It is in your customer links, so it cannot be changed here.</Text>
                  <TextButton label="Ask to change it" onPress={() => setAskingName(true)} />
                </View>
              </View>

              <Field label="WhatsApp number" value={current.phone} onChangeText={(phone) => change({ phone })} placeholder="+234 800 123 4567" keyboardType="phone-pad" autoComplete="tel" />
              <Field label="Website (optional)" value={current.website} onChangeText={(website) => change({ website })} placeholder="www.yourbusiness.com" keyboardType="url" autoCapitalize="none" />
              {row('Country', getCountry(current.country).name, () => setPicker('country'))}
              {row('Currency', `${CURRENCIES[current.currency].name} (${CURRENCIES[current.currency].symbol.trim()})`, () => setPicker('currency'))}

              <ErrorLine text={problem} />
              {done ? <SavedLine text="Saved. Your changes are in." /> : null}
              <View style={{ alignSelf: isMobile ? 'stretch' : 'flex-start', minWidth: isMobile ? undefined : 220 }}>
                <ServicesButton label={done ? 'Saved' : 'Save'} Icon={done ? Check : undefined} onPress={() => save.mutate()} busy={save.isPending} disabled={settings.isLoading || (!changed && !save.isPending)} />
              </View>
            </View>
          )}
        </KeyboardAwareScrollView>
      </SafeAreaView>

      <ServicesSheet onClose={() => setPicker(null)}>
        {picker ? (
          <SheetBody title={picker === 'country' ? 'Country' : 'Currency'} onClose={() => setPicker(null)}>
            <ScrollView style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false}>
              {options.map((option) => {
                const selected = option.value === chosen;
                return (
                  <Pressable key={option.value} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => choose(option.value)} style={(state) => ({ minHeight: 50, paddingHorizontal: 12, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: selected ? palette.nudgeBg : isHovered(state) || state.pressed ? palette.softFill : 'transparent' })}>
                    <Text style={{ flex: 1, color: palette.text, fontSize: 15, fontWeight: selected ? '600' : '400' }} numberOfLines={1}>{option.label}</Text>
                    <Text style={{ color: palette.faint, fontSize: 13 }}>{option.hint}</Text>
                    {selected ? <Check size={16} color={palette.limeOnSurface} strokeWidth={2.6} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </SheetBody>
        ) : null}
      </ServicesSheet>

      <ChangeRequestModal visible={askingName} kind="business_name" currentValue={settings.businessName} onClose={() => setAskingName(false)} />
    </View>
  );
}
