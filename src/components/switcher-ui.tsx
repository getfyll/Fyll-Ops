import React, { useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View, useWindowDimensions, type TextInputProps } from 'react-native';
import { Building2, Check, ChevronRight, X, type LucideIcon } from 'lucide-react-native';
import { FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { PasswordEyeToggle } from '@/components/PasswordEyeToggle';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';

// The Switch business page's parts, drawn like the desktop sidebar's switcher menu (BusinessSwitcherMenu)
// at phone sizes: one card of businesses, the one in use ticked, then the add row under a hairline.

// Phones get a slightly smaller business name and Keep / Remove label: 14px instead of 15px.
const PHONE_MAX_WIDTH = 600;
const useIsPhone = () => useWindowDimensions().width < PHONE_MAX_WIDTH;

export function SwitcherCard({ children }: { children: React.ReactNode }) {
  const palette = usePaymentsPalette();
  return <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, padding: 8 }}>{children}</View>;
}

export function SwitcherDivider() {
  const palette = usePaymentsPalette();
  return <View style={{ height: 1, backgroundColor: palette.hairline, marginVertical: 6, marginHorizontal: 4 }} />;
}

export function SwitcherBusinessRow({ name, detail, active, pending, disabled, onPress, onPressActive, onRemove }: {
  name: string;
  detail: string;
  active: boolean;
  pending: boolean;
  disabled: boolean;
  onPress: () => void;
  onPressActive?: () => void; // the business already open: in the modal this just closes it
  onRemove?: () => void;
}) {
  const palette = usePaymentsPalette();
  const isPhone = useIsPhone();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={active ? `${name}, current business` : `Switch to ${name}`}
        disabled={(active && !onPressActive) || disabled}
        onPress={active ? onPressActive : onPress}
        style={(state) => ({ flex: 1, minWidth: 0, minHeight: 64, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: !active && (isHovered(state) || state.pressed) ? palette.softFill : 'transparent' })}
      >
        <View style={{ width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? FYLL_LIME : palette.softFill }}>
          {name.trim()
            ? <Text style={{ color: active ? FYLL_LIME_INK : palette.text, fontSize: 15, fontWeight: '600' }}>{name.trim()[0].toUpperCase()}</Text>
            : <Building2 size={18} color={active ? FYLL_LIME_INK : palette.text} strokeWidth={2} />}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={{ color: palette.text, fontSize: isPhone ? 14 : 15, fontWeight: '600' }} numberOfLines={1}>{name || 'Business'}</Text>
          <Text style={{ color: palette.muted, fontSize: 13 }} numberOfLines={1}>{detail}</Text>
        </View>
        {pending
          ? <ActivityIndicator size="small" color={palette.muted} />
          : active
            ? <Check size={20} color={palette.limeOnSurface} strokeWidth={2.6} />
            : onRemove ? null : <ChevronRight size={18} color={palette.faint} strokeWidth={2.2} />}
      </Pressable>
      {onRemove ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Remove ${name} from this device`}
          disabled={disabled}
          onPress={onRemove}
          style={(state) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: isHovered(state) || state.pressed ? palette.softFill : 'transparent' })}
        >
          <X size={17} color={palette.faint} strokeWidth={2.2} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function SwitcherActionRow({ label, Icon, onPress }: { label: string; Icon: LucideIcon; onPress: () => void }) {
  const palette = usePaymentsPalette();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={(state) => ({ minHeight: 52, borderRadius: 14, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: isHovered(state) || state.pressed ? palette.softFill : 'transparent' })}
    >
      <View style={{ width: 42, alignItems: 'center' }}><Icon size={20} color={palette.limeOnSurface} strokeWidth={2.2} /></View>
      <Text style={{ flex: 1, color: palette.text, fontSize: 15, fontWeight: '500' }}>{label}</Text>
    </Pressable>
  );
}

export function SwitcherNote({ children, tone = 'muted' }: { children: React.ReactNode; tone?: 'muted' | 'danger' | 'good' }) {
  const palette = usePaymentsPalette();
  const color = tone === 'danger' ? palette.danger : tone === 'good' ? palette.limeOnSurface : palette.muted;
  return <Text accessibilityRole={tone === 'danger' ? 'alert' : undefined} style={{ color, fontSize: 13.5, lineHeight: 20, paddingHorizontal: 4 }}>{children}</Text>;
}

export function SwitcherField({ label, password = false, ...input }: TextInputProps & { label: string; password?: boolean }) {
  const palette = usePaymentsPalette();
  const [visible, setVisible] = useState<boolean>(false);
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: palette.textSoft, fontSize: 13.5, fontWeight: '600' }}>{label}</Text>
      <View style={{ justifyContent: 'center' }}>
        <TextInput
          accessibilityLabel={label}
          autoCapitalize="none"
          autoCorrect={false}
          placeholderTextColor={palette.faint}
          {...input}
          secureTextEntry={password && !visible}
          style={{ height: 52, borderRadius: 16, borderWidth: 1, borderColor: palette.outline, backgroundColor: palette.inputBg, color: palette.text, fontSize: 16, paddingLeft: 16, paddingRight: password ? 52 : 16 }}
        />
        {password ? (
          <View style={{ position: 'absolute', right: 14 }}>
            <PasswordEyeToggle visible={visible} onToggle={() => setVisible((v) => !v)} color={palette.faint} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

// size 'small' is for choices inside a card (Keep / Remove): shorter, with a 15px label like the business names.
export function SwitcherButton({ label, onPress, disabled = false, pending = false, kind = 'lime', size = 'regular' }: { label: string; onPress: () => void; disabled?: boolean; pending?: boolean; kind?: 'lime' | 'outline' | 'danger'; size?: 'regular' | 'small' }) {
  const palette = usePaymentsPalette();
  const buttonLabel = useBricolageButtonLabel();
  const isPhone = useIsPhone();
  const lime = kind === 'lime';
  const ink = lime ? FYLL_LIME_INK : kind === 'danger' ? palette.danger : palette.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || pending, busy: pending }}
      disabled={disabled || pending}
      onPress={onPress}
      style={(state) => {
        const lit = isHovered(state) || state.pressed;
        return {
          height: size === 'small' ? 40 : 52,
          borderRadius: 999,
          paddingHorizontal: size === 'small' ? 18 : 20,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: lime ? 0 : 1,
          borderColor: kind === 'danger' ? palette.dangerBorder : palette.outline,
          backgroundColor: lime ? (lit ? FYLL_LIME_HOVER : FYLL_LIME) : lit ? (kind === 'danger' ? palette.dangerBg : palette.softFill) : 'transparent',
          opacity: disabled && !pending ? 0.45 : 1,
        };
      }}
    >
      {pending ? <ActivityIndicator size="small" color={ink} /> : <Text style={[{ color: ink, fontSize: size === 'small' ? (isPhone ? 14 : 15) : 16 }, buttonLabel]}>{label}</Text>}
    </Pressable>
  );
}
