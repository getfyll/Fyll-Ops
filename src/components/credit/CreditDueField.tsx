import React, { useState } from 'react';
import { Modal, Platform, Pressable, Text, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { CalendarDays } from 'lucide-react-native';
import { FYLL_LIME, FYLL_LIME_INK, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { formatLongDay, inDays, monthEnd, nextFriday, toDay } from '@/lib/credit';

// When the customer said they'd pay. Month end first: most credit customers pay after salary.
export function CreditDueField({ value, onChange }: { value: string; onChange: (day: string) => void }) {
  const palette = usePaymentsPalette();
  const [picking, setPicking] = useState<boolean>(false);
  const [otherOpen, setOtherOpen] = useState<boolean>(false); // web: the date box shows once Other date is picked
  const options = [
    { label: 'Month end', day: monthEnd() },
    { label: 'Next Friday', day: nextFriday() },
    { label: 'In 2 weeks', day: inDays(14) },
  ];
  const isCustom = !options.some((o) => o.day === value);
  const otherSelected = isCustom || otherOpen;
  const pickOther = () => { setOtherOpen(true); if (Platform.OS !== 'web') setPicking(true); };
  const chip = (label: string, selected: boolean, onPress: () => void, icon?: React.ReactNode) => (
    <Pressable
      key={label}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={(state) => ({ height: 40, paddingHorizontal: 14, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: selected ? FYLL_LIME : palette.border, backgroundColor: selected ? FYLL_LIME : isHovered(state) || state.pressed ? palette.softFill : palette.card })}
    >
      {icon}
      <Text style={{ color: selected ? FYLL_LIME_INK : palette.text, fontSize: 13.5, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
  const pickedDate = new Date(`${value}T12:00:00`);

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map((o) => chip(o.label, o.day === value && !otherOpen, () => { setOtherOpen(false); onChange(o.day); }))}
        {chip(isCustom ? formatLongDay(value) : 'Other date', otherSelected, pickOther, <CalendarDays size={15} color={otherSelected ? FYLL_LIME_INK : palette.text} strokeWidth={2.2} />)}
      </View>
      {Platform.OS === 'web' && otherSelected ? (
        <View style={{ height: 44, borderRadius: 12, borderWidth: 1.5, borderColor: FYLL_LIME, backgroundColor: palette.inputBg, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <CalendarDays size={15} color={palette.muted} strokeWidth={2.2} />
          <input
            type="date"
            aria-label="Other pay by date"
            autoFocus
            value={value}
            min={toDay(new Date())}
            onChange={(e) => { if (e.target.value) onChange(e.target.value); }}
            style={{ flex: 1, height: '100%', fontSize: 14, color: palette.text, backgroundColor: 'transparent', border: 'none', outline: 'none', fontFamily: 'inherit' }}
          />
        </View>
      ) : (
        <Text style={{ color: palette.muted, fontSize: 13 }}>They'll pay by {formatLongDay(value)}</Text>
      )}
      {picking && Platform.OS === 'android' ? (
        <DateTimePicker value={pickedDate} mode="date" minimumDate={new Date()} onChange={(_e, d) => { setPicking(false); if (d) onChange(toDay(d)); }} />
      ) : null}
      {Platform.OS === 'ios' ? (
        <Modal visible={picking} transparent animationType="fade" onRequestClose={() => setPicking(false)}>
          <Pressable accessibilityLabel="Close date picker" onPress={() => setPicking(false)} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(10,10,8,0.45)' }}>
            <Pressable onPress={(e) => e.stopPropagation()} style={{ backgroundColor: palette.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingBottom: 30, paddingTop: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 16 }}>
                <Pressable accessibilityRole="button" onPress={() => setPicking(false)} hitSlop={8} style={{ paddingVertical: 10, paddingHorizontal: 6 }}>
                  <Text style={{ color: palette.limeOnSurface, fontSize: 15, fontWeight: '600' }}>Done</Text>
                </Pressable>
              </View>
              <DateTimePicker value={pickedDate} mode="date" display="inline" minimumDate={new Date()} onChange={(_e, d) => { if (d) onChange(toDay(d)); }} themeVariant={palette.isDark ? 'dark' : 'light'} />
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
    </View>
  );
}
