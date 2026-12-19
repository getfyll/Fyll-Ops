import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { View, Text as NativeText, Modal, Pressable, TextInput, ActivityIndicator, Image, Platform, ScrollView, Share, Linking, useColorScheme, useWindowDimensions, type TextProps, type PressableStateCallbackType } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { useQuery, useMutation } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useFonts, DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, DMSans_700Bold } from '@expo-google-fonts/dm-sans';
import { PublicSans_600SemiBold } from '@expo-google-fonts/public-sans';
import { BricolageGrotesque_600SemiBold } from '@expo-google-fonts/bricolage-grotesque';
import { ArrowRight, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Clock, Copy, Landmark, Lock, Share2, Upload, X } from 'lucide-react-native';
import { getSocialCheckoutPublic, saveSocialCheckoutDetails, submitSocialCheckoutPayment } from '@/lib/supabase/social-checkout-public';
import { queueSocialCheckoutEmail } from '@/lib/supabase/social-checkout-emails';
import { uploadSocialCheckoutProof } from '@/lib/storage-attachments';
import { formatCurrency, type BankAccountSnapshot } from '@/lib/state/fyll-store';
import { SearchClearButton } from '@/components/SearchClearButton';
import { getBankAccountTransferFields } from '@/lib/bank-account-regions';
import { CURRENCIES, getCountry } from '@/lib/locale';
import { splitBillNote } from '@/lib/social-checkout-bill';
import { getPickupStatesForCountry } from '@/lib/pickup-locations';

// Public, unauthenticated bill page: a customer opens it from a link staff shared over
// WhatsApp/Instagram, no Fyll account involved. Reachable at /checkout?code=... or
// /${businessSlug}/bill/${code} (see [businessSlug]/bill/[code].tsx and tracking-url.ts's
// buildSocialCheckoutPath). Both are exempted from the auth redirect in src/app/_layout.tsx.
//
// Styled as Fyll Pay ("fyll | Pay"), the same window Fyll Store checkout uses:
// your details -> bank card + receipt -> "Confirming your payment".
// Phone: one centred column. Web: a compact two-pane dialog on a plain page (single column while confirming).
// The page is Fyll's, not the store's: it always uses Fyll lime, and follows the shopper's Fyll theme.

// Same dark-ink wordmark as Fyll Store's pay modal; tinted light in dark mode.
const FYLL_WORDMARK = require('../../assets/fyllfyll wordmark.png');
const WORDMARK_RATIO = 344 / 195;
// Fyll customer accounts (one account for every Fyll store).
const FYLL_SIGN_UP_URL = 'https://account.fyll.store';

const LIME = '#D5E057';
const LIME_HOVER = '#E1EB6B';
// Text on lime (ticks, "Copied", the pay button) and on the light Copy pills stays this dark in both modes.
const ON_LIME = '#1E1E1E';

const LIGHT = {
  ink: '#1E1E1E', body: '#55564E', label: '#6B6C63',
  panel: '#F8F8F4', side: '#F8F8F4', webMain: '#FFFFFF', surface: '#FFFFFF', dialogEdge: 'transparent',
  hairline: 'rgba(30,30,30,0.08)', softLine: 'rgba(30,30,30,0.06)', strongLine: 'rgba(30,30,30,0.1)',
  chip: '#ECECE5', chipHover: '#E2E2DA', timer: '#EFEFE8', timerInk: '#55564E', lockLine: '#D7D9CF',
  card: '#1E1E1E', cardEdge: 'transparent',
  inputBorder: '#D6D6CC', placeholder: '#A3A39A', focus: '#9AA616', readOnly: '#F1F1EA',
  dashed: 'rgba(30,30,30,0.22)', uploadBg: 'rgba(213,224,87,0.35)', uploadInk: '#1E1E1E',
  receiptEdge: 'rgba(125,138,0,0.5)', removeBg: 'rgba(30,30,30,0.06)', selected: 'rgba(213,224,87,0.28)',
  disabled: '#E6E6DE', disabledInk: '#6B6C63', solid: '#1E1E1E', onSolid: '#FFFFFF',
  spin: '#9AA616', spinTrack: 'rgba(154,166,22,0.18)', ringTrack: 'rgba(213,224,87,0.3)',
  error: '#DC2626', wordmarkTint: '#1E1E1E', iconDisc: '#FFFFFF',
  link: '#5F6A00', noteBg: '#F4F4EF', sideNoteBg: '#EFEFE8', fieldLabel: '#55564E',
  page: '#EEEEE8',
};
type Palette = typeof LIGHT;
const DARK: Palette = {
  ink: '#F4F4EF', body: '#B9BAB0', label: '#A3A49A',
  panel: '#1B1C18', side: '#202119', webMain: '#1B1C18', surface: '#23251F', dialogEdge: 'rgba(255,255,255,0.08)',
  hairline: 'rgba(255,255,255,0.08)', softLine: 'rgba(255,255,255,0.06)', strongLine: 'rgba(255,255,255,0.1)',
  chip: 'rgba(255,255,255,0.08)', chipHover: 'rgba(255,255,255,0.13)', timer: 'rgba(255,255,255,0.08)', timerInk: '#D5D6CC', lockLine: 'rgba(255,255,255,0.18)',
  card: '#2A2C25', cardEdge: 'rgba(255,255,255,0.09)',
  inputBorder: 'rgba(255,255,255,0.16)', placeholder: '#7D7E75', focus: '#D5E057', readOnly: 'rgba(255,255,255,0.04)',
  dashed: 'rgba(255,255,255,0.2)', uploadBg: 'rgba(213,224,87,0.16)', uploadInk: '#D5E057',
  receiptEdge: 'rgba(213,224,87,0.45)', removeBg: 'rgba(255,255,255,0.08)', selected: 'rgba(213,224,87,0.16)',
  disabled: '#2A2B26', disabledInk: '#8C8D84', solid: '#D5E057', onSolid: '#1E1E1E',
  spin: '#D5E057', spinTrack: 'rgba(213,224,87,0.18)', ringTrack: 'rgba(213,224,87,0.16)',
  error: '#F87171', wordmarkTint: '#F4F4EF', iconDisc: '#2A2C25',
  link: '#D5E057', noteBg: 'rgba(255,255,255,0.06)', sideNoteBg: 'rgba(255,255,255,0.06)', fieldLabel: '#B9BAB0',
  page: '#0E0E0D',
};

const PaletteContext = createContext<Palette>(LIGHT);
const FontsContext = createContext<boolean>(false);
// Web (the two-pane dialog) uses slightly smaller fields and a tighter Confirming panel.
const WideContext = createContext<boolean>(false);
const useC = () => useContext(PaletteContext);

// Follows the device's light/dark setting, live. (Fyll Store's `fyll-theme` key isn't a signal here: the
// Store writes "light" on every load even when nobody picked it, and on localhost both apps share storage.)
function useShopperTheme(): 'light' | 'dark' {
  return useColorScheme() === 'dark' ? 'dark' : 'light';
}

const WEB_SYSTEM_FONT = Platform.OS === 'web' ? "system-ui, -apple-system, 'Segoe UI', sans-serif" : undefined;
const DM_FAMILY = { '400': 'DMSans_400Regular', '500': 'DMSans_500Medium', '600': 'DMSans_600SemiBold', '700': 'DMSans_700Bold' } as const;
type Weight = keyof typeof DM_FAMILY;

// Body text: DM Sans.
function T({ w = '400', style, ...props }: TextProps & { w?: Weight }) {
  const fonts = useContext(FontsContext);
  return <NativeText {...props} style={[fonts ? { fontFamily: DM_FAMILY[w], fontWeight: '400' } : { fontFamily: WEB_SYSTEM_FONT, fontWeight: w }, style]} />;
}

// Headings, amounts and figures: Public Sans 600.
function H({ style, ...props }: TextProps) {
  const fonts = useContext(FontsContext);
  return <NativeText {...props} style={[fonts ? { fontFamily: 'PublicSans_600SemiBold', fontWeight: '400' } : { fontFamily: WEB_SYSTEM_FONT, fontWeight: '600' }, style]} />;
}

// Buttons only: Bricolage Grotesque 600.
function B({ style, ...props }: TextProps) {
  const fonts = useContext(FontsContext);
  return <NativeText {...props} style={[fonts ? { fontFamily: 'BricolageGrotesque_600SemiBold', fontWeight: '400' } : { fontFamily: WEB_SYSTEM_FONT, fontWeight: '600' }, style]} />;
}

const WEB_NO_OUTLINE = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;
const FOCUS_RING = Platform.OS === 'web' ? ({ boxShadow: '0 0 0 3px rgba(213,224,87,0.3)' } as object) : null;
const WEB_TRANSITION = Platform.OS === 'web'
  ? ({ transitionProperty: 'background-color, border-color, transform, opacity', transitionDuration: '160ms', transitionTimingFunction: 'ease-out' } as object)
  : null;
const DIALOG_SHADOW = Platform.OS === 'web'
  ? ({ boxShadow: '0 20px 60px rgba(20,20,20,0.10)' } as object)
  : { shadowColor: '#000000', shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.1, shadowRadius: 24, elevation: 8 };

// react-native-web reports mouse hover on Pressable state; native never sets it.
const isHovered = (state: PressableStateCallbackType) => (state as PressableStateCallbackType & { hovered?: boolean }).hovered === true;
const pressFeedback = (state: PressableStateCallbackType) => ({ transform: [{ scale: state.pressed ? 0.98 : 1 }] });

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function spaced(accountNumber: string): string {
  const digits = accountNumber.replace(/\s+/g, '');
  return /^\d{10}$/.test(digits) ? `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}` : accountNumber;
}

// "20h 30m", then "1m 05s" near the end.
function formatTimeLeft(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  return `${seconds}s`;
}

// ---------------------------------------------------------------------------
// Small pieces shared by every screen
// ---------------------------------------------------------------------------

function Wordmark({ height }: { height: number }) {
  const C = useC();
  return <Image source={FYLL_WORDMARK} accessibilityLabel="Fyll" resizeMode="contain" style={{ width: Math.round(height * WORDMARK_RATIO), height, tintColor: C.wordmarkTint }} />;
}

// "fyll | Pay": the Fyll wordmark, a hairline, then "Pay" in grey (the same lockup as fyll | Track).
function Lockup() {
  const C = useC();
  return (
    <View accessibilityRole="header" accessibilityLabel="Fyll Pay" style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
      <Wordmark height={15} />
      <View style={{ width: 1, height: 15, backgroundColor: C.lockLine }} />
      <H style={{ color: C.label, fontSize: 14, letterSpacing: -0.2 }}>Pay</H>
    </View>
  );
}

function SecuredBy({ align = 'center' }: { align?: 'center' | 'flex-start' }) {
  const C = useC();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: align, gap: 6 }}>
      <Lock size={12} color={C.label} strokeWidth={2.4} />
      <T style={{ color: C.label, fontSize: 12 }}>Secured by</T>
      <Wordmark height={11} />
    </View>
  );
}

function StoreLine({ name, logo }: { name: string; logo: string | null }) {
  const C = useC();
  const [failed, setFailed] = useState<boolean>(false);
  useEffect(() => setFailed(false), [logo]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '100%' }}>
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: C.hairline, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
        {logo && !failed ? (
          <Image source={{ uri: logo }} onError={() => setFailed(true)} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
        ) : (
          <T w="600" style={{ color: ON_LIME, fontSize: 11 }}>{name.slice(0, 1).toUpperCase()}</T>
        )}
      </View>
      <T numberOfLines={1} style={{ color: C.label, fontSize: 15, flexShrink: 1 }}>{`Pay ${name}`}</T>
    </View>
  );
}

// "9:56 left to pay". Turns red in the last 2 minutes.
function TimerPill({ label, urgent }: { label: string; urgent: boolean }) {
  const C = useC();
  const ink = urgent ? '#991B1B' : C.timerInk;
  return (
    <View
      accessibilityRole="timer"
      accessibilityLabel={`Link expires in ${label}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 28, paddingHorizontal: 12, borderRadius: 999, backgroundColor: urgent ? '#FEE2E2' : C.timer }}
    >
      <Clock size={12} color={ink} strokeWidth={2.6} />
      <T w="600" style={{ color: ink, fontSize: 12.5, fontVariant: ['tabular-nums'] }}>{`Link expires in ${label}`}</T>
    </View>
  );
}

function CircleButton({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  const C = useC();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={(state) => [{ width: 40, height: 40, borderRadius: 20, backgroundColor: isHovered(state) ? C.chipHover : C.chip, alignItems: 'center', justifyContent: 'center' }, pressFeedback(state), WEB_TRANSITION, WEB_NO_OUTLINE]}
    >
      {children}
    </Pressable>
  );
}

// The lime pay / continue button. Grey and disabled until the step is complete.
function LimeButton({ label, enabled, busy = false, onPress }: { label: string; enabled: boolean; busy?: boolean; onPress: () => void }) {
  const C = useC();
  const lit = enabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !enabled, busy }}
      disabled={!enabled}
      onPress={onPress}
      style={(state) => [
        { height: 56, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: lit ? (enabled && isHovered(state) ? LIME_HOVER : LIME) : C.disabled },
        enabled ? pressFeedback(state) : null,
        WEB_TRANSITION,
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={ON_LIME} /> : null}
      <B style={{ color: lit ? ON_LIME : C.disabledInk, fontSize: 16 }}>{label}</B>
    </Pressable>
  );
}

// Secondary full-width pill: grey ("Share proof of payment") or solid ("Sign up to Fyll").
function PillButton({ label, onPress, tone, icon }: { label: string; onPress: () => void; tone: 'grey' | 'solid'; icon?: React.ReactNode }) {
  const C = useC();
  const bg = tone === 'solid' ? C.solid : C.chip;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={(state) => [
        { height: 56, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: tone === 'grey' && isHovered(state) ? C.chipHover : bg, opacity: tone === 'solid' && isHovered(state) ? 0.92 : 1 },
        pressFeedback(state),
        WEB_TRANSITION,
      ]}
    >
      {icon}
      <B style={{ color: tone === 'solid' ? C.onSolid : C.ink, fontSize: 16 }}>{label}</B>
    </Pressable>
  );
}

function CopyPill({ label, copied, onPress }: { label: string; copied: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Copy ${label.toLowerCase()}`}
      onPress={onPress}
      style={(state) => [
        { height: 36, paddingHorizontal: 15, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0, backgroundColor: copied ? LIME : isHovered(state) ? '#FFFFFF' : '#F4F4EF' },
        pressFeedback(state),
        WEB_TRANSITION,
      ]}
    >
      {copied ? <Check size={13} color={ON_LIME} strokeWidth={3} /> : <Copy size={13} color={ON_LIME} strokeWidth={2.2} />}
      <B style={{ color: ON_LIME, fontSize: 13.5 }}>{copied ? 'Copied' : 'Copy'}</B>
    </Pressable>
  );
}

// The dark bank card: everything to copy into a bank app.
function BankCard({
  amountLabel,
  storeName,
  bankAccount,
  reference,
  copiedKey,
  onCopy,
}: {
  amountLabel: string;
  storeName: string;
  bankAccount: BankAccountSnapshot;
  reference: string;
  copiedKey: string | null;
  onCopy: (key: string, value: string) => void;
}) {
  const C = useC();
  const fields = getBankAccountTransferFields(bankAccount);
  return (
    <View style={{ borderRadius: 22, padding: 18, backgroundColor: C.card, borderWidth: 1, borderColor: C.cardEdge, gap: 14 }}>
      {fields.length > 0 ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <T w="600" numberOfLines={1} style={{ color: '#B9BAB0', fontSize: 12.5, flexShrink: 1 }}>{`Transfer exactly ${amountLabel}`}</T>
            {bankAccount.bankName ? <T w="700" numberOfLines={1} style={{ color: '#F4F4EF', fontSize: 14, flexShrink: 1 }}>{bankAccount.bankName}</T> : null}
          </View>
          {fields.map((field, index) => (
            <View key={field.label} style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 }}>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <T style={{ color: '#9D9E94', fontSize: 12 }}>{field.label}</T>
                <H selectable numberOfLines={1} adjustsFontSizeToFit style={{ color: '#F4F4EF', fontSize: index === 0 ? 27 : 20, lineHeight: index === 0 ? 32 : 25, letterSpacing: 0.5, fontVariant: ['tabular-nums'] }}>
                  {spaced(field.value)}
                </H>
                {index === 0 && bankAccount.accountName ? <T numberOfLines={2} style={{ color: '#B9BAB0', fontSize: 12 }}>{bankAccount.accountName}</T> : null}
              </View>
              <CopyPill label={field.label} copied={copiedKey === field.label} onPress={() => onCopy(field.label, field.value.replace(/\s+/g, ''))} />
            </View>
          ))}
          <View style={{ height: 1, backgroundColor: 'rgba(255,255,255,0.12)' }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T style={{ color: '#9D9E94', fontSize: 12 }}>Add to narration</T>
              <T w="700" selectable numberOfLines={1} style={{ color: '#F4F4EF', fontSize: 17, letterSpacing: 0.4 }}>{reference}</T>
            </View>
            <CopyPill label="Payment reference" copied={copiedKey === 'reference'} onPress={() => onCopy('reference', reference)} />
          </View>
        </>
      ) : (
        <T style={{ color: '#F4F4EF', fontSize: 14, lineHeight: 20 }}>{`${storeName} hasn't added bank details to this link yet. Message them to pay.`}</T>
      )}
    </View>
  );
}

function ReceiptRow({ name, onPick, onRemove }: { name: string | null; onPick: () => void; onRemove: () => void }) {
  const C = useC();
  if (name) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 20, backgroundColor: C.surface, borderWidth: 1.5, borderColor: C.receiptEdge }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: LIME, alignItems: 'center', justifyContent: 'center' }}>
          <Check size={18} color={ON_LIME} strokeWidth={2.6} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <T style={{ color: C.label, fontSize: 12.5 }}>Receipt added</T>
          <T w="600" numberOfLines={1} style={{ color: C.ink, fontSize: 15 }}>{name}</T>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Remove receipt"
          onPress={onRemove}
          hitSlop={6}
          style={(state) => [{ width: 34, height: 34, borderRadius: 17, backgroundColor: isHovered(state) ? C.chipHover : C.removeBg, alignItems: 'center', justifyContent: 'center' }, WEB_TRANSITION]}
        >
          <X size={14} color={C.ink} strokeWidth={2.4} />
        </Pressable>
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Add your payment receipt"
      onPress={onPick}
      style={(state) => [
        { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 20, backgroundColor: C.surface, borderWidth: 1.5, borderStyle: 'dashed', borderColor: isHovered(state) ? C.receiptEdge : C.dashed },
        pressFeedback(state),
        WEB_TRANSITION,
      ]}
    >
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.uploadBg, alignItems: 'center', justifyContent: 'center' }}>
        <Upload size={18} color={C.uploadInk} strokeWidth={2.2} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <T style={{ color: C.label, fontSize: 12.5 }}>Then add your receipt</T>
        <T w="600" style={{ color: C.ink, fontSize: 15 }}>Screenshot or photo</T>
      </View>
      <T w="600" style={{ color: C.label, fontSize: 13 }}>Add</T>
    </Pressable>
  );
}

function PayInput({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  autoComplete,
  multiline,
  hint,
  editable = true,
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'email-address' | 'phone-pad';
  autoComplete?: 'name' | 'tel' | 'email' | 'street-address' | 'postal-code';
  multiline?: boolean;
  hint?: string;
  editable?: boolean;
}) {
  const C = useC();
  const fonts = useContext(FontsContext);
  const wide = useContext(WideContext);
  const [focused, setFocused] = useState<boolean>(false);
  return (
    <View style={{ gap: 5 }}>
      <T w="600" style={{ color: C.fieldLabel, fontSize: 12.5 }}>{label}</T>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={C.placeholder}
        keyboardType={keyboardType ?? 'default'}
        autoComplete={autoComplete}
        editable={editable}
        autoCapitalize={keyboardType === 'email-address' ? 'none' : 'sentences'}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[
          {
            height: multiline ? 92 : wide ? 42 : 44,
            paddingHorizontal: wide ? 13 : 14,
            paddingVertical: multiline ? 12 : 0,
            borderRadius: wide ? 13 : 14,
            borderWidth: 1,
            borderColor: focused ? C.focus : C.inputBorder,
            backgroundColor: editable ? C.surface : C.readOnly,
            color: editable ? C.ink : C.body,
            fontSize: wide ? 15 : 16,
            lineHeight: multiline ? 22 : undefined,
            fontFamily: fonts ? 'DMSans_400Regular' : WEB_SYSTEM_FONT,
          },
          focused ? FOCUS_RING : null,
          WEB_NO_OUTLINE,
        ]}
      />
      {hint ? <T style={{ color: C.label, fontSize: 11.5, lineHeight: 16 }}>{hint}</T> : null}
    </View>
  );
}

/** A ring that turns forever: the "we're working on it" mark on the Confirming screen. */
function SpinningRing({ size, thickness, color, track }: { size: number; thickness: number; color: string; track: string }) {
  const rotation = useSharedValue(0);
  useEffect(() => {
    rotation.value = withRepeat(withTiming(360, { duration: 1100, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(rotation);
  }, [rotation]);
  const spinStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.value}deg` }] }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ width: size, height: size, borderRadius: size / 2, borderWidth: thickness, borderColor: track, borderTopColor: color }, spinStyle]}
    />
  );
}

function ConfirmStep({ state, n, title, detail, first = false }: { state: 'done' | 'working' | 'waiting'; n: number; title: string; detail?: string | null; first?: boolean }) {
  const C = useC();
  const wide = useContext(WideContext);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 14, paddingVertical: wide ? 10 : 13, borderTopWidth: first ? 0 : 1, borderTopColor: C.softLine }}>
      {state === 'done' ? (
        <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: LIME, alignItems: 'center', justifyContent: 'center' }}>
          <Check size={14} color={ON_LIME} strokeWidth={3} />
        </View>
      ) : state === 'working' ? (
        <SpinningRing size={26} thickness={2.5} color={C.spin} track={C.spinTrack} />
      ) : (
        <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: C.timer, alignItems: 'center', justifyContent: 'center' }}>
          <T w="700" style={{ color: C.label, fontSize: 13 }}>{n}</T>
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T w="600" style={{ color: state === 'waiting' ? C.label : C.ink, fontSize: 15 }}>{title}</T>
        {detail ? <T numberOfLines={1} style={{ color: C.label, fontSize: 12.5 }}>{detail}</T> : null}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Layout: the page, a single-column sheet, and the two-pane web dialog
// ---------------------------------------------------------------------------

// A plain warm off-white page (near-black in dark mode), matching Fyll Pay. Phone: the sheet is a
// rounded card filling the screen. Web: the dialog sits in the middle.
function PayFrame({ wide, children }: { wide: boolean; children: React.ReactNode }) {
  const C = useC();
  return (
    <View style={{ flex: 1, backgroundColor: C.page }}>
      <SafeAreaView
        style={wide
          ? { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 24 }
          : { flex: 1, paddingHorizontal: 10, paddingTop: 12, paddingBottom: 10 }}
      >
        {children}
      </SafeAreaView>
    </View>
  );
}

function SingleSheet({ wide, left, children, footer }: { wide: boolean; left?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode }) {
  const C = useC();
  return (
    <View
      accessibilityRole={'dialog' as never}
      accessibilityLabel="Fyll Pay"
      style={[
        wide
          ? { width: '100%', maxWidth: 460, maxHeight: '100%' }
          : { flex: 1, width: '100%', maxWidth: 420, alignSelf: 'center' },
        { borderRadius: wide ? 28 : 30, overflow: 'hidden', backgroundColor: C.panel, borderWidth: 1, borderColor: C.dialogEdge },
        DIALOG_SHADOW,
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: 16, paddingHorizontal: 16 }}>
        <View style={{ width: 40, height: 40 }}>{left}</View>
        <View style={{ flex: 1, alignItems: 'center' }}><Lockup /></View>
        <View style={{ width: 40 }} />
      </View>
      <ScrollView
        style={wide ? { flexShrink: 1 } : { flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6, gap: 14 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
      <View style={{ paddingTop: 12, paddingHorizontal: 16, paddingBottom: 16, gap: 10 }}>
        {footer}
        <SecuredBy />
      </View>
    </View>
  );
}

// Web: one fixed-size dialog for every step, so it never jumps between details, pay and confirming.
function TwoPaneSheet({ side, children, footer }: { side: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode }) {
  const C = useC();
  return (
    <View
      accessibilityRole={'dialog' as never}
      accessibilityLabel="Fyll Pay"
      style={[{ width: '100%', maxWidth: 760, height: 540, maxHeight: '100%', borderRadius: 30, overflow: 'hidden', backgroundColor: C.webMain, borderWidth: 1, borderColor: C.dialogEdge, flexDirection: 'row' }, DIALOG_SHADOW]}
    >
      <ScrollView
        style={{ width: 290, flexGrow: 0, flexShrink: 0, backgroundColor: C.side, borderRightWidth: 1, borderRightColor: C.hairline }}
        contentContainerStyle={{ padding: 24, flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
      >
        {side}
      </ScrollView>
      <ScrollView
        style={{ flex: 1, minWidth: 0 }}
        contentContainerStyle={{ paddingTop: 26, paddingBottom: 26, paddingLeft: 26, paddingRight: 28, gap: 12, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {children}
        {footer ? <View style={{ marginTop: 'auto', paddingTop: 4, gap: 10 }}>{footer}</View> : null}
      </ScrollView>
    </View>
  );
}

// "Your details" on the left, "Step 1 of 3" (or an action) on the right.
function StepHeader({ title, right }: { title: string; right?: React.ReactNode }) {
  const C = useC();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
      <H accessibilityRole="header" style={{ color: C.ink, fontSize: 21, letterSpacing: -0.3, flexShrink: 1 }}>{title}</H>
      {right}
    </View>
  );
}

// The merchant's pasted note, read as a bill: priced lines, the total, then anything else they wrote.
function BillCard({
  lines,
  note,
  totalLabel,
  storeName,
  format,
  compact = false,
}: {
  lines: { qty: number | null; name: string; amount: number }[];
  note: string;
  totalLabel: string;
  storeName: string;
  format: (value: number) => string;
  compact?: boolean;
}) {
  const C = useC();
  const lineSize = compact ? 12.5 : 14.5;
  const rows = (
    <>
      {lines.map((line, index) => (
        <View
          key={`${line.name}-${index}`}
          style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: compact ? 8 : 11, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: C.softLine }}
        >
          <T style={{ flex: 1, color: compact ? C.body : C.ink, fontSize: lineSize, lineHeight: lineSize + 5 }}>{line.qty && line.qty > 1 ? `${line.qty} × ${line.name}` : line.name}</T>
          <T style={{ color: compact ? C.body : C.ink, fontSize: lineSize, fontVariant: ['tabular-nums'] }}>{format(line.amount)}</T>
        </View>
      ))}
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          gap: 10,
          paddingTop: lines.length ? (compact ? 10 : 12) : compact ? 8 : 10,
          paddingBottom: compact ? 0 : 2,
          borderTopWidth: lines.length ? 1 : 0,
          borderTopColor: C.strongLine,
        }}
      >
        <T w="700" style={{ color: C.ink, fontSize: compact ? 13.5 : 15.5 }}>Total</T>
        <T w="700" style={{ color: C.ink, fontSize: compact ? 13.5 : 15.5, fontVariant: ['tabular-nums'] }}>{totalLabel}</T>
      </View>
      {note ? (
        <View style={{ marginTop: 12, paddingVertical: compact ? 9 : 10, paddingHorizontal: compact ? 11 : 12, borderRadius: 12, backgroundColor: compact ? C.sideNoteBg : C.noteBg }}>
          <T style={{ color: C.body, fontSize: compact ? 12 : 13, lineHeight: compact ? 17 : 18 }}>
            <T w="600" style={{ color: C.ink }}>{`Note from ${storeName}: `}</T>
            {note}
          </T>
        </View>
      ) : null}
    </>
  );
  if (compact) {
    return <View style={{ borderTopWidth: 1, borderTopColor: C.hairline }}>{rows}</View>;
  }
  return (
    <View style={{ borderRadius: 20, backgroundColor: C.surface, borderWidth: 1, borderColor: C.hairline, paddingTop: 6, paddingHorizontal: 18, paddingBottom: 14 }}>
      {rows}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Screen
// ---------------------------------------------------------------------------

type SubmittedSnapshot = { amountLabel: string; receiptName: string; atMs: number; proofUrl: string };

export default function PublicSocialCheckoutScreen() {
  const [fontsLoaded, fontError] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
    PublicSans_600SemiBold,
    BricolageGrotesque_600SemiBold,
  });
  // Hold the loading state until the fonts are in, so the page never flashes the browser's
  // default serif. A font error just falls back to system type.
  const fontsSettled = fontsLoaded || fontError != null;
  const palette = useShopperTheme() === 'dark' ? DARK : LIGHT;
  const { width, height: windowHeight } = useWindowDimensions();
  const wide = width >= 768;

  const params = useLocalSearchParams<{ code?: string | string[] }>();
  const code = (typeof params.code === 'string' ? params.code : Array.isArray(params.code) ? params.code[0] : '') ?? '';

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [customerEmail, setCustomerEmail] = useState<string>('');
  const [deliveryAddress, setDeliveryAddress] = useState<string>('');
  const [deliveryState, setDeliveryState] = useState<string>('');
  const [deliveryPostcode, setDeliveryPostcode] = useState<string>('');
  const [stateSearchQuery, setStateSearchQuery] = useState<string>('');
  const [showStatePicker, setShowStatePicker] = useState<boolean>(false);
  // The state list floats in its own layer so the dialog's edge can't cut it off.
  const stateRowRef = useRef<View>(null);
  const [stateAnchor, setStateAnchor] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const openStatePicker = () => {
    const node = stateRowRef.current;
    if (!node) { setShowStatePicker(true); return; }
    node.measureInWindow((x, y, w, h) => { setStateAnchor({ x, y, width: w, height: h }); setShowStatePicker(true); });
  };
  const closeStatePicker = () => { setShowStatePicker(false); setStateSearchQuery(''); };
  // Details already saved on this link (the customer came back): shown as a short summary until they change them.
  const [hasSavedDetails, setHasSavedDetails] = useState<boolean>(false);
  const [editingDetails, setEditingDetails] = useState<boolean>(false);
  const [proofUri, setProofUri] = useState<string | null>(null);
  const [proofName, setProofName] = useState<string>('');
  const [payError, setPayError] = useState<string | null>(null);
  // Frozen at submit time so the Confirming screen never re-derives what was paid.
  const [submitted, setSubmitted] = useState<SubmittedSnapshot | null>(null);
  const [proofShareCopied, setProofShareCopied] = useState<boolean>(false);
  // Phone: the bill, your details, then pay. Web shows the bill on the left all along, so it starts at details.
  const [step, setStep] = useState<'bill' | 'details' | 'pay'>('bill');
  const prefilledRef = useRef(false);
  const [nowMs, setNowMs] = useState<number>(Date.now());

  const draftQuery = useQuery({
    queryKey: ['social-checkout-public', code],
    queryFn: () => getSocialCheckoutPublic(code),
    enabled: code.trim().length > 0,
    // While the seller is checking the transfer, keep the Confirming screen live.
    refetchInterval: (query) => (query.state.data?.status === 'payment_submitted' ? 15000 : false),
  });
  const draftData = draftQuery.data;
  const refetchDraft = draftQuery.refetch;
  const deliveryCountry = getCountry(draftData?.country ?? 'NG');
  const deliveryStates = getPickupStatesForCountry(deliveryCountry.name);
  const filteredStates = deliveryStates.filter((state) => state.toLowerCase().includes(stateSearchQuery.trim().toLowerCase()));

  useEffect(() => {
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => () => {
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
  }, []);

  useEffect(() => {
    const expiresAtMs = draftData?.expiresAt ? Date.parse(draftData.expiresAt) : Number.NaN;
    if (draftData?.status === 'awaiting_payment' && Number.isFinite(expiresAtMs) && expiresAtMs <= nowMs) {
      refetchDraft();
    }
  }, [draftData?.expiresAt, draftData?.status, nowMs, refetchDraft]);

  // Someone who already gave their details (came back to the link) sees them as a summary instead of a blank form.
  useEffect(() => {
    if (prefilledRef.current || !draftData || draftData.status !== 'awaiting_payment') return;
    prefilledRef.current = true;
    const name = draftData.customerName?.trim() ?? '';
    const phone = draftData.customerPhone?.trim() ?? '';
    const email = draftData.customerEmail?.trim() ?? '';
    const address = draftData.deliveryAddress?.trim() ?? '';
    const stateValue = draftData.deliveryState?.trim() ?? '';
    const postcode = draftData.deliveryPostcode?.trim() ?? '';
    if (name) setCustomerName(name);
    if (phone) setCustomerPhone(phone);
    if (email) setCustomerEmail(email);
    if (address) setDeliveryAddress(address);
    if (stateValue) setDeliveryState(stateValue);
    if (postcode) setDeliveryPostcode(postcode);
    if (name.length > 1 && phone.length >= 7 && EMAIL_PATTERN.test(email) && address.length > 4 && stateValue) {
      setHasSavedDetails(true);
    }
  }, [draftData]);

  const saveDetailsMutation = useMutation({
    mutationFn: async () => {
      const result = await saveSocialCheckoutDetails({
        code,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim(),
        deliveryAddress: deliveryAddress.trim(),
        deliveryState,
        deliveryPostcode: deliveryPostcode.trim(),
      });
      if (!result.ok) throw new Error(result.error ?? 'save_failed');
    },
    onSuccess: () => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setStep('pay');
    },
    onError: (error: Error) => {
      if (error.message === 'expired') {
        void refetchDraft();
        return;
      }
      // Saving ahead of payment is a bonus: never block the customer from paying because of it.
      // The full details are sent again with the receipt.
      setStep('pay');
    },
  });

  const submitMutation = useMutation({
    mutationFn: async () => {
      if (!proofUri) throw new Error('missing_proof');
      const upload = await uploadSocialCheckoutProof({ code, uri: proofUri, fileName: 'proof.jpg' });
      const result = await submitSocialCheckoutPayment({
        code,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim(),
        deliveryAddress: deliveryAddress.trim(),
        deliveryState,
        deliveryPostcode: deliveryPostcode.trim(),
        proofImageUrl: upload.publicUrl,
      });
      if (!result.ok) throw new Error(result.error ?? 'submit_failed');
      queueSocialCheckoutEmail({
        type: 'payment_submitted',
        businessId: draftData?.businessId,
        checkoutCode: code,
      });
      return upload.publicUrl;
    },
    onSuccess: (publicUrl: string) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setSubmitted({
        amountLabel: draftData ? formatCurrency(draftData.amount, draftData.currency) : '',
        receiptName: proofName || 'Receipt',
        atMs: Date.now(),
        proofUrl: publicUrl,
      });
      setPayError(null);
      void refetchDraft();
    },
    onError: (error: Error) => {
      if (error.message === 'expired') {
        void refetchDraft();
        return;
      }
      setPayError('We could not send your receipt. Check your connection and try again.');
    },
  });

  const handleCopy = async (key: string, value: string) => {
    await Clipboard.setStringAsync(value);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setCopiedKey(key);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopiedKey(null), 1500);
  };

  const handlePickProof = async () => {
    setPayError(null);
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissionResult.granted) {
        setPayError('Allow access to your photos to add your receipt.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
      if (!result.canceled && result.assets[0]) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        setProofUri(result.assets[0].uri);
        setProofName(result.assets[0].fileName ?? 'Receipt photo');
      }
    } catch {
      setPayError('Could not open your photos. Please try again.');
    }
  };

  const areDetailsValid =
    customerName.trim().length > 1 &&
    customerPhone.trim().length >= 7 &&
    EMAIL_PATTERN.test(customerEmail.trim()) &&
    deliveryAddress.trim().length > 4 &&
    deliveryState.trim().length > 0;

  const withTheme = (node: React.ReactNode) => (
    <PaletteContext.Provider value={palette}>
      <FontsContext.Provider value={fontsLoaded}>
        <WideContext.Provider value={wide}>{node}</WideContext.Provider>
      </FontsContext.Provider>
    </PaletteContext.Provider>
  );
  const C = palette;

  // A plain message in the Fyll Pay sheet: missing / not found / expired / cancelled / rejected.
  const renderMessage = ({ tone, icon: Icon, title, body, aside }: { tone: 'red' | 'amber'; icon: typeof Clock; title: string; body: string; aside?: string }) =>
    withTheme(
      <PayFrame wide={wide}>
        <SingleSheet wide={wide}>
          <View style={{ alignItems: 'center', gap: 12, paddingTop: wide ? 18 : 40, paddingHorizontal: 8 }}>
            <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: tone === 'red' ? '#FEE2E2' : '#FEF3C7', alignItems: 'center', justifyContent: 'center' }}>
              <Icon size={34} color={tone === 'red' ? '#B91C1C' : '#B45309'} strokeWidth={2.2} />
            </View>
            <H accessibilityRole="header" style={{ color: C.ink, fontSize: 24, lineHeight: 29, letterSpacing: -0.5, marginTop: 6, textAlign: 'center' }}>{title}</H>
            <T style={{ color: C.body, fontSize: 15, lineHeight: 22, textAlign: 'center', maxWidth: 360 }}>{body}</T>
            {aside ? (
              <View style={{ padding: 14, borderRadius: 16, backgroundColor: C.surface, borderWidth: 1, borderColor: C.hairline, marginTop: 4, width: '100%' }}>
                <T style={{ color: C.body, fontSize: 13.5, lineHeight: 20, textAlign: 'center' }}>{aside}</T>
              </View>
            ) : null}
          </View>
        </SingleSheet>
      </PayFrame>,
    );

  if (!fontsSettled || draftQuery.isLoading) {
    return withTheme(
      <PayFrame wide={wide}>
        <SingleSheet wide={wide}>
          <View style={{ minHeight: wide ? 260 : 360, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={C.spin} />
          </View>
        </SingleSheet>
      </PayFrame>,
    );
  }

  if (!code.trim()) {
    return renderMessage({ tone: 'red', icon: CircleAlert, title: 'Missing payment link code', body: 'Open the full link the seller sent you, or ask them to send it again.' });
  }

  const draft = draftQuery.data;
  if (draftQuery.isError || !draft) {
    return renderMessage({ tone: 'red', icon: CircleAlert, title: "We couldn't find that payment link", body: 'Double check the link, or ask the seller to send a new one.' });
  }

  const storeName = draft.businessName;
  const formatMoney = (value: number) => formatCurrency(value, draft.currency);
  const amountLabel = formatMoney(draft.amount);
  const bill = splitBillNote(draft.billNote, CURRENCIES[draft.currency]?.symbol ?? '');
  const expiresAtMs = draft.expiresAt ? Date.parse(draft.expiresAt) : Number.NaN;
  const msLeft = Number.isFinite(expiresAtMs) ? Math.max(0, expiresAtMs - nowMs) : 24 * 60 * 60 * 1000;
  const isExpiredByTime = Number.isFinite(expiresAtMs) && msLeft <= 0;
  const timeLabel = formatTimeLeft(msLeft);
  const urgent = msLeft <= 120_000;

  const showConfirming = !!submitted || draft.status === 'payment_submitted' || draft.status === 'verified';

  if (!showConfirming) {
    if (draft.status === 'expired' || (draft.status === 'awaiting_payment' && isExpiredByTime)) {
      return renderMessage({
        tone: 'red',
        icon: Clock,
        title: 'This payment link has expired',
        body: 'For your security, links only stay active for 24 hours. Ask the seller to send you a new one, and please don’t send a transfer for this link.',
        aside: `Already paid? Message ${storeName} and share your receipt so they can match it to your order.`,
      });
    }
    if (draft.status === 'rejected') {
      return renderMessage({ tone: 'red', icon: CircleAlert, title: 'Payment proof was rejected', body: 'Please contact the seller so they can confirm the payment details or send you a new link.' });
    }
    if (draft.status === 'cancelled') {
      return renderMessage({ tone: 'amber', icon: CircleAlert, title: 'This payment link was cancelled', body: 'Ask the seller to send you a new payment link.' });
    }
  }

  // Web's left pane: who, how much, the bill. The same on every step.
  const webSide = (
    <>
      <Lockup />
      <View style={{ marginTop: 32, gap: 4 }}>
        <StoreLine name={storeName} logo={draft.businessLogo} />
        <H adjustsFontSizeToFit numberOfLines={1} style={{ color: C.ink, fontSize: 40, lineHeight: 46, letterSpacing: -1 }}>{amountLabel}</H>
        {showConfirming ? null : <View style={{ alignSelf: 'flex-start', marginTop: 6 }}><TimerPill label={timeLabel} urgent={urgent} /></View>}
      </View>
      <View style={{ marginTop: 24 }}>
        <BillCard compact lines={bill.lines} note={bill.note} totalLabel={amountLabel} storeName={storeName} format={formatMoney} />
      </View>
      <View style={{ marginTop: 'auto', paddingTop: 24 }}>
        <SecuredBy align="flex-start" />
      </View>
    </>
  );
  const stepLabel = (text: string) => <T style={{ color: C.label, fontSize: 12.5 }}>{text}</T>;

  // ---- After "I've sent it": confirming, then confirmed ----
  if (showConfirming) {
    const confirmed = draft.status === 'verified';
    const paidLabel = submitted?.amountLabel || amountLabel;
    const firstName = (customerName.trim() || draft.customerName?.trim() || '').split(/\s+/)[0] ?? '';
    const receiptDetail = submitted
      ? [submitted.receiptName, new Date(submitted.atMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })].filter(Boolean).join(' · ')
      : `Sent to ${storeName}`;

    // Orders come from WhatsApp/Instagram chats, so the most useful next step is sending the receipt back
    // into that chat. Web shares the photo itself when the browser allows it; otherwise the details are copied.
    const handleShareProof = async () => {
      const pageUrl = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : '';
      const message = [
        `Hi ${storeName}, I've paid for my order.`,
        `Amount: ${paidLabel}`,
        `Reference: ${code}`,
        submitted?.proofUrl ? `Receipt: ${submitted.proofUrl}` : pageUrl ? `Payment page: ${pageUrl}` : '',
      ].filter(Boolean).join('\n');

      if (Platform.OS !== 'web') {
        try {
          await Share.share({ message });
        } catch {
          // user cancelled — nothing to do
        }
        return;
      }

      const webNavigator = typeof navigator !== 'undefined' ? navigator : undefined;
      if (webNavigator?.share) {
        try {
          let files: File[] | undefined;
          if (proofUri) {
            const blob = await fetch(proofUri).then((response) => response.blob()).catch(() => null);
            const file = blob ? new File([blob], proofName || 'proof-of-payment.jpg', { type: blob.type || 'image/jpeg' }) : null;
            if (file && webNavigator.canShare?.({ files: [file] })) files = [file];
          }
          await webNavigator.share(files ? { text: message, files } : { text: message });
          return;
        } catch (error) {
          if ((error as Error)?.name === 'AbortError') return;
        }
      }

      await Clipboard.setStringAsync(message);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setProofShareCopied(true);
      setTimeout(() => setProofShareCopied(false), 2400);
    };

    const ring = wide ? 88 : 120;
    const confirmBody = (
      <View style={{ alignItems: 'center', paddingTop: wide ? 4 : 30 }}>
        <View style={{ width: ring, height: ring, alignItems: 'center', justifyContent: 'center' }}>
          {confirmed ? (
            <View style={[{ width: ring - 12, height: ring - 12, borderRadius: (ring - 12) / 2, backgroundColor: LIME, alignItems: 'center', justifyContent: 'center' }, Platform.OS === 'web' ? ({ boxShadow: '0 0 0 12px rgba(213,224,87,0.25)' } as object) : null]}>
              <Check size={wide ? 36 : 48} color={ON_LIME} strokeWidth={2.8} />
            </View>
          ) : (
            <>
              <View style={{ position: 'absolute', top: 0, left: 0 }}>
                <SpinningRing size={ring} thickness={wide ? 5 : 6} color={C.spin} track={C.ringTrack} />
              </View>
              <View style={{ width: ring - 24, height: ring - 24, borderRadius: (ring - 24) / 2, backgroundColor: C.iconDisc, alignItems: 'center', justifyContent: 'center' }}>
                <Landmark size={wide ? 30 : 40} color={C.ink} strokeWidth={1.8} />
              </View>
            </>
          )}
        </View>
        <H accessibilityRole="header" style={{ color: C.ink, fontSize: wide ? 22 : 28, lineHeight: wide ? 27 : 33, letterSpacing: -0.5, marginTop: wide ? 16 : 26, textAlign: 'center' }}>
          {confirmed ? 'Payment confirmed' : 'Confirming your payment'}
        </H>
        <T style={{ color: C.body, fontSize: wide ? 14 : 15, lineHeight: wide ? 20 : 22, marginTop: 6, textAlign: 'center', maxWidth: 340 }}>
          {confirmed
            ? `${storeName} has confirmed your ${paidLabel} and is preparing your order. We've emailed you the details.`
            : `${storeName} is checking your ${paidLabel}. This usually takes a few minutes.`}
        </T>
        <View style={{ width: '100%', marginTop: wide ? 16 : 24, borderRadius: 22, backgroundColor: C.surface, borderWidth: 1, borderColor: C.hairline, paddingHorizontal: 18, paddingVertical: 2 }}>
          <ConfirmStep state="done" n={1} title="Receipt received" detail={receiptDetail} first />
          <ConfirmStep
            state={confirmed ? 'done' : 'working'}
            n={2}
            title={confirmed ? 'Payment checked' : 'Checking payment'}
            detail={`Matching ${paidLabel}${firstName ? ` from ${firstName}` : ''}`}
          />
          <ConfirmStep state={confirmed ? 'done' : 'waiting'} n={3} title="Order confirmed" detail={confirmed ? `Reference ${code}` : null} />
        </View>
      </View>
    );
    const confirmFooter = confirmed ? (
      <PillButton
        tone="solid"
        label="Sign up to Fyll"
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          void Linking.openURL(FYLL_SIGN_UP_URL);
        }}
      />
    ) : (
      <>
        <T style={{ color: C.body, fontSize: 13, lineHeight: 18, textAlign: 'center' }}>You can close this. We'll email you once it's confirmed.</T>
        <PillButton
          tone="grey"
          label={proofShareCopied ? 'Copied, paste it in your chat' : 'Share proof of payment'}
          icon={proofShareCopied ? <Check size={16} color={C.ink} strokeWidth={2.6} /> : <Share2 size={16} color={C.ink} strokeWidth={2.2} />}
          onPress={handleShareProof}
        />
      </>
    );

    return withTheme(
      <PayFrame wide={wide}>
        {wide ? (
          <TwoPaneSheet side={webSide} footer={confirmFooter}>{confirmBody}</TwoPaneSheet>
        ) : (
          <SingleSheet wide={false} footer={confirmFooter}>{confirmBody}</SingleSheet>
        )}
      </PayFrame>,
    );
  }

  // ---- The bill, your details, then pay ----

  const hasProof = !!proofUri;
  const canSubmit = hasProof && !submitMutation.isPending;
  const detailsStep = step === 'bill' && wide ? 'details' : step;
  const showSavedSummary = hasSavedDetails && !editingDetails;

  const PICKER_HEIGHT = 260;
  const openUp = stateAnchor ? stateAnchor.y + stateAnchor.height + 6 + PICKER_HEIGHT > windowHeight - 12 && stateAnchor.y - 6 - PICKER_HEIGHT > 12 : false;
  const statePicker = showStatePicker ? (
    <Modal transparent visible animationType="none" onRequestClose={closeStatePicker}>
    <Pressable accessibilityLabel="Close state list" onPress={closeStatePicker} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
    <View style={[
      { position: 'absolute', borderRadius: 16, padding: 8, backgroundColor: C.surface, borderWidth: 1, borderColor: C.inputBorder, maxHeight: PICKER_HEIGHT, boxShadow: '0 12px 32px rgba(0,0,0,0.16)' } as object,
      stateAnchor
        ? { left: stateAnchor.x, width: stateAnchor.width, ...(openUp ? { bottom: windowHeight - stateAnchor.y + 6 } : { top: stateAnchor.y + stateAnchor.height + 6 }) }
        : { left: 20, right: 20, top: 120 },
    ]}>
      <View style={{ height: 40, borderRadius: 12, paddingHorizontal: 12, marginBottom: 6, flexDirection: 'row', alignItems: 'center', backgroundColor: C.timer }}>
        <TextInput
          value={stateSearchQuery}
          onChangeText={setStateSearchQuery}
          placeholder="Search state"
          placeholderTextColor={C.placeholder}
          autoFocus
          style={[{ flex: 1, color: C.ink, fontSize: 15, fontFamily: fontsLoaded ? 'DMSans_400Regular' : WEB_SYSTEM_FONT }, WEB_NO_OUTLINE]}
        />
        <SearchClearButton visible={Boolean(stateSearchQuery.trim())} onPress={() => setStateSearchQuery('')} color={C.label} backgroundColor={C.chip} />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} nestedScrollEnabled keyboardShouldPersistTaps="handled">
        {filteredStates.map((state) => (
          <Pressable
            key={state}
            onPress={() => { setDeliveryState(state); closeStatePicker(); }}
            style={(pressState) => ({ paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: state === deliveryState ? C.selected : pressState.pressed || isHovered(pressState) ? C.removeBg : 'transparent' })}
          >
            <T w={state === deliveryState ? '600' : '400'} style={{ color: C.ink, fontSize: 15 }}>{state}</T>
          </Pressable>
        ))}
        {filteredStates.length === 0 ? <T style={{ color: C.label, fontSize: 14, paddingHorizontal: 12, paddingVertical: 14 }}>No state found</T> : null}
      </ScrollView>
    </View>
    </Modal>
  ) : null;

  const stateField = deliveryStates.length > 0 ? (
    <View style={{ gap: 5 }}>
      <T w="600" style={{ color: C.fieldLabel, fontSize: 12.5 }}>State</T>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Select your state in ${deliveryCountry.name}`}
        onPress={() => { if (showStatePicker) closeStatePicker(); else openStatePicker(); }}
        style={(state) => [
          { height: wide ? 42 : 44, borderRadius: wide ? 13 : 14, borderWidth: 1, borderColor: showStatePicker ? C.focus : isHovered(state) ? C.label : C.inputBorder, backgroundColor: C.surface, paddingLeft: 12, paddingRight: 10, flexDirection: 'row', alignItems: 'center', gap: 6 },
          showStatePicker ? FOCUS_RING : null,
          WEB_TRANSITION,
        ]}
      >
        <T numberOfLines={1} style={{ flex: 1, color: deliveryState ? C.ink : C.label, fontSize: wide ? 15 : 16 }}>{deliveryState || 'Select state'}</T>
        <ChevronDown size={16} color={C.label} strokeWidth={2.2} />
      </Pressable>
    </View>
  ) : (
    <PayInput label="State / region" value={deliveryState} onChangeText={setDeliveryState} placeholder="State or region" />
  );

  const pair = (left: React.ReactNode, right: React.ReactNode) => (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <View style={{ flex: 1, minWidth: 0 }}>{left}</View>
      <View style={{ flex: 1, minWidth: 0 }}>{right}</View>
    </View>
  );
  const nameInput = <PayInput label="Full name" value={customerName} onChangeText={setCustomerName} placeholder="Your full name" autoComplete="name" />;
  const phoneInput = <PayInput label="Phone number" value={customerPhone} onChangeText={setCustomerPhone} placeholder="080…" keyboardType="phone-pad" autoComplete="tel" />;
  const detailsForm = (
    <View style={{ gap: wide ? 10 : 14 }}>
      {wide ? pair(nameInput, phoneInput) : <>{nameInput}{phoneInput}</>}
      <PayInput
        label="Email"
        value={customerEmail}
        onChangeText={setCustomerEmail}
        placeholder="you@email.com"
        keyboardType="email-address"
        autoComplete="email"
        hint={wide ? undefined : 'For your confirmation and payment updates.'}
      />
      <PayInput label="Delivery address" value={deliveryAddress} onChangeText={setDeliveryAddress} placeholder="House number, street, area" autoComplete="street-address" />
      <View ref={stateRowRef} collapsable={false}>
        {pair(stateField, <PayInput label="Postcode" value={deliveryPostcode} onChangeText={setDeliveryPostcode} placeholder="Optional" autoComplete="postal-code" />)}
      </View>
      {statePicker}
    </View>
  );

  // Web keeps label and value on one line (the dialog has a fixed height); phones stack them so nothing is squeezed.
  const summaryRow = (label: string, value: string, first = false) => (
    wide ? (
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 10, paddingHorizontal: 14, borderTopWidth: first ? 0 : 1, borderTopColor: C.hairline }}>
        <T style={{ color: C.label, fontSize: 12, flexShrink: 0 }}>{label}</T>
        <T w="600" style={{ color: C.ink, fontSize: 12, textAlign: 'right', flexShrink: 1 }}>{value}</T>
      </View>
    ) : (
      <View style={{ gap: 3, paddingVertical: 14, paddingHorizontal: 18, borderTopWidth: first ? 0 : 1, borderTopColor: C.softLine }}>
        <T style={{ color: C.label, fontSize: 12.5 }}>{label}</T>
        <T w="500" style={{ color: C.ink, fontSize: 15.5, lineHeight: 21 }}>{value}</T>
      </View>
    )
  );
  const clearDetails = () => {
    setCustomerName('');
    setCustomerPhone('');
    setCustomerEmail('');
    setDeliveryAddress('');
    setDeliveryState('');
    setDeliveryPostcode('');
    setEditingDetails(true);
  };
  const savedSummary = (
    <View style={{ gap: wide ? 14 : 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: wide ? 'flex-start' : 'center', paddingVertical: wide ? 0 : 7, paddingHorizontal: wide ? 0 : 12, borderRadius: 999, backgroundColor: wide ? 'transparent' : C.selected }}>
        <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: LIME, alignItems: 'center', justifyContent: 'center' }}>
          <Check size={11} color={ON_LIME} strokeWidth={3} />
        </View>
        <T w={wide ? '400' : '500'} style={{ color: wide ? C.fieldLabel : C.ink, fontSize: 13 }}>{wide ? 'Saved from your last visit to this link' : 'Saved from your last visit'}</T>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Change your details"
        onPress={() => setEditingDetails(true)}
        style={(state) => [{ borderRadius: wide ? 20 : 22, overflow: 'hidden', backgroundColor: C.surface, borderWidth: 1, borderColor: isHovered(state) ? C.receiptEdge : C.hairline }, WEB_TRANSITION, WEB_NO_OUTLINE]}
      >
        {summaryRow('Name', customerName.trim(), true)}
        {summaryRow('Phone', customerPhone.trim())}
        {summaryRow('Email', customerEmail.trim())}
        {summaryRow('Deliver to', [deliveryAddress.trim(), deliveryState.trim()].filter(Boolean).join(', '))}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: wide ? 10 : 15, borderTopWidth: 1, borderTopColor: wide ? C.hairline : C.softLine }}>
          <T w="600" style={{ color: C.link, fontSize: wide ? 12 : 14 }}>Change details</T>
          <ChevronRight size={wide ? 13 : 15} color={C.link} strokeWidth={2.4} />
        </View>
      </Pressable>
      <T style={{ color: C.label, fontSize: wide ? 12.5 : 13.5, lineHeight: 20, textAlign: 'center' }}>
        {'Not you? '}
        <T w="600" accessibilityRole="button" onPress={clearDetails} style={{ color: C.ink, textDecorationLine: 'underline' }}>
          Use different details
        </T>
      </T>
    </View>
  );
  const detailsBody = showSavedSummary ? savedSummary : detailsForm;
  const continueToPay = (
    <LimeButton
      label={saveDetailsMutation.isPending ? 'Saving…' : 'Continue to pay'}
      enabled={areDetailsValid && !saveDetailsMutation.isPending}
      busy={saveDetailsMutation.isPending}
      onPress={() => saveDetailsMutation.mutate()}
    />
  );

  const bankCard = (
    <BankCard amountLabel={amountLabel} storeName={storeName} bankAccount={draft.bankAccount} reference={code} copiedKey={copiedKey} onCopy={handleCopy} />
  );
  const receiptRow = (
    <ReceiptRow
      name={hasProof ? proofName || 'Receipt photo' : null}
      onPick={handlePickProof}
      onRemove={() => { setProofUri(null); setProofName(''); }}
    />
  );
  const errorText = payError ? <T w="500" style={{ color: C.error, fontSize: 13, textAlign: 'center' }}>{payError}</T> : null;
  // The reassurance line sits directly above the button.
  const payFooter = (
    <>
      <T style={{ color: C.label, fontSize: 12, lineHeight: 17, textAlign: 'center' }}>
        {hasProof ? `${storeName} checks your receipt, then confirms your order.` : 'Your order is processed once your receipt is in.'}
      </T>
      <LimeButton
        label={submitMutation.isPending ? 'Sending…' : hasProof ? `I've sent ${amountLabel}` : 'Add your receipt to continue'}
        enabled={canSubmit}
        busy={submitMutation.isPending}
        onPress={() => submitMutation.mutate()}
      />
    </>
  );

  // ---- Web: one fixed-size two-pane dialog ----
  if (wide) {
    return withTheme(
      <PayFrame wide>
        {detailsStep === 'details' ? (
          <TwoPaneSheet side={webSide} footer={continueToPay}>
            <StepHeader title="Your details" right={stepLabel('Step 1 of 3')} />
            {detailsBody}
          </TwoPaneSheet>
        ) : (
          <TwoPaneSheet side={webSide} footer={payFooter}>
            <StepHeader
              title="Pay by bank transfer"
              right={(
                <Pressable accessibilityRole="button" accessibilityLabel="Edit your details" onPress={() => setStep('details')} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                  <ChevronLeft size={13} color={C.label} strokeWidth={2.4} />
                  <T w="600" style={{ color: C.label, fontSize: 12.5 }}>Your details</T>
                  <T style={{ color: C.label, fontSize: 12.5 }}> · Step 2 of 3</T>
                </Pressable>
              )}
            />
            <T style={{ color: C.body, fontSize: 14, lineHeight: 20, marginTop: -6 }}>{`Send ${amountLabel} from your bank app, then add your receipt.`}</T>
            {bankCard}
            {receiptRow}
            {errorText}
          </TwoPaneSheet>
        )}
      </PayFrame>,
    );
  }

  // ---- Phone ----
  const backButton = (onPress: () => void, label: string) => (
    <CircleButton label={label} onPress={onPress}>
      <ChevronLeft size={18} color={C.ink} strokeWidth={2.4} />
    </CircleButton>
  );

  if (detailsStep === 'bill') {
    return withTheme(
      <PayFrame wide={false}>
        <SingleSheet
          wide={false}
          footer={(
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Continue to pay"
              onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setStep('details'); }}
              style={(state) => [{ height: 56, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: isHovered(state) ? LIME_HOVER : LIME }, pressFeedback(state), WEB_TRANSITION]}
            >
              <B style={{ color: ON_LIME, fontSize: 16.5 }}>Continue to pay</B>
              <ArrowRight size={16} color={ON_LIME} strokeWidth={2.4} />
            </Pressable>
          )}
        >
          <View style={{ alignItems: 'center', gap: 2, paddingTop: 6 }}>
            <StoreLine name={storeName} logo={draft.businessLogo} />
            <H adjustsFontSizeToFit numberOfLines={1} style={{ color: C.ink, fontSize: 44, lineHeight: 50, letterSpacing: -1, textAlign: 'center' }}>{amountLabel}</H>
            <View style={{ marginTop: 4 }}><TimerPill label={timeLabel} urgent={urgent} /></View>
          </View>
          <View style={{ marginTop: 4 }}>
            <BillCard lines={bill.lines} note={bill.note} totalLabel={amountLabel} storeName={storeName} format={formatMoney} />
          </View>
          <T style={{ color: C.label, fontSize: 12.5, textAlign: 'center' }}>{`Order ${code}`}</T>
        </SingleSheet>
      </PayFrame>,
    );
  }

  if (detailsStep === 'details') {
    return withTheme(
      <PayFrame wide={false}>
        <SingleSheet wide={false} left={backButton(() => setStep('bill'), 'Back to the bill')} footer={continueToPay}>
          <View style={{ gap: 4, paddingTop: 10, paddingBottom: 8 }}>
            <T style={{ color: C.label, fontSize: 13 }}>{`Step 1 of 3 · ${amountLabel}`}</T>
            <H accessibilityRole="header" style={{ color: C.ink, fontSize: 28, lineHeight: 33, letterSpacing: -0.6 }}>Your details</H>
          </View>
          {detailsBody}
        </SingleSheet>
      </PayFrame>,
    );
  }

  return withTheme(
    <PayFrame wide={false}>
      <SingleSheet wide={false} left={backButton(() => setStep('details'), 'Back to your details')} footer={payFooter}>
        <View style={{ alignItems: 'center', gap: 2 }}>
          <StoreLine name={storeName} logo={draft.businessLogo} />
          <H adjustsFontSizeToFit numberOfLines={1} style={{ color: C.ink, fontSize: 44, lineHeight: 50, letterSpacing: -1, textAlign: 'center' }}>{amountLabel}</H>
        </View>
        {bankCard}
        {receiptRow}
        {errorText}
      </SingleSheet>
    </PayFrame>,
  );
}
