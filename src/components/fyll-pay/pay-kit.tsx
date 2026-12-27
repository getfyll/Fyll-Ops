import React, { createContext, useContext, useEffect, useState } from 'react';
import { View, Text as NativeText, Pressable, TextInput, ActivityIndicator, Image, Platform, ScrollView, useColorScheme, useWindowDimensions, type TextProps, type PressableStateCallbackType } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useFonts, PublicSans_400Regular, PublicSans_500Medium, PublicSans_600SemiBold } from '@expo-google-fonts/public-sans';
import { BricolageGrotesque_600SemiBold } from '@expo-google-fonts/bricolage-grotesque';
import { Check, Clock, Copy, Lock, Upload, X } from 'lucide-react-native';
import { type BankAccountSnapshot } from '@/lib/state/fyll-store';
import { getBankAccountTransferFields } from '@/lib/bank-account-regions';

// The Fyll Pay kit: every piece a customer payment page is made of (the "fyll | Pay" frame, the two-pane web
// dialog, the dark bank card, the receipt row, the lime button, the "Confirming your payment" steps), with the
// Fyll Pay palette, fonts and light/dark theme. Bills (src/app/checkout.tsx) and Fyll Services invoices
// (InvoicePayScreen.tsx) are both built from it. Build every new customer payment page from these pieces, so
// they all look the same, and change a piece here to change it everywhere.

// The "fyll" artwork, the same two files the Fyll Pay app uses.
const FYLL_INK = require('../../../assets/fyll-ink.png');
const FYLL_LIGHT = require('../../../assets/fyll-light.png');
// Fyll customer accounts (one account for every Fyll store).
export const FYLL_SIGN_UP_URL = 'https://account.fyll.store';

export const LIME = '#D5E057';
export const LIME_HOVER = '#E1EB6B';
// Text on lime (ticks, "Copied", the pay button) and on the light Copy pills stays this dark in both modes.
export const ON_LIME = '#1E1E1E';

export const LIGHT = {
  ink: '#1E1E1E', body: '#55564E', label: '#6B6C63',
  panel: '#F8F8F4', side: '#F8F8F4', webMain: '#FFFFFF', surface: '#FFFFFF', dialogEdge: 'transparent',
  hairline: 'rgba(30,30,30,0.08)', softLine: 'rgba(30,30,30,0.06)', strongLine: 'rgba(30,30,30,0.1)',
  chip: '#ECECE5', chipHover: '#E2E2DA', timer: '#EFEFE8', timerInk: '#55564E',
  card: '#1E1E1E', cardEdge: 'transparent',
  inputBorder: '#D6D6CC', placeholder: '#A3A39A', focus: '#9AA616', readOnly: '#F1F1EA',
  dashed: 'rgba(30,30,30,0.22)', uploadBg: 'rgba(213,224,87,0.35)', uploadInk: '#1E1E1E',
  receiptEdge: 'rgba(125,138,0,0.5)', removeBg: 'rgba(30,30,30,0.06)', selected: 'rgba(213,224,87,0.28)',
  disabled: '#E6E6DE', disabledInk: '#6B6C63', solid: '#1E1E1E', onSolid: '#FFFFFF',
  spin: '#9AA616', spinTrack: 'rgba(154,166,22,0.18)', ringTrack: 'rgba(213,224,87,0.3)',
  error: '#DC2626', iconDisc: '#FFFFFF',
  link: '#5F6A00', noteBg: '#F4F4EF', sideNoteBg: '#EFEFE8', fieldLabel: '#55564E',
  page: '#EEEEE8',
};
export type Palette = typeof LIGHT;
export const DARK: Palette = {
  ink: '#F4F4EF', body: '#B9BAB0', label: '#A3A49A',
  panel: '#1B1C18', side: '#202119', webMain: '#1B1C18', surface: '#23251F', dialogEdge: 'rgba(255,255,255,0.08)',
  hairline: 'rgba(255,255,255,0.08)', softLine: 'rgba(255,255,255,0.06)', strongLine: 'rgba(255,255,255,0.1)',
  chip: 'rgba(255,255,255,0.08)', chipHover: 'rgba(255,255,255,0.13)', timer: 'rgba(255,255,255,0.08)', timerInk: '#D5D6CC',
  card: '#2A2C25', cardEdge: 'rgba(255,255,255,0.09)',
  inputBorder: 'rgba(255,255,255,0.16)', placeholder: '#7D7E75', focus: '#D5E057', readOnly: 'rgba(255,255,255,0.04)',
  dashed: 'rgba(255,255,255,0.2)', uploadBg: 'rgba(213,224,87,0.16)', uploadInk: '#D5E057',
  receiptEdge: 'rgba(213,224,87,0.45)', removeBg: 'rgba(255,255,255,0.08)', selected: 'rgba(213,224,87,0.16)',
  disabled: '#2A2B26', disabledInk: '#8C8D84', solid: '#D5E057', onSolid: '#1E1E1E',
  spin: '#D5E057', spinTrack: 'rgba(213,224,87,0.18)', ringTrack: 'rgba(213,224,87,0.16)',
  error: '#F87171', iconDisc: '#2A2C25',
  link: '#D5E057', noteBg: 'rgba(255,255,255,0.06)', sideNoteBg: 'rgba(255,255,255,0.06)', fieldLabel: '#B9BAB0',
  page: '#121310',
};

export const PaletteContext = createContext<Palette>(LIGHT);
export const FontsContext = createContext<boolean>(false);
// Web (the two-pane dialog) uses slightly smaller fields and a tighter Confirming panel.
export const WideContext = createContext<boolean>(false);
export const useC = () => useContext(PaletteContext);

// Follows the device's light/dark setting, live. (Fyll Store's `fyll-theme` key isn't a signal here: the
// Store writes "light" on every load even when nobody picked it, and on localhost both apps share storage.)
export function useShopperTheme(): 'light' | 'dark' {
  return useColorScheme() === 'dark' ? 'dark' : 'light';
}

export const WEB_SYSTEM_FONT = Platform.OS === 'web' ? "system-ui, -apple-system, 'Segoe UI', sans-serif" : undefined;
// Fyll Pay sets text in Public Sans: Regular for body, SemiBold for anything bold (it has no Bold).
export const TEXT_FAMILY = { '400': 'PublicSans_400Regular', '500': 'PublicSans_500Medium', '600': 'PublicSans_600SemiBold', '700': 'PublicSans_600SemiBold' } as const;
export type Weight = keyof typeof TEXT_FAMILY;

// Body text: Public Sans.
export function T({ w = '400', style, ...props }: TextProps & { w?: Weight }) {
  const fonts = useContext(FontsContext);
  return <NativeText {...props} style={[fonts ? { fontFamily: TEXT_FAMILY[w], fontWeight: '400' } : { fontFamily: WEB_SYSTEM_FONT, fontWeight: w }, style]} />;
}

// Headings, amounts and figures: Public Sans 600.
export function H({ style, ...props }: TextProps) {
  const fonts = useContext(FontsContext);
  return <NativeText {...props} style={[fonts ? { fontFamily: 'PublicSans_600SemiBold', fontWeight: '400' } : { fontFamily: WEB_SYSTEM_FONT, fontWeight: '600' }, style]} />;
}

// Buttons only: Bricolage Grotesque 600.
export function B({ style, ...props }: TextProps) {
  const fonts = useContext(FontsContext);
  return <NativeText {...props} style={[fonts ? { fontFamily: 'BricolageGrotesque_600SemiBold', fontWeight: '400' } : { fontFamily: WEB_SYSTEM_FONT, fontWeight: '600' }, style]} />;
}

export const WEB_NO_OUTLINE = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;
export const FOCUS_RING = Platform.OS === 'web' ? ({ boxShadow: '0 0 0 3px rgba(213,224,87,0.3)' } as object) : null;
export const WEB_TRANSITION = Platform.OS === 'web'
  ? ({ transitionProperty: 'background-color, border-color, transform, opacity', transitionDuration: '160ms', transitionTimingFunction: 'ease-out' } as object)
  : null;
export const DIALOG_SHADOW = Platform.OS === 'web'
  ? ({ boxShadow: '0 20px 60px rgba(20,20,20,0.10)' } as object)
  : { shadowColor: '#000000', shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.1, shadowRadius: 24, elevation: 8 };

// react-native-web reports mouse hover on Pressable state; native never sets it.
export const isHovered = (state: PressableStateCallbackType) => (state as PressableStateCallbackType & { hovered?: boolean }).hovered === true;
export const pressFeedback = (state: PressableStateCallbackType) => ({ transform: [{ scale: state.pressed ? 0.98 : 1 }] });

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Account number size that fits on one line beside the Copy button: phones work it out from the card's real width.
function accountNumberSize(text: string, phoneRoom: number | null, fallback: number) {
  if (phoneRoom === null) return fallback;
  const width = [...text].reduce((t, c) => t + (/\d/.test(c) ? 0.78 : /\s/.test(c) ? 0.36 : 0.8), 0); // measured wide, so it never runs out of room
  const available = phoneRoom - 18 * 2 - 88 - 10 - text.length; // bank card padding, Copy button, gap, 1px letter spacing
  return Math.max(14, Math.min(fallback, Math.floor(available / Math.max(width, 1))));
}

export function spaced(accountNumber: string): string {
  const digits = accountNumber.replace(/\s+/g, '');
  return /^\d{10}$/.test(digits) ? `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}` : accountNumber;
}

// "20h 30m", then "1m 05s" near the end.
export function formatTimeLeft(ms: number) {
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

// "fyll | Pay", a copy of the Logo in the Fyll Pay app (src/components/ui.tsx there): the artwork, a 1px line, then
// "Pay" in Public Sans Medium. size is the artwork's height; every other part follows from it.
export function Lockup({ size = 18 }: { size?: number }) {
  const dark = useC() === DARK;
  const fonts = useContext(FontsContext);
  const font = size * 1.12;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="Fyll Pay" style={{ flexDirection: 'row', alignItems: 'center', gap: Math.round(size * 0.42) }}>
      <Image source={dark ? FYLL_LIGHT : FYLL_INK} accessibilityLabel="" resizeMode="contain" style={{ height: size, width: size * 1.765 }} />
      <View style={{ width: 1, height: size, backgroundColor: dark ? 'rgba(255,255,255,0.28)' : '#D7D9CF' }} />
      <NativeText
        allowFontScaling={false}
        numberOfLines={1}
        style={[
          fonts ? { fontFamily: 'PublicSans_500Medium' } : { fontFamily: WEB_SYSTEM_FONT, fontWeight: '500' },
          { fontSize: font, lineHeight: Math.round(font * 1.3), letterSpacing: -font * 0.02, color: dark ? 'rgba(255,255,255,0.62)' : '#6B6C63' },
        ]}
      >
        Pay
      </NativeText>
    </View>
  );
}

export function SecuredBy({ align = 'center' }: { align?: 'center' | 'flex-start' }) {
  const C = useC();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: align, gap: 6 }}>
      <Lock size={12} color={C.label} strokeWidth={2.4} />
      <T style={{ color: C.label, fontSize: 12 }}>Secured by</T>
      <Lockup size={12} />
    </View>
  );
}

// Web: the small logo and "Pay <business>". Phones (stacked): just the name, centred; the logo sits on the
// card's top edge (StoreBadge).
export function StoreLine({ name, logo, stacked = false }: { name: string; logo: string | null; stacked?: boolean }) {
  const C = useC();
  const [failed, setFailed] = useState<boolean>(false);
  useEffect(() => setFailed(false), [logo]);
  if (stacked) return <H numberOfLines={2} style={{ alignSelf: 'stretch', color: C.ink, fontSize: 16, lineHeight: 22, textAlign: 'center' }}>{name}</H>;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '100%' }}>
      <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: C.hairline, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
        {logo && !failed ? (
          <Image source={{ uri: logo }} onError={() => setFailed(true)} resizeMode="contain" style={{ width: 24, height: 24 }} />
        ) : (
          <H style={{ color: ON_LIME, fontSize: 12 }}>{name.slice(0, 1).toUpperCase()}</H>
        )}
      </View>
      <T numberOfLines={1} style={{ color: C.body, fontSize: 15, lineHeight: 21, flexShrink: 1 }}>{`Pay ${name}`}</T>
    </View>
  );
}

// Up to two letters: the first of each of the first two words.
export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? 'F').slice(0, 2)).toUpperCase();
}

// Phones: the business's logo, or its initials on lime, half over the top of the card.
export function StoreBadge({ name, logo }: { name: string; logo: string | null }) {
  const C = useC();
  const [failed, setFailed] = useState<boolean>(false);
  useEffect(() => setFailed(false), [logo]);
  const showLogo = Boolean(logo) && !failed;
  return (
    <View style={{ width: 60, height: 60, borderRadius: 30, borderWidth: 1.5, borderColor: C.hairline, backgroundColor: showLogo ? '#FFFFFF' : LIME, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {showLogo
        ? <Image source={{ uri: logo as string }} onError={() => setFailed(true)} resizeMode="contain" style={{ width: 53, height: 53 }} />
        : <H style={{ color: ON_LIME, fontSize: 20, letterSpacing: -0.5 }}>{initials(name)}</H>}
    </View>
  );
}

// How wide the page is: one card on phones, two panes from 768, more room from 1000. `room` is the width the big
// amount has to fit in.
export function usePayLayout() {
  const { width } = useWindowDimensions();
  const split = width >= 768;
  const roomy = width >= 1000;
  const side = roomy ? 360 : 290;
  const pad = split ? (roomy ? 34 : 24) : width >= 360 ? 18 : 14; // phones: a slimmer inside edge, so the cards within get the room
  // Phones keep 28px of page either side of the card (18 on very small screens), so nothing runs edge to edge.
  const gutter = split ? 10 : width >= 360 ? 28 : 18;
  return { width, split, roomy, side, pad, gutter, room: split ? side - pad * 2 : Math.min(width - gutter * 2, 420) - pad * 2 };
}

// The amount to pay, as big as fits on one line: up to 60 on web, 48 on phones. Widths are Public Sans 600 as a
// share of the font size, the same sum Fyll Pay uses.
function amountSize(text: string, max: number, room: number) {
  const width = [...text].reduce((total, ch) => total + (/\d/.test(ch) ? 0.7 : /[.,\s]/.test(ch) ? 0.3 : 0.82) - 0.04, 0);
  return Math.max(24, Math.min(max, Math.floor((room - 10) / width)));
}
export function BigAmount({ label, center = false }: { label: string; center?: boolean }) {
  const C = useC();
  const L = usePayLayout();
  const size = amountSize(label, L.split ? 60 : 34, L.room);
  return (
    <H numberOfLines={1} style={{ color: C.ink, fontSize: size, lineHeight: Math.round(size * 1.1), letterSpacing: -size * 0.04, fontVariant: ['tabular-nums'], textAlign: center ? 'center' : 'left' }}>
      {label}
    </H>
  );
}

// Title over the right-hand pane on web.
export function PayHeading({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  const C = useC();
  const { split, roomy } = usePayLayout();
  const size = roomy ? 28 : split ? 21 : 19;
  return (
    <View style={{ gap: 4, marginBottom: roomy ? 6 : 0 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
        <H accessibilityRole="header" style={{ color: C.ink, fontSize: size, lineHeight: Math.round(size * 1.25), letterSpacing: -size * 0.02, flexShrink: 1 }}>{title}</H>
        {right}
      </View>
      {sub ? <T style={{ color: C.body, fontSize: roomy ? 15.5 : 14, lineHeight: roomy ? 22 : 20 }}>{sub}</T> : null}
    </View>
  );
}

// "9:56 left to pay". Turns red in the last 2 minutes.
export function TimerPill({ label, urgent }: { label: string; urgent: boolean }) {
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

export function CircleButton({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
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
export function LimeButton({ label, enabled, busy = false, onPress }: { label: string; enabled: boolean; busy?: boolean; onPress: () => void }) {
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
        { height: 52, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: lit ? (enabled && isHovered(state) ? LIME_HOVER : LIME) : C.disabled },
        enabled ? pressFeedback(state) : null,
        WEB_TRANSITION,
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={ON_LIME} /> : null}
      <B style={{ color: lit ? ON_LIME : C.disabledInk, fontSize: 15.5 }}>{label}</B>
    </Pressable>
  );
}

// Secondary full-width pill: grey ("Share proof of payment") or solid ("Sign up to Fyll").
export function PillButton({ label, onPress, tone, icon }: { label: string; onPress: () => void; tone: 'grey' | 'solid'; icon?: React.ReactNode }) {
  const C = useC();
  const bg = tone === 'solid' ? C.solid : C.chip;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={(state) => [
        { height: 52, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: tone === 'grey' && isHovered(state) ? C.chipHover : bg, opacity: tone === 'solid' && isHovered(state) ? 0.92 : 1 },
        pressFeedback(state),
        WEB_TRANSITION,
      ]}
    >
      {icon}
      <B style={{ color: tone === 'solid' ? C.onSolid : C.ink, fontSize: 15.5 }}>{label}</B>
    </Pressable>
  );
}

export function CopyPill({ label, copied, onPress }: { label: string; copied: boolean; onPress: () => void }) {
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
export function BankCard({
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
  const { width } = useWindowDimensions();
  const roomy = width >= 1000;
  const fields = getBankAccountTransferFields(bankAccount);
  const [main, ...extra] = fields;
  const number = main?.value ?? '';
  // The account number must never be cut off: long ones (IBANs) get smaller.
  const L = usePayLayout();
  const cap = number.replace(/\s+/g, '').length > 14 ? (width < 390 ? 14 : 17) : roomy ? 36 : 25;
  const digits = accountNumberSize(spaced(number), L.split ? null : L.room, cap);
  return (
    <View style={{ borderRadius: roomy ? 26 : 22, padding: roomy ? 24 : 18, backgroundColor: C.card, borderWidth: 1, borderColor: C.cardEdge, gap: 14 }}>
      {main ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <H numberOfLines={1} style={{ color: '#B9BAB0', fontSize: 14, lineHeight: 19, flexShrink: 1 }}>
              Transfer exactly <H style={{ color: '#F4F4EF' }}>{amountLabel}</H>
            </H>
            {bankAccount.bankName ? <H numberOfLines={1} style={{ color: '#F4F4EF', fontSize: 14, lineHeight: 19, flexShrink: 1, textAlign: 'right' }}>{bankAccount.bankName}</H> : null}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 }}>
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <T style={{ color: '#9D9E94', fontSize: 12, lineHeight: 17 }}>{main.label}</T>
              <H selectable numberOfLines={1} style={{ color: '#F4F4EF', fontSize: digits, lineHeight: digits + 7, letterSpacing: 1 }}>
                {spaced(number)}
              </H>
              {bankAccount.accountName ? <T numberOfLines={2} style={{ color: '#B9BAB0', fontSize: 12, lineHeight: 17 }}>{bankAccount.accountName}</T> : null}
            </View>
            <CopyPill label={main.label} copied={copiedKey === main.label} onPress={() => onCopy(main.label, number.replace(/\s+/g, ''))} />
          </View>
          {extra.map((field) => (
            <View key={field.label} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <T style={{ color: '#9D9E94', fontSize: 12, lineHeight: 17 }}>{field.label}</T>
              <H selectable style={{ color: '#F4F4EF', fontSize: 15, lineHeight: 21, flexShrink: 1, textAlign: 'right' }}>{field.value}</H>
            </View>
          ))}
          <View style={{ height: 1, backgroundColor: 'rgba(255,255,255,0.14)' }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T style={{ color: '#9D9E94', fontSize: 12, lineHeight: 17 }}>Add to narration</T>
              <H selectable numberOfLines={1} style={{ color: '#F4F4EF', fontSize: 17, lineHeight: 23, letterSpacing: 1 }}>{reference}</H>
            </View>
            <CopyPill label="Payment reference" copied={copiedKey === 'reference'} onPress={() => onCopy('reference', reference)} />
          </View>
        </>
      ) : (
        <T style={{ color: '#F4F4EF', fontSize: 14, lineHeight: 20 }}>{`${storeName} hasn't added bank details yet. Message them to pay.`}</T>
      )}
    </View>
  );
}

// Receipts are photos for now: every owner screen shows the receipt as a picture, so a PDF would look empty to them.
export function ReceiptRow({ name, uri, onPick, onRemove }: { name: string | null; uri?: string | null; onPick: () => void; onRemove: () => void }) {
  const C = useC();
  if (name) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 20, backgroundColor: C.surface, borderWidth: 1.5, borderColor: C.receiptEdge }}>
        {uri ? (
          <Image source={{ uri }} accessibilityLabel="Your receipt" resizeMode="cover" style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.chip }} />
        ) : (
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: LIME, alignItems: 'center', justifyContent: 'center' }}>
            <Check size={18} color={ON_LIME} strokeWidth={2.6} />
          </View>
        )}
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

export function PayInput({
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
            fontFamily: fonts ? 'PublicSans_400Regular' : WEB_SYSTEM_FONT,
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
export function SpinningRing({ size, thickness, color, track }: { size: number; thickness: number; color: string; track: string }) {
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

export function ConfirmStep({ state, n, title, detail, first = false }: { state: 'done' | 'working' | 'waiting'; n: number; title: string; detail?: string | null; first?: boolean }) {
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

// The page around everything a customer sees, built like Fyll Pay's PaySheet. The page scrolls; cards are as tall as
// their content (two-pane dialogs have a minimum height).
export function PayFrame({ wide, children }: { wide: boolean; children: React.ReactNode }) {
  const C = useC();
  const L = usePayLayout();
  return (
    <View style={{ flex: 1, backgroundColor: C.page }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: wide ? 24 : L.gutter, paddingVertical: wide ? 24 : 20 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

// One white card: the logo above it, then (phones) the business's badge over its top edge. `left` is a back
// button beside the logo. The footer and "Secured by" close the card.
export function SingleSheet({ wide, left, badge, children, footer }: { wide: boolean; left?: React.ReactNode; badge?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode }) {
  const C = useC();
  const L = usePayLayout();
  const withBadge = Boolean(badge) && !wide;
  return (
    <View style={{ width: '100%', maxWidth: wide ? 460 : 420, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8, minHeight: left ? 40 : undefined }}>
        <View style={{ width: 40 }}>{left}</View>
        <View style={{ flex: 1, alignItems: 'center' }}><Lockup size={wide ? 15 : 16} /></View>
        <View style={{ width: 40 }} />
      </View>
      {withBadge ? <View style={{ alignItems: 'center', marginTop: 10, marginBottom: -42, zIndex: 2 }}>{badge}</View> : null}
      <View
        accessibilityRole={'dialog' as never}
        accessibilityLabel="Fyll Pay"
        style={[
          { width: '100%', borderRadius: 28, borderWidth: 1, borderColor: C.dialogEdge, backgroundColor: C.webMain, overflow: 'hidden', gap: 18 },
          wide ? { padding: 24 } : { paddingHorizontal: L.pad, paddingTop: withBadge ? 44 : 22, paddingBottom: 20 },
          Platform.OS === 'web' ? ({ boxShadow: '0 8px 28px rgba(30,30,30,0.05)' } as object) : DIALOG_SHADOW,
        ]}
      >
        {children}
        {footer ? <View style={{ gap: 10 }}>{footer}</View> : null}
        <View style={{ marginTop: -6 }}><SecuredBy /></View>
      </View>
    </View>
  );
}

// Web: two panes. The left has the logo at the top and "Secured by" at the bottom; the footer sits at the bottom
// of the right pane.
export function TwoPaneSheet({ side, children, footer }: { side: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode }) {
  const C = useC();
  const L = usePayLayout();
  return (
    <View
      accessibilityRole={'dialog' as never}
      accessibilityLabel="Fyll Pay"
      style={[{ width: '100%', maxWidth: L.roomy ? 1000 : 820, minHeight: L.roomy ? 640 : 520, borderRadius: 30, overflow: 'hidden', backgroundColor: C.webMain, borderWidth: 1, borderColor: C.dialogEdge, flexDirection: 'row' }, DIALOG_SHADOW]}
    >
      <View style={{ width: L.side, padding: L.pad, backgroundColor: C.side }}>
        <View style={{ alignItems: 'flex-start' }}><Lockup size={15} /></View>
        {side}
        <View style={{ marginTop: 'auto', paddingTop: 24 }}><SecuredBy align="flex-start" /></View>
      </View>
      <View style={{ flex: 1, minWidth: 0, paddingVertical: L.pad, paddingHorizontal: L.roomy ? 40 : 26, gap: 14 }}>
        {children}
        {footer ? <View style={{ marginTop: 'auto', paddingTop: 4, gap: 10 }}>{footer}</View> : null}
      </View>
    </View>
  );
}

// "Your details" on the left, "Step 1 of 3" (or an action) on the right.
export function StepHeader({ title, right }: { title: string; right?: React.ReactNode }) {
  const C = useC();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
      <H accessibilityRole="header" style={{ color: C.ink, fontSize: 21, letterSpacing: -0.3, flexShrink: 1 }}>{title}</H>
      {right}
    </View>
  );
}

// The merchant's pasted note, read as a bill: priced lines, the total, then anything else they wrote.
export function BillCard({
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

/** Fonts, light/dark palette and phone/web size for a Fyll Pay page, plus `withTheme` to wrap what it renders. */
export function usePayKit() {
  const [fontsLoaded, fontError] = useFonts({
    PublicSans_400Regular,
    PublicSans_500Medium,
    PublicSans_600SemiBold,
    BricolageGrotesque_600SemiBold,
  });
  // Hold the loading state until the fonts are in, so the page never flashes the browser's default serif.
  // A font error just falls back to system type.
  const fontsSettled = fontsLoaded || fontError != null;
  const palette = useShopperTheme() === 'dark' ? DARK : LIGHT;
  const withTheme = (node: React.ReactNode, wide: boolean) => (
    <PaletteContext.Provider value={palette}>
      <FontsContext.Provider value={fontsLoaded}>
        <WideContext.Provider value={wide}>{node}</WideContext.Provider>
      </FontsContext.Provider>
    </PaletteContext.Provider>
  );
  return { fontsLoaded, fontsSettled, palette, withTheme };
}
