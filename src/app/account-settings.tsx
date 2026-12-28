import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Check, ChevronDown, Lock, LogOut, Trash2, Mail, Pencil, ShieldCheck, User as UserIcon, X } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useFonts, BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque';
import * as Haptics from 'expo-haptics';
import useAuthStore from '@/lib/state/auth-store';
import { supabase } from '@/lib/supabase';
import { getSettingsWebPanelStyles, isFromSettingsRoute } from '@/lib/settings-web-panel';
import { useSettingsBack } from '@/lib/useSettingsBack';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { PrimaryEmailCard } from '@/components/PrimaryEmailCard';
import { PasswordEyeToggle } from '@/components/PasswordEyeToggle';
import { useResolvedThemeMode } from '@/lib/theme';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { SimpleAccount } from '@/components/services/SimpleAccount';
import { useIsServices } from '@/lib/services-api';
import { EditFieldModal } from '@/components/settings/EditFieldModal';
import { InternalSettingsHeader } from '@/components/settings/InternalSettingsHeader';

type AccountSettingsScreenProps = { embeddedInSettings?: boolean };

type AccountPalette = {
  ground: string;
  surface: string;
  ink: string;
  muted: string;
  faint: string;
  lime: string;
  limeInk: string;
  limeDeep: string;
  danger: string;
  edge: string;
  edgeStrong: string;
  divider: string;
  input: string;
  topGlow: string;
  topGlowEnd: string;
  navButton: string;
  limeWash: string;
  limeWashStrong: string;
  limeBorder: string;
  dangerWash: string;
  dangerBorder: string;
  secondaryButton: string;
  overlay: string;
};

const DARK_PALETTE: AccountPalette = {
  ground: '#141414', surface: '#1E1E1E', ink: '#F4F4EF', muted: '#B9BAB0', faint: '#8C8D84',
  lime: '#D5E057', limeInk: '#D5E057', limeDeep: '#7D8A00', danger: '#E5776D',
  edge: 'rgba(255,255,255,0.09)', edgeStrong: 'rgba(255,255,255,0.16)', divider: 'rgba(255,255,255,0.06)',
  input: 'rgba(255,255,255,0.055)', topGlow: 'rgba(111,125,18,0.55)', topGlowEnd: 'rgba(20,20,20,0)',
  navButton: 'rgba(255,255,255,0.08)', limeWash: 'rgba(213,224,87,0.12)', limeWashStrong: 'rgba(213,224,87,0.14)',
  limeBorder: 'rgba(213,224,87,0.25)', dangerWash: 'rgba(229,119,109,0.14)', dangerBorder: 'rgba(229,119,109,0.28)',
  secondaryButton: 'rgba(255,255,255,0.06)', overlay: 'rgba(0,0,0,0.72)',
};

const LIGHT_PALETTE: AccountPalette = {
  ground: '#FFFFFF', surface: '#FFFFFF', ink: '#202117', muted: '#5E6056', faint: '#85877C',
  lime: '#D5E057', limeInk: '#667000', limeDeep: '#879400', danger: '#C9574D',
  edge: 'rgba(35,38,25,0.09)', edgeStrong: 'rgba(35,38,25,0.16)', divider: 'rgba(35,38,25,0.07)',
  input: '#F7F7F1', topGlow: 'rgba(255,255,255,0)', topGlowEnd: 'rgba(255,255,255,0)',
  navButton: 'rgba(32,33,23,0.07)', limeWash: 'rgba(135,148,0,0.10)', limeWashStrong: 'rgba(135,148,0,0.13)',
  limeBorder: 'rgba(102,112,0,0.22)', dangerWash: 'rgba(201,87,77,0.10)', dangerBorder: 'rgba(201,87,77,0.22)',
  secondaryButton: 'rgba(32,33,23,0.045)', overlay: 'rgba(24,25,18,0.46)',
};

const webOutlineStyle = Platform.OS === 'web'
  ? ({ outlineStyle: 'none' } as unknown as TextStyle)
  : null;
const innerSettingsFont = (size: number) => Platform.OS === 'web'
  ? size
  : size === 15 ? 14 : size === 13.5 ? 12 : size === 13 ? 10 : size;

function SectionLabel({ children, palette }: { children: React.ReactNode; palette: AccountPalette }) {
  return (
    <Text style={{ color: palette.faint, fontWeight: '700', fontSize: 10, lineHeight: 14, letterSpacing: 1.1, textTransform: 'uppercase', marginLeft: 6, marginBottom: 10 }}>
      {children}
    </Text>
  );
}

type FieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  icon: typeof UserIcon;
  secureTextEntry?: boolean;
  keyboardType?: 'default' | 'email-address';
  trailing?: React.ReactNode;
  help?: string;
  palette: AccountPalette;
  grouped?: boolean;
  showDivider?: boolean;
};

function AccountField({ label, value, onChangeText, placeholder, icon: Icon, secureTextEntry, keyboardType = 'default', trailing, help, palette, grouped = false, showDivider = false }: FieldProps) {
  const [editing, setEditing] = useState<boolean>(false);
  if (grouped) {
    return (
      <View style={{ minHeight: help ? 88 : 78, paddingHorizontal: 18, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 14, borderBottomWidth: showDivider ? 1 : 0, borderBottomColor: palette.edge }}>
        <View style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.limeWashStrong }}>
          <Icon size={18} color={palette.limeInk} strokeWidth={2} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: palette.ink, fontWeight: '600', fontSize: 14, lineHeight: 20, letterSpacing: 0 }}>{label}</Text>
          <Text numberOfLines={1} selectable style={{ color: value ? palette.ink : palette.faint, fontSize: 12, lineHeight: 18, letterSpacing: 0, marginTop: 2 }}>{value || placeholder}</Text>
          {help ? <Text style={{ color: palette.faint, fontSize: 10, lineHeight: 15, letterSpacing: 0, marginTop: 2 }}>{help}</Text> : null}
        </View>
        <Pressable
          onPress={() => setEditing(true)}
          accessibilityRole="button"
          accessibilityLabel={`Edit ${label}`}
          hitSlop={8}
          style={({ pressed }) => ({ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.navButton, opacity: pressed ? 0.6 : 1 })}
        >
          <Pencil size={14} color={palette.muted} strokeWidth={2.2} />
        </Pressable>
        <EditFieldModal
          visible={editing}
          title={label}
          value={value}
          placeholder={placeholder}
          help={help}
          keyboardType={keyboardType}
          palette={palette}
          onClose={() => setEditing(false)}
          onSave={(next) => { onChangeText(next); setEditing(false); }}
        />
      </View>
    );
  }

  return (
    <View style={{ gap: 7 }}>
      <Text style={{ color: palette.muted, fontWeight: '500', fontSize: 12 }}>{label}</Text>
      <View style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, borderRadius: 16, borderWidth: 1, borderColor: palette.edgeStrong, backgroundColor: palette.surface, gap: 11 }}>
        <Icon size={18} color={palette.faint} strokeWidth={1.8} />
        <TextInput
          className="settings-field-input"
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={palette.faint}
          secureTextEntry={secureTextEntry}
          keyboardType={keyboardType}
          autoCapitalize={keyboardType === 'email-address' ? 'none' : 'sentences'}
          autoCorrect={keyboardType !== 'email-address'}
          selectionColor={palette.limeDeep}
          style={[{ flex: 1, minWidth: 0, color: palette.ink, fontSize: 12, paddingVertical: Platform.OS === 'web' ? 14 : 0 }, webOutlineStyle]}
        />
        {trailing}
      </View>
      {help ? <Text style={{ color: palette.faint, fontSize: 10, lineHeight: 15 }}>{help}</Text> : null}
    </View>
  );
}

// Fyll Services gets its own plain page (like Bank accounts); Fyll Ops keeps the full one.
export default function AccountSettingsScreen(props: AccountSettingsScreenProps) {
  const isServices = useIsServices();
  return isServices ? <SimpleAccount /> : <OpsAccountSettingsScreen {...props} />;
}

function OpsAccountSettingsScreen({ embeddedInSettings = false }: AccountSettingsScreenProps) {
  const { from } = useLocalSearchParams<{ from?: string | string[] }>();
  const router = useRouter();
  const goBack = useSettingsBack();
  const resolvedThemeMode = useResolvedThemeMode();
  const isDark = resolvedThemeMode === 'dark';
  const palette = isDark ? DARK_PALETTE : LIGHT_PALETTE;
  const { isDesktop, isMobile } = useBreakpoint();
  const isEmbeddedWeb = Platform.OS === 'web' && !isMobile && (isFromSettingsRoute(from) || embeddedInSettings);
  const panelStyles = getSettingsWebPanelStyles(isEmbeddedWeb, palette.ground, palette.edge);
  const currentUser = useAuthStore((s) => s.currentUser);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const updatePassword = useAuthStore((s) => s.updatePassword);
  const logout = useAuthStore((s) => s.logout);
  const { businessName } = useBusinessSettings();

  useFonts({ BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold });

  const [name, setName] = useState<string>(currentUser?.name ?? '');
  const [email, setEmail] = useState<string>(currentUser?.email ?? '');
  const [currentPassword, setCurrentPassword] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [showCurrentPassword, setShowCurrentPassword] = useState<boolean>(false);
  const [showNewPassword, setShowNewPassword] = useState<boolean>(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState<boolean>(false);
  const [passwordOpen, setPasswordOpen] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [notice, setNotice] = useState<string>('');
  const [showSignOut, setShowSignOut] = useState<boolean>(false);
  const [showDelete, setShowDelete] = useState<boolean>(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState<string>('');
  const [deleteError, setDeleteError] = useState<string>('');

  const profileDirty = useMemo(
    () => name.trim() !== (currentUser?.name ?? '') || email.trim() !== (currentUser?.email ?? ''),
    [currentUser?.email, currentUser?.name, email, name]
  );
  const role = currentUser?.role ?? 'member';
  const roleLabel = `${role.charAt(0).toUpperCase()}${role.slice(1)}`;
  const businessLabel = businessName?.trim() || 'Fyll workspace';

  const clearFeedback = () => { setError(''); setNotice(''); };

  const handleUpdateProfile = async () => {
    if (!name.trim() || !email.trim()) {
      setError('Name and email are required.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    setIsLoading(true);
    clearFeedback();
    try {
      await updateProfile(name.trim(), email.trim());
      setNotice('Profile saved.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      setError('We could not update your profile. Please try again.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleUpdatePassword = async () => {
    if (!currentPassword || !newPassword || !confirmPassword) {
      setError('Complete all three password fields.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    if (newPassword.length < 6) {
      setError('Your new password must be at least 6 characters.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    setIsLoading(true);
    clearFeedback();
    try {
      const result = await updatePassword(currentPassword, newPassword);
      if (!result.success) {
        setError(result.error ?? 'We could not update your password.');
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordOpen(false);
      setNotice('Password updated securely.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      setError('We could not update your password. Please try again.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignOut = async () => {
    setIsLoading(true);
    try {
      await logout();
      router.replace('/login');
    } finally {
      setIsLoading(false);
      setShowSignOut(false);
    }
  };

  const handleDeleteAccount = async () => {
    setIsLoading(true);
    setDeleteError('');
    try {
      const { error: fnError } = await supabase.functions.invoke('delete-account', { method: 'POST' });
      if (fnError) throw fnError;
      await logout();
      setShowDelete(false);
      router.replace('/login');
    } catch {
      setDeleteError('We couldn’t delete your account. Please try again or contact support.');
    } finally {
      setIsLoading(false);
    }
  };

  const contentMaxWidth = isEmbeddedWeb ? 1120 : 520;
  const cardStyle: ViewStyle = { overflow: 'hidden', borderRadius: 26, borderWidth: 1, borderColor: palette.edge, backgroundColor: palette.surface };

  return (
    <View style={panelStyles.outer}>
      <View style={panelStyles.inner}>
        <SafeAreaView style={{ flex: 1, backgroundColor: palette.ground }} edges={['top']}>

          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <InternalSettingsHeader
              title="My Account"
              description="Manage your profile, primary email, password, and active session."
              isDesktop={isDesktop}
              onBack={goBack}
              rightElement={isDesktop ? (
                <View style={{ height: 30, paddingHorizontal: 11, borderRadius: 15, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: palette.limeWashStrong, borderWidth: 1, borderColor: palette.limeBorder }}>
                  <ShieldCheck size={13} color={palette.limeInk} strokeWidth={2.2} />
                  <Text style={{ color: palette.limeInk, fontWeight: '700', fontSize: 11 }}>Secure</Text>
                </View>
              ) : undefined}
            />

            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ width: '100%', maxWidth: contentMaxWidth, alignSelf: 'center', paddingHorizontal: isEmbeddedWeb ? 24 : 16, paddingTop: isEmbeddedWeb ? 18 : 12, paddingBottom: 140 }}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              showsVerticalScrollIndicator={false}
            >
              <View
                style={{
                  position: 'relative',
                  overflow: 'hidden',
                  minHeight: isDesktop ? 138 : undefined,
                  marginBottom: 20,
                  padding: isDesktop ? 24 : 20,
                  borderRadius: 28,
                  borderWidth: 1,
                  borderColor: palette.edge,
                  backgroundColor: palette.surface,
                  justifyContent: 'center',
                }}
              >
                <View style={{ position: 'absolute', top: 0, left: 28, right: 28, height: 3, borderBottomLeftRadius: 3, borderBottomRightRadius: 3, backgroundColor: palette.lime }} />

                <View style={{ flex: 1, minWidth: 0, justifyContent: 'center' }}>
                  <Text style={{ color: palette.faint, fontWeight: '700', fontSize: 10, letterSpacing: 1.15, textTransform: 'uppercase' }}>Account owner</Text>
                  <Text numberOfLines={1} style={{ color: palette.ink, fontFamily: 'PublicSans_800ExtraBold', fontSize: 28, lineHeight: 34, letterSpacing: -0.8, marginTop: 2 }}>Profile</Text>
                  <Text numberOfLines={2} style={{ color: palette.faint, fontSize: 12, lineHeight: 18, marginTop: 4 }}>{name.trim() || 'Your name'} · {roleLabel} at {businessLabel}</Text>
                </View>
              </View>

              {error || notice ? (
                <View accessibilityRole="alert" style={{ borderRadius: 16, marginBottom: 18, paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: error ? palette.dangerWash : palette.limeWashStrong, borderWidth: 1, borderColor: error ? palette.dangerBorder : palette.limeBorder }}>
                  {error ? <X size={17} color={palette.danger} /> : <Check size={17} color={palette.limeInk} />}
                  <Text style={{ flex: 1, color: error ? palette.danger : palette.limeInk, fontWeight: '500', fontSize: 12, lineHeight: 18 }}>{error || notice}</Text>
                </View>
              ) : null}

              <SectionLabel palette={palette}>Account settings</SectionLabel>
              <View style={[cardStyle, { marginBottom: 26 }]}>
                <AccountField grouped showDivider palette={palette} label="Name" value={name} onChangeText={(value) => { setName(value); clearFeedback(); }} placeholder="Your name" icon={UserIcon} />
                <AccountField grouped showDivider palette={palette} label="Email" value={email} onChangeText={(value) => { setEmail(value); clearFeedback(); }} placeholder="you@company.com" icon={Mail} keyboardType="email-address" help="We’ll send a link to confirm a new email address." />
                <Pressable
                  onPress={() => { setPasswordOpen((value) => !value); clearFeedback(); void Haptics.selectionAsync(); }}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: passwordOpen }}
                  style={({ pressed }) => ({ minHeight: 78, paddingHorizontal: 18, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 14, borderBottomWidth: 1, borderBottomColor: palette.edge, opacity: pressed ? 0.7 : 1, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}) })}
                >
                  <View style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.limeWashStrong }}>
                    <Lock size={18} color={palette.limeInk} strokeWidth={2} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={{ color: palette.ink, fontWeight: '600', fontSize: 14, lineHeight: 18, letterSpacing: 0 }}>Password</Text>
                    <Text style={{ color: palette.faint, fontSize: 10, lineHeight: 15, letterSpacing: 0 }}>Change the password you sign in with</Text>
                  </View>
                  <View style={{ transform: [{ rotate: passwordOpen ? '180deg' : '0deg' }] }}><ChevronDown size={18} color={palette.faint} strokeWidth={2.2} /></View>
                </Pressable>

                {passwordOpen ? (
                  <View style={{ paddingHorizontal: 18, paddingTop: 17, paddingBottom: 18, gap: 13, borderBottomWidth: 1, borderBottomColor: palette.edge }}>
                    <AccountField palette={palette} label="Current password" value={currentPassword} onChangeText={(value) => { setCurrentPassword(value); clearFeedback(); }} placeholder="Enter current password" icon={Lock} secureTextEntry={!showCurrentPassword} trailing={<PasswordEyeToggle visible={showCurrentPassword} onToggle={() => setShowCurrentPassword((value) => !value)} color={palette.faint} />} />
                    <AccountField palette={palette} label="New password" value={newPassword} onChangeText={(value) => { setNewPassword(value); clearFeedback(); }} placeholder="At least 6 characters" icon={Lock} secureTextEntry={!showNewPassword} trailing={<PasswordEyeToggle visible={showNewPassword} onToggle={() => setShowNewPassword((value) => !value)} color={palette.faint} />} />
                    <AccountField palette={palette} label="Confirm new password" value={confirmPassword} onChangeText={(value) => { setConfirmPassword(value); clearFeedback(); }} placeholder="Type it again" icon={Lock} secureTextEntry={!showConfirmPassword} trailing={<PasswordEyeToggle visible={showConfirmPassword} onToggle={() => setShowConfirmPassword((value) => !value)} color={palette.faint} />} />
                    <Pressable onPress={handleUpdatePassword} disabled={isLoading} style={({ pressed }) => ({ height: 48, marginTop: 2, borderRadius: 999, borderWidth: 1, borderColor: palette.lime, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.lime, shadowColor: palette.lime, shadowOpacity: 0.18, shadowRadius: 14, shadowOffset: { width: 0, height: 5 }, opacity: isLoading ? 0.55 : pressed ? 0.72 : 1 })}>
                      {isLoading ? <ActivityIndicator color="#202117" /> : <Text style={{ color: '#202117', fontFamily: 'PublicSans_700Bold', fontWeight: '400', fontSize: innerSettingsFont(15) }}>Update password</Text>}
                    </Pressable>
                  </View>
                ) : null}
                <Pressable onPress={() => setShowSignOut(true)} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 78, paddingHorizontal: 18, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 14, opacity: pressed ? 0.68 : 1, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}) })}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.dangerWash }}><LogOut size={18} color={palette.danger} strokeWidth={2} /></View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ color: palette.danger, fontWeight: '600', fontSize: 14, lineHeight: 18, letterSpacing: 0 }}>Sign out</Text>
                    <Text style={{ color: palette.faint, fontSize: 10, lineHeight: 15, letterSpacing: 0, marginTop: 2 }}>End this session on this device</Text>
                  </View>
                </Pressable>
                <View style={{ height: 1, marginLeft: 72, backgroundColor: palette.edge }} />
                <Pressable onPress={() => { setDeleteConfirmText(''); setDeleteError(''); setShowDelete(true); }} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 78, paddingHorizontal: 18, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 14, opacity: pressed ? 0.68 : 1, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}) })}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.dangerWash }}><Trash2 size={18} color={palette.danger} strokeWidth={2} /></View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ color: palette.danger, fontWeight: '600', fontSize: 14, lineHeight: 18, letterSpacing: 0 }}>Delete account</Text>
                    <Text style={{ color: palette.faint, fontSize: 10, lineHeight: 15, letterSpacing: 0, marginTop: 2 }}>Permanently remove your Fyll login</Text>
                  </View>
                </Pressable>
              </View>

              <PrimaryEmailCard fieldBorderColor={palette.edgeStrong} appearance={isDark ? 'account-dark' : 'account-light'} />
            </ScrollView>

            {profileDirty ? (
              <LinearGradient colors={[palette.topGlowEnd, palette.ground, palette.ground]} locations={[0, 0.35, 1]} pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 28, paddingHorizontal: 16, paddingBottom: 18 }}>
                <Pressable onPress={handleUpdateProfile} disabled={isLoading} style={({ pressed }) => ({ width: '100%', maxWidth: contentMaxWidth - 32, alignSelf: 'center', height: 56, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.lime, shadowColor: palette.lime, shadowOpacity: 0.28, shadowRadius: 24, shadowOffset: { width: 0, height: 8 }, opacity: isLoading ? 0.62 : pressed ? 0.78 : 1 })}>
                  {isLoading ? <ActivityIndicator color="#202117" /> : <Text style={{ color: '#202117', fontFamily: 'PublicSans_700Bold', fontWeight: '400', fontSize: 14 }}>Save changes</Text>}
                </Pressable>
              </LinearGradient>
            ) : null}
          </KeyboardAvoidingView>

          <Modal visible={showSignOut} transparent animationType="fade" onRequestClose={() => setShowSignOut(false)}>
            <Pressable onPress={() => setShowSignOut(false)} style={{ flex: 1, padding: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.overlay }}>
              <Pressable onPress={(event) => event.stopPropagation()} style={{ width: '100%', maxWidth: 390, borderRadius: 26, padding: 22, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.edge, gap: 18 }}>
                <View style={{ gap: 6 }}>
                  <Text style={{ color: palette.ink, fontFamily: 'PublicSans_800ExtraBold', fontSize: 24, letterSpacing: -0.5 }}>Sign out of Fyll?</Text>
                  <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>You’ll need to enter your details again to access {businessLabel}.</Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Pressable onPress={() => setShowSignOut(false)} style={({ pressed }) => ({ flex: 1, height: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: palette.edgeStrong, opacity: pressed ? 0.7 : 1 })}><Text style={{ color: palette.ink, fontFamily: 'PublicSans_700Bold', fontWeight: '400', fontSize: 14 }}>Cancel</Text></Pressable>
                  <Pressable onPress={handleSignOut} disabled={isLoading} style={({ pressed }) => ({ flex: 1, height: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.danger, opacity: isLoading ? 0.6 : pressed ? 0.75 : 1 })}>
                    {isLoading ? <ActivityIndicator color={palette.surface} /> : <Text style={{ color: palette.surface, fontFamily: 'PublicSans_700Bold', fontWeight: '400', fontSize: 14 }}>Sign out</Text>}
                  </Pressable>
                </View>
              </Pressable>
            </Pressable>
          </Modal>

          <Modal visible={showDelete} transparent animationType="fade" onRequestClose={() => setShowDelete(false)}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
              <Pressable onPress={() => { Keyboard.dismiss(); setShowDelete(false); }} style={{ flex: 1, padding: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.overlay }}>
                <Pressable onPress={(event) => { event.stopPropagation(); Keyboard.dismiss(); }} style={{ width: '100%', maxWidth: 390, borderRadius: 26, padding: 22, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.edge, gap: 16 }}>
                  <View style={{ gap: 6 }}>
                    <Text style={{ color: palette.ink, fontFamily: 'PublicSans_800ExtraBold', fontSize: 24, letterSpacing: -0.5 }}>Delete your account?</Text>
                    <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>This permanently deletes your Fyll login and profile. You’ll lose access to {businessLabel}. Business records like orders and products stay with your team. This can’t be undone.</Text>
                  </View>
                  <TextInput
                    value={deleteConfirmText}
                    onChangeText={setDeleteConfirmText}
                    placeholder="Type DELETE to confirm"
                    placeholderTextColor={palette.faint}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    style={{ height: 48, borderRadius: 14, borderWidth: 1, borderColor: palette.edgeStrong, paddingHorizontal: 14, color: palette.ink, fontSize: 15 }}
                  />
                  {deleteError ? <Text style={{ color: palette.danger, fontSize: 13, lineHeight: 18 }}>{deleteError}</Text> : null}
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <Pressable onPress={() => setShowDelete(false)} style={({ pressed }) => ({ flex: 1, height: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: palette.edgeStrong, opacity: pressed ? 0.7 : 1 })}><Text style={{ color: palette.ink, fontFamily: 'PublicSans_700Bold', fontWeight: '400', fontSize: 14 }}>Cancel</Text></Pressable>
                    <Pressable onPress={handleDeleteAccount} disabled={isLoading || deleteConfirmText.trim().toUpperCase() !== 'DELETE'} style={({ pressed }) => ({ flex: 1, height: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.danger, opacity: isLoading || deleteConfirmText.trim().toUpperCase() !== 'DELETE' ? 0.45 : pressed ? 0.75 : 1 })}>
                      {isLoading ? <ActivityIndicator color={palette.surface} /> : <Text style={{ color: palette.surface, fontFamily: 'PublicSans_700Bold', fontWeight: '400', fontSize: 14 }}>Delete</Text>}
                    </Pressable>
                  </View>
                </Pressable>
              </Pressable>
            </KeyboardAvoidingView>
          </Modal>
        </SafeAreaView>
      </View>
    </View>
  );
}
