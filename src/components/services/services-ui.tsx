import React, { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View, type TextInputProps } from 'react-native';
import { Check, ChevronLeft, ChevronRight, X, type LucideIcon } from 'lucide-react-native';
import { FluidSheet } from '@/components/FluidSheet';
import { FYLL_LIME, FYLL_LIME_HOVER, FYLL_LIME_INK, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { addDays, fromDateKey, toDateKey } from '@/lib/bookings';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useBricolageButtonLabel } from '@/lib/useBricolageButtonLabel';

// Small shared pieces for Fyll Services. Public Sans everywhere; Bricolage only on button labels.

export function ServicesButton({ label, onPress, kind = 'primary', Icon, busy = false, disabled = false }: {
  label: string; onPress: () => void; kind?: 'primary' | 'plain' | 'danger'; Icon?: LucideIcon; busy?: boolean; disabled?: boolean;
}) {
  const palette = usePaymentsPalette();
  const buttonLabel = useBricolageButtonLabel();
  const ink = kind === 'primary' ? FYLL_LIME_INK : kind === 'danger' ? palette.danger : palette.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={(state) => ({
        minHeight: 50, borderRadius: 999, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
        backgroundColor: kind === 'primary' ? (isHovered(state) ? FYLL_LIME_HOVER : FYLL_LIME) : isHovered(state) ? palette.softFill : 'transparent',
        borderWidth: kind === 'primary' ? 0 : 1, borderColor: kind === 'danger' ? palette.dangerBorder : palette.outline,
        opacity: disabled ? 0.45 : state.pressed ? 0.8 : 1,
      })}
    >
      {busy ? <ActivityIndicator size="small" color={ink} /> : Icon ? <Icon size={17} color={ink} strokeWidth={2.3} /> : null}
      <Text style={[{ color: ink, fontSize: 15 }, buttonLabel]}>{label}</Text>
    </Pressable>
  );
}

/** A short green "saved" note, so people can see a setting went through. */
export function SavedLine({ text }: { text: string }) {
  const palette = usePaymentsPalette();
  if (!text) return null;
  return (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: FYLL_LIME }}>
        <Check size={12} color={FYLL_LIME_INK} strokeWidth={3} />
      </View>
      <Text style={{ color: palette.limeOnSurface, fontSize: 14, fontWeight: '600' }}>{text}</Text>
    </View>
  );
}

export function TextButton({ label, onPress, danger = false, disabled = false }: { label: string; onPress: () => void; danger?: boolean; disabled?: boolean }) {
  const palette = usePaymentsPalette();
  const buttonLabel = useBricolageButtonLabel();
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} hitSlop={6} style={(state) => ({ minHeight: 36, justifyContent: 'center', opacity: disabled ? 0.45 : state.pressed ? 0.6 : 1 })}>
      <Text style={[{ color: danger ? palette.danger : palette.limeOnSurface, fontSize: 14 }, buttonLabel]}>{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const palette = usePaymentsPalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={(state) => ({ minHeight: 44, borderRadius: 999, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: selected ? FYLL_LIME : palette.outline, backgroundColor: selected ? FYLL_LIME : isHovered(state) ? palette.softFill : 'transparent' })}
    >
      <Text style={{ color: selected ? FYLL_LIME_INK : palette.text, fontSize: 14, fontWeight: '500', fontVariant: ['tabular-nums'] }}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, ...input }: { label: string } & TextInputProps) {
  const palette = usePaymentsPalette();
  const [focused, setFocused] = useState<boolean>(false);
  return (
    <View style={{ gap: 7 }}>
      <Text style={{ color: palette.muted, fontSize: 13 }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={palette.faint}
        {...input}
        onFocus={(event) => { setFocused(true); input.onFocus?.(event); }}
        onBlur={(event) => { setFocused(false); input.onBlur?.(event); }}
        // While typing the box gets a Fyll lime outline; the browser's own focus ring is turned off.
        style={[
          { minHeight: 50, borderRadius: 14, borderWidth: focused ? 2 : 1, borderColor: focused ? FYLL_LIME : palette.outline, backgroundColor: palette.inputBg, color: palette.text, paddingHorizontal: focused ? 13 : 14, fontSize: 16 },
          Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
          input.multiline ? { minHeight: 84, paddingTop: focused ? 12 : 13, textAlignVertical: 'top' as const } : null,
        ]}
      />
    </View>
  );
}

export function Group({ title, children }: { title: string; children: React.ReactNode }) {
  const palette = usePaymentsPalette();
  return (
    <View style={{ gap: 10 }}>
      <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>{title}</Text>
      {children}
    </View>
  );
}

export function ErrorLine({ text }: { text: string }) {
  const palette = usePaymentsPalette();
  return text ? <Text accessibilityRole="alert" style={{ color: palette.danger, fontSize: 14, lineHeight: 20 }}>{text}</Text> : null;
}

/** Title, scrolling content and a pinned footer, used inside ServicesSheet. */
export function SheetBody({ title, sub, onClose, onBack, actions, footer, children }: { title: string; sub?: string; onClose: () => void; onBack?: () => void; actions?: React.ReactNode; footer?: React.ReactNode; children: React.ReactNode }) {
  const palette = usePaymentsPalette();
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 14 }}>
        {onBack ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} hitSlop={6} style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.softFill }}>
            <ChevronLeft size={19} color={palette.text} strokeWidth={2.2} />
          </Pressable>
        ) : null}
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={{ color: palette.text, fontSize: 20, fontWeight: '600' }} numberOfLines={1}>{title}</Text>
          {sub ? <Text style={{ color: palette.muted, fontSize: 14 }} numberOfLines={1}>{sub}</Text> : null}
        </View>
        {actions}
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={6} style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.softFill }}>
          <X size={17} color={palette.text} strokeWidth={2.2} />
        </Pressable>
      </View>
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 22, paddingBottom: 24 }}>{children}</ScrollView>
      {footer ? <View style={{ paddingTop: 12, gap: 10, borderTopWidth: 1, borderTopColor: palette.hairline }}>{footer}</View> : null}
    </View>
  );
}

/** A bottom sheet on phones and a centred window on computers. Keeps its last content while it closes. */
export function ServicesSheet({ onClose, children }: { onClose: () => void; children: React.ReactElement | null }) {
  const palette = usePaymentsPalette();
  const { isMobile } = useBreakpoint();
  const visible = children !== null;
  const latest = useRef<React.ReactElement | null>(children);
  if (children) latest.current = children;
  const body = latest.current;

  if (isMobile) return <FluidSheet visible={visible} onClose={onClose}>{body}</FluidSheet>;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: palette.isDark ? 'rgba(0,0,0,0.62)' : 'rgba(20,20,20,0.38)' }}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
        <View style={{ width: '100%', maxWidth: 540, height: '86%', maxHeight: 760, borderRadius: 26, padding: 24, backgroundColor: palette.card, borderWidth: 1, borderColor: palette.border }}>{body}</View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** One week of days with arrows. Shared by the calendar and the booking form. */
/** weeks: how many weeks show at once. One on phones; the wide web calendar shows two so it fills the page. */
export function DayStrip({ value, onChange, marked, weeks = 1 }: { value: string; onChange: (date: string) => void; marked?: Set<string>; weeks?: number }) {
  const palette = usePaymentsPalette();
  const today = toDateKey(new Date());
  const monday = addDays(value, -((fromDateKey(value).getDay() + 6) % 7));
  // With two weeks, the strip moves in fixed two-week blocks, so tapping a day in the second week does not shift it.
  const weekIndex = Math.round((fromDateKey(monday).getTime() - fromDateKey('2024-01-01').getTime()) / (7 * 86400000));
  const start = addDays(monday, -7 * (((weekIndex % weeks) + weeks) % weeks));
  const days = Array.from({ length: 7 * weeks }, (_, index) => addDays(start, index));
  const arrow = (label: string, Icon: LucideIcon, step: number) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => onChange(addDays(value, step))} hitSlop={4} style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.softFill }}>
      <Icon size={18} color={palette.text} strokeWidth={2.2} />
    </Pressable>
  );
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ flex: 1, color: palette.text, fontSize: 15, fontWeight: '600' }}>{fromDateKey(value).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</Text>
        {value !== today ? <TextButton label="Today" onPress={() => onChange(today)} /> : null}
        {arrow(weeks > 1 ? 'Weeks before' : 'Week before', ChevronLeft, -7 * weeks)}
        {arrow(weeks > 1 ? 'Weeks after' : 'Week after', ChevronRight, 7 * weeks)}
      </View>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {days.map((day) => {
          const selected = day === value;
          const date = fromDateKey(day);
          return (
            <Pressable
              key={day}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
              onPress={() => onChange(day)}
              style={(state) => ({ flex: 1, height: 64, borderRadius: 18, alignItems: 'center', justifyContent: 'center', gap: 3, backgroundColor: selected ? FYLL_LIME : isHovered(state) ? palette.softFill : 'transparent', borderWidth: 1, borderColor: day === today && !selected ? palette.outline : 'transparent' })}
            >
              <Text style={{ color: selected ? FYLL_LIME_INK : palette.muted, fontSize: 12 }}>{date.toLocaleDateString('en-GB', { weekday: 'short' })}</Text>
              <Text style={{ color: selected ? FYLL_LIME_INK : palette.text, fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{date.getDate()}</Text>
              <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: marked?.has(day) ? (selected ? FYLL_LIME_INK : palette.limeOnSurface) : 'transparent' }} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export const parseMoney = (value: string) => {
  const amount = Number(value.replace(/[^0-9.]/g, ''));
  return Number.isFinite(amount) ? amount : 0;
};
