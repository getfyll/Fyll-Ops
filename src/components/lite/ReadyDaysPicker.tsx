import React, { useState } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { MAX_READY_DAYS, READY_DAY_CHOICES, parseReadyDays } from '@/lib/bill-order-plan';
import { addBusinessDays } from '@/lib/fulfillment';
import { formatReadyDate } from '@/lib/order-from-bill';

const noWebOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : undefined;

// Tap 1, 3, 5 or 7, or type any number. The date the customer will see shows as you choose.
export function ReadyDaysPicker({ label, value, onChange, disabled = false, customerFirstName }: {
  label: string;
  value: number | null;
  onChange: (days: number | null) => void;
  disabled?: boolean;
  customerFirstName?: string;
}) {
  const palette = usePaymentsPalette();
  const [isOther, setIsOther] = useState<boolean>(false);
  const [typed, setTyped] = useState<string>('');

  const chip = (key: string, text: string, selected: boolean, onPress: () => void) => (
    <Pressable
      key={key}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      disabled={disabled}
      onPress={() => { Haptics.selectionAsync(); onPress(); }}
      style={(state) => ({
        flexGrow: 1,
        flexBasis: 50,
        height: 48,
        borderRadius: 14,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
        borderColor: selected ? palette.inverseBg : palette.outline,
        backgroundColor: selected ? palette.inverseBg : isHovered(state) || state.pressed ? palette.softFill : 'transparent',
      })}
    >
      <Text style={{ color: selected ? palette.inverseText : palette.text, fontSize: 14, fontWeight: '600' }}>{text}</Text>
    </Pressable>
  );

  return (
    <View style={{ gap: 10 }}>
      <Text style={{ color: palette.text, fontSize: 14, fontWeight: '600' }}>{label}</Text>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {READY_DAY_CHOICES.map((days) => chip(String(days), String(days), !isOther && value === days, () => { setIsOther(false); onChange(days); }))}
        {chip('other', 'Other', isOther, () => { setIsOther(true); onChange(parseReadyDays(typed)); })}
      </View>
      {isOther ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', height: 50, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: palette.outline, backgroundColor: palette.inputBg }}>
          <TextInput
            accessibilityLabel="Number of days"
            autoFocus
            editable={!disabled}
            value={typed}
            onChangeText={(text) => {
              const next = text.replace(/\D/g, '').slice(0, 3);
              setTyped(next);
              onChange(parseReadyDays(next));
            }}
            keyboardType="number-pad"
            placeholder="Type a number, like 10"
            placeholderTextColor={palette.faint}
            selectionColor={palette.text}
            style={[{ flex: 1, height: '100%', color: palette.text, fontSize: 16, fontWeight: '600' }, noWebOutline]}
          />
          <Text style={{ color: palette.muted, fontSize: 14 }}>working days</Text>
        </View>
      ) : null}
      <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>
        {value !== null ? (
          <>
            {customerFirstName ? `${customerFirstName} will see ` : 'Your customer will see '}
            <Text style={{ color: palette.text, fontWeight: '600' }}>{formatReadyDate(addBusinessDays(new Date(), value))}</Text>
            . Weekends are not counted.
          </>
        ) : typed ? `Type a number from 1 to ${MAX_READY_DAYS}.` : 'Type how many days and the date shows here.'}
      </Text>
    </View>
  );
}
