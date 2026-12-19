import React from 'react';
import { Text, View } from 'react-native';
import { MoneyText, usePaymentsPalette } from '@/components/payments/payments-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { summarizeDay, type Booking } from '@/lib/bookings';

// The day's money in one line: what is booked, a bar for what has come in, and how many deposits are still to come.
export function DayMoney({ bookings, label = 'booked today' }: { bookings: Booking[]; label?: string }) {
  const palette = usePaymentsPalette();
  const { formatMoney } = useBusinessCurrency();
  const day = summarizeDay(bookings);
  const collected = Math.max(0, day.booked - day.due);
  const share = day.booked > 0 ? Math.min(100, Math.round((collected / day.booked) * 100)) : 0;
  return (
    <View style={{ borderRadius: 26, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, paddingHorizontal: 22, paddingVertical: 18, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 32, rowGap: 14 }}>
      <View>
        <MoneyText style={{ color: palette.text, fontSize: 34, lineHeight: 38, letterSpacing: -1 }}>{formatMoney(day.booked)}</MoneyText>
        <Text style={{ color: palette.muted, fontSize: 14, marginTop: 4 }}>{label}</Text>
      </View>
      <View style={{ flexGrow: 1, flexBasis: 240, gap: 9 }}>
        <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: share }} style={{ height: 12, borderRadius: 99, backgroundColor: palette.softFill, overflow: 'hidden' }}>
          <View style={{ height: '100%', width: `${share}%`, borderRadius: 99, backgroundColor: '#D5E057' }} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 16, rowGap: 4 }}>
          <Text style={{ color: palette.text, fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{formatMoney(collected)} collected</Text>
          <Text style={{ color: palette.muted, fontSize: 14, fontVariant: ['tabular-nums'] }}>{formatMoney(day.due)} still to collect</Text>
        </View>
      </View>
      <View style={{ borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: day.waiting ? palette.warnBg : palette.softFill }}>
        <Text style={{ color: day.waiting ? palette.warn : palette.muted, fontSize: 14, fontWeight: '600' }}>{day.waiting ? `${day.waiting} awaiting deposit` : 'All deposits are in'}</Text>
      </View>
    </View>
  );
}
