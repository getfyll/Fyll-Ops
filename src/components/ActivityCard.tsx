import React from 'react';
import { Text, View } from 'react-native';
import { SectionLabel, usePaymentsPalette } from '@/components/payments/payments-ui';

export type ActivityItem = { id: string; action: string; actor: string; createdAt: string };

// "Today, 16:25" / "Yesterday, 09:10" / "29 Sept, 16:25" (year added when not this year).
export function formatShortTimestamp(iso?: string) {
  if (!iso) return 'Date unavailable';
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return 'Date unavailable';
  const now = new Date();
  const startOfDay = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const dayDiff = Math.round((startOfDay(now) - startOfDay(date)) / 86400000);
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (dayDiff === 0) return `Today, ${time}`;
  if (dayDiff === 1) return `Yesterday, ${time}`;
  const day = date.toLocaleDateString('en-GB', date.getFullYear() === now.getFullYear()
    ? { day: 'numeric', month: 'short' }
    : { day: 'numeric', month: 'short', year: 'numeric' });
  return `${day}, ${time}`;
}

// The activity trail shared by the payment page and Fyll Lite's order page: newest first, the latest with the solid dot.
export function ActivityCard({ entries }: { entries: ActivityItem[] }) {
  const palette = usePaymentsPalette();
  if (entries.length === 0) return null;
  const newestFirst = [...entries].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return (
    <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, padding: 16 }}>
      <View style={{ paddingBottom: 12 }}>
        <SectionLabel palette={palette}>Activity</SectionLabel>
      </View>
      {newestFirst.map((entry, index) => {
        const isLatest = index === 0;
        const isLast = index === newestFirst.length - 1;
        return (
          <View key={entry.id} style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ width: 12, alignItems: 'center' }}>
              <View style={{ width: 9, height: 9, borderRadius: 4.5, marginTop: 3, backgroundColor: isLatest ? palette.text : palette.isDark ? '#5D5E56' : '#CFCFCF' }} />
              {!isLast ? <View style={{ width: 1.5, flex: 1, marginVertical: 4, backgroundColor: palette.hairline }} /> : null}
            </View>
            <View style={{ flex: 1, gap: 2, paddingBottom: isLast ? 0 : 14 }}>
              <Text style={{ color: palette.text, fontSize: 10, fontWeight: '600' }}>{entry.action}</Text>
              <Text style={{ color: palette.faint, fontSize: 10 }}>{entry.actor} · {formatShortTimestamp(entry.createdAt)}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}
