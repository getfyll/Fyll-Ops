import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { SkeletonBox } from '@/components/SkeletonLoader';
import { StatusDot, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { BookingDetail } from '@/components/services/BookingDetail';
import { BookingForm } from '@/components/services/BookingForm';
import { DayStrip, ServicesButton, ServicesSheet } from '@/components/services/services-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import { DAY_END_MINUTES, DAY_START_MINUTES, bookingDue, bookingLabel, formatTime, fromDateKey, layoutColumn, sortBookings, summarizeDay, toDateKey, type Booking } from '@/lib/bookings';
import { useBookings } from '@/lib/services-api';
import useAuthStore from '@/lib/state/auth-store';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useTabBarHeight } from '@/lib/useTabBarHeight';

const HOUR_HEIGHT = 76;
type Panel = { type: 'new' | 'edit' | 'detail'; id?: string } | null;

// Fyll Services' first screen: the day's bookings. A list on phones, a column for each person on computers.
export function BookingsHome() {
  const palette = usePaymentsPalette();
  const router = useRouter();
  const { isMobile, isDesktop } = useBreakpoint();
  const tabBarHeight = useTabBarHeight();
  const { formatMoney } = useBusinessCurrency();
  const teamMembers = useAuthStore((s) => s.teamMembers);
  const refreshTeamData = useAuthStore((s) => s.refreshTeamData);
  const query = useBookings();
  const bookings = useMemo(() => query.data ?? [], [query.data]);
  const [date, setDate] = useState<string>(() => toDateKey(new Date()));
  const [panel, setPanel] = useState<Panel>(null);

  useEffect(() => { refreshTeamData().catch(() => undefined); }, [refreshTeamData]);

  const day = useMemo(() => sortBookings(bookings.filter((booking) => booking.date === date)), [bookings, date]);
  const marked = useMemo(() => new Set(bookings.filter((booking) => booking.status !== 'cancelled').map((booking) => booking.date)), [bookings]);
  const totals = summarizeDay(day);
  const open = panel?.id ? bookings.find((booking) => booking.id === panel.id) : undefined;
  const close = () => setPanel(null);
  const go = (path: string) => { close(); router.push(path as never); };

  const content = panel?.type === 'detail' && open ? (
    <BookingDetail key={open.id} booking={open} onClose={close} onEdit={() => setPanel({ type: 'edit', id: open.id })} onOpenCustomer={(id) => go(`/customer/${id}`)} />
  ) : panel?.type === 'new' || (panel?.type === 'edit' && open) ? (
    <BookingForm
      key={`${panel.type}-${panel.id ?? ''}`}
      booking={open}
      date={date}
      bookings={bookings}
      onClose={close}
      onAddService={() => go('/(tabs)/services')}
      onSaved={(saved) => { setDate(saved.date); setPanel({ type: 'detail', id: saved.id }); }}
    />
  ) : null;

  const isToday = date === toDateKey(new Date());
  const heading = isToday ? 'Today' : fromDateKey(date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <View style={{ flex: 1, backgroundColor: palette.page }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isLoading} onRefresh={() => { void query.refetch(); }} tintColor={palette.muted} />}
          contentContainerStyle={{ paddingHorizontal: isMobile ? 20 : 32, paddingTop: 24, paddingBottom: isDesktop ? 48 : tabBarHeight + 24, gap: 22 }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text style={{ flex: 1, color: palette.text, fontSize: 22, fontWeight: '600' }}>Bookings</Text>
            <ServicesButton label="New booking" Icon={Plus} onPress={() => setPanel({ type: 'new' })} disabled={!query.data} />
          </View>

          <View style={{ width: '100%', maxWidth: 620 }}><DayStrip value={date} onChange={setDate} marked={marked} /></View>

          <View style={{ gap: 4 }}>
            <Text style={{ color: palette.text, fontSize: 17, fontWeight: '600' }}>{heading}</Text>
            {query.data ? (
              <Text style={{ color: palette.muted, fontSize: 14, fontVariant: ['tabular-nums'] }}>
                {totals.count === 0 ? 'Nothing booked' : `${totals.count} ${totals.count === 1 ? 'booking' : 'bookings'}, ${formatMoney(totals.paid)} paid, ${formatMoney(totals.due)} left to collect`}
              </Text>
            ) : null}
          </View>

          {query.isLoading ? (
            <View style={{ gap: 12 }}>{[0, 1, 2].map((key) => <SkeletonBox key={key} width="100%" height={64} />)}</View>
          ) : query.isError && !query.data ? (
            <View style={{ gap: 12, alignItems: 'flex-start' }}>
              <Text style={{ color: palette.text, fontSize: 15 }}>Could not load your bookings. Check your connection.</Text>
              <ServicesButton kind="plain" label="Try again" onPress={() => { void query.refetch(); }} />
            </View>
          ) : day.length === 0 ? null : isMobile ? (
            <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, overflow: 'hidden' }}>
              {day.map((booking, index) => <BookingRow key={booking.id} booking={booking} first={index === 0} onPress={() => setPanel({ type: 'detail', id: booking.id })} />)}
            </View>
          ) : (
            <TeamCalendar bookings={day} team={teamMembers.map((member) => member.name?.trim()).filter(Boolean)} onOpen={(id) => setPanel({ type: 'detail', id })} />
          )}
        </ScrollView>
      </SafeAreaView>
      <ServicesSheet onClose={close}>{content}</ServicesSheet>
    </View>
  );
}

function BookingRow({ booking, first, onPress }: { booking: Booking; first: boolean; onPress: () => void }) {
  const palette = usePaymentsPalette();
  const { formatMoney } = useBusinessCurrency();
  const label = bookingLabel(booking);
  const off = booking.status === 'cancelled' || booking.status === 'no_show';
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={(state) => ({ flexDirection: 'row', gap: 12, minHeight: 78, paddingVertical: 14, paddingHorizontal: 16, borderTopWidth: first ? 0 : 1, borderTopColor: palette.hairline, opacity: off ? 0.6 : 1, backgroundColor: state.pressed || isHovered(state) ? palette.cardHover : 'transparent' })}>
      <Text style={{ width: 66, color: palette.text, fontSize: 14, fontWeight: '500', fontVariant: ['tabular-nums'] }}>{formatTime(booking.startMinutes)}</Text>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }} numberOfLines={1}>{booking.customerName}</Text>
        <Text style={{ color: palette.muted, fontSize: 13 }} numberOfLines={1}>{booking.serviceName}{booking.staffName ? `, ${booking.staffName}` : ''}</Text>
        <StatusDot tone={label.tone} label={label.label} palette={palette} fontSize={13} />
      </View>
      {off || bookingDue(booking) === 0 ? null : <Text style={{ color: palette.text, fontSize: 14, fontVariant: ['tabular-nums'] }}>{formatMoney(bookingDue(booking))}</Text>}
    </Pressable>
  );
}

function TeamCalendar({ bookings, team, onOpen }: { bookings: Booking[]; team: string[]; onOpen: (id: string) => void }) {
  const palette = usePaymentsPalette();
  // Cancelled and missed bookings no longer hold a time, so they sit under the calendar instead of on it.
  const live = bookings.filter((booking) => booking.status !== 'cancelled' && booking.status !== 'no_show');
  const off = bookings.filter((booking) => !live.includes(booking));
  const named = [...new Set([...(team.length > 1 ? team : []), ...live.map((booking) => booking.staffName).filter(Boolean)])];
  const columns = live.some((booking) => !booking.staffName) || named.length === 0 ? [...named, ''] : named;
  const startHour = Math.floor(Math.min(DAY_START_MINUTES, ...live.map((booking) => booking.startMinutes)) / 60);
  const endHour = Math.ceil(Math.max(DAY_END_MINUTES, ...live.map((booking) => booking.startMinutes + booking.durationMinutes)) / 60);
  const hours = Array.from({ length: endHour - startHour }, (_, index) => startHour + index);
  return (
    <View style={{ gap: 16 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card }} contentContainerStyle={{ flexGrow: 1 }}>
        <View style={{ width: 70, paddingTop: 48 }}>
          {hours.map((hour) => <Text key={hour} style={{ height: HOUR_HEIGHT, color: palette.faint, fontSize: 12, textAlign: 'right', paddingRight: 10, paddingTop: 4, fontVariant: ['tabular-nums'] }}>{formatTime(hour * 60)}</Text>)}
        </View>
        {columns.map((name) => (
          <View key={name || 'none'} style={{ flex: 1, minWidth: 190, borderLeftWidth: 1, borderLeftColor: palette.hairline }}>
            <View style={{ height: 48, justifyContent: 'center', paddingHorizontal: 12 }}>
              <Text style={{ color: palette.text, fontSize: 14, fontWeight: '600' }} numberOfLines={1}>{name || (named.length ? 'No one chosen' : 'All bookings')}</Text>
            </View>
            <View style={{ height: hours.length * HOUR_HEIGHT }}>
              {hours.map((hour, index) => <View key={hour} style={{ position: 'absolute', left: 0, right: 0, top: index * HOUR_HEIGHT, height: 1, backgroundColor: palette.hairline }} />)}
              {layoutColumn(live.filter((booking) => booking.staffName === name)).map(({ booking, lane, lanes }) => {
                const label = bookingLabel(booking);
                const height = Math.max(34, (booking.durationMinutes / 60) * HOUR_HEIGHT - 4);
                return (
                  <Pressable
                    key={booking.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${booking.customerName}, ${booking.serviceName}, ${formatTime(booking.startMinutes)}, ${label.label}`}
                    onPress={() => onOpen(booking.id)}
                    style={(state) => ({ position: 'absolute', top: ((booking.startMinutes - startHour * 60) / 60) * HOUR_HEIGHT + 2, left: `${(lane / lanes) * 100}%`, width: `${100 / lanes}%`, height, paddingHorizontal: 4, opacity: state.pressed ? 0.8 : 1 })}
                  >
                    <View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, overflow: 'hidden', backgroundColor: palette.tones[label.tone].bg, gap: 2 }}>
                      <Text style={{ color: palette.text, fontSize: 13, fontWeight: '600' }} numberOfLines={1}>{booking.customerName}</Text>
                      {height > 50 ? <Text style={{ color: palette.muted, fontSize: 12 }} numberOfLines={1}>{formatTime(booking.startMinutes)}, {booking.serviceName}</Text> : null}
                      {height > 66 ? <Text style={{ color: palette.tones[label.tone].ink, fontSize: 12, fontWeight: '500' }} numberOfLines={1}>{label.label}</Text> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>
      {off.length ? (
        <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, overflow: 'hidden' }}>
          {off.map((booking, index) => <BookingRow key={booking.id} booking={booking} first={index === 0} onPress={() => onOpen(booking.id)} />)}
        </View>
      ) : null}
    </View>
  );
}
