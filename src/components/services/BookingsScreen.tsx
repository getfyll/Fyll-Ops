import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CalendarDays, Plus } from 'lucide-react-native';
import { SkeletonBox } from '@/components/SkeletonLoader';
import { FYLL_LIME, FYLL_LIME_INK, StatusDot, isHovered, usePaymentsPalette } from '@/components/payments/payments-ui';
import { BookingDetail } from '@/components/services/BookingDetail';
import { BookingForm } from '@/components/services/BookingForm';
import { DayMoney } from '@/components/services/DayMoney';
import { DayStrip, ServicesButton } from '@/components/services/services-ui';
import { useBusinessCurrency } from '@/hooks/useBusinessCurrency';
import {
  DAY_END_MINUTES, DAY_START_MINUTES, bookingDue, bookingLabel, formatTime, fromDateKey, layoutColumn, nextBookingStep, sortBookings, summarizeDay, toDateKey, type Booking,
} from '@/lib/bookings';
import { useBookings } from '@/lib/services-api';
import useAuthStore from '@/lib/state/auth-store';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useTabBarHeight } from '@/lib/useTabBarHeight';

const HOUR_HEIGHT = 70;
type Panel = { type: 'new' | 'edit' | 'detail'; id?: string } | null;

const minutesNow = () => { const now = new Date(); return now.getHours() * 60 + now.getMinutes(); };

// Bookings: on computers a calendar with a column for each person and the chosen booking beside it;
// on phones the day's list. ?new=1 opens a new booking, ?open=<id> opens one.
export function BookingsScreen() {
  const palette = usePaymentsPalette();
  const router = useRouter();
  const params = useLocalSearchParams<{ new?: string; open?: string }>();
  const { isMobile, isDesktop } = useBreakpoint();
  // The web side panel: wide enough to read a booking, and as tall as the window so it rarely needs its own scroll.
  const { height: windowHeight } = useWindowDimensions();
  const panelHeight = Math.max(680, windowHeight - 72);
  const tabBarHeight = useTabBarHeight();
  const { formatMoney } = useBusinessCurrency();
  const teamMembers = useAuthStore((s) => s.teamMembers);
  const refreshTeamData = useAuthStore((s) => s.refreshTeamData);
  const query = useBookings();
  const bookings = useMemo(() => query.data ?? [], [query.data]);
  const [date, setDate] = useState<string>(() => toDateKey(new Date()));
  const [panel, setPanel] = useState<Panel>(null);
  const [now, setNow] = useState<number>(minutesNow);

  useEffect(() => { refreshTeamData().catch(() => undefined); }, [refreshTeamData]);
  useEffect(() => { const timer = setInterval(() => setNow(minutesNow()), 60_000); return () => clearInterval(timer); }, []);
  useEffect(() => {
    if (params.new === '1') { setPanel({ type: 'new' }); router.setParams({ new: undefined }); }
  }, [params.new, router]);
  useEffect(() => {
    if (!params.open || !query.data) return;
    const found = query.data.find((booking) => booking.id === params.open);
    if (found) { setDate(found.date); setPanel({ type: 'detail', id: found.id }); }
    router.setParams({ open: undefined });
  }, [params.open, query.data, router]);

  const day = useMemo(() => sortBookings(bookings.filter((booking) => booking.date === date)), [bookings, date]);
  const marked = useMemo(() => new Set(bookings.filter((booking) => booking.status !== 'cancelled').map((booking) => booking.date)), [bookings]);
  const totals = summarizeDay(day);
  const isToday = date === toDateKey(new Date());
  const open = panel?.id ? bookings.find((booking) => booking.id === panel.id) : undefined;
  // On computers the panel beside the calendar shows the chosen booking, or the next one, so it is never empty.
  const shown = panel ? open : (isDesktop ? day.find((booking) => booking.status === 'in_progress') ?? day.find((booking) => booking.startMinutes + booking.durationMinutes > now) ?? day[0] : undefined);
  const close = () => setPanel(null);
  const go = (path: string) => { close(); router.push(path as never); };

  const isForm = panel?.type === 'new' || (panel?.type === 'edit' && Boolean(open));
  const content = isForm && panel ? (
    <BookingForm
      key={`${panel.type}-${panel.id ?? ''}`}
      booking={panel.type === 'edit' ? open : undefined}
      date={date}
      bookings={bookings}
      onClose={close}
      onAddService={() => go('/(tabs)/services')}
      onSaved={(saved) => { setDate(saved.date); setPanel({ type: 'detail', id: saved.id }); }}
    />
  ) : shown ? (
    <BookingDetail key={shown.id} booking={shown} onClose={close} onEdit={() => setPanel({ type: 'edit', id: shown.id })} onOpenCustomer={(id) => go(`/customer/${id}`)} />
  ) : null;

  const heading = fromDateKey(date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const countText = totals.count === 0 ? 'Nothing booked' : `${totals.count} ${totals.count === 1 ? 'booking' : 'bookings'}`;
  const pick = (id: string) => setPanel({ type: 'detail', id });

  const list = query.isLoading ? (
    <View style={{ gap: 12 }}>{[0, 1, 2].map((key) => <SkeletonBox key={key} width="100%" height={64} />)}</View>
  ) : query.isError && !query.data ? (
    <View style={{ gap: 12, alignItems: 'flex-start' }}>
      <Text style={{ color: palette.text, fontSize: 15 }}>Could not load your bookings. Check your connection.</Text>
      <ServicesButton kind="plain" label="Try again" onPress={() => { void query.refetch(); }} />
    </View>
  ) : null;

  if (isDesktop) {
    return (
      <View style={{ flex: 1, backgroundColor: palette.page }}>
        {/* Same frame as Customers and Invoices: 1456 wide, 28px sides. */}
        <ScrollView contentContainerStyle={{ paddingHorizontal: 28, paddingTop: 36, paddingBottom: 48, gap: 20, width: '100%', maxWidth: 1456 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
            <View style={{ gap: 6 }}>
              <Text style={{ color: palette.text, fontSize: 34, fontWeight: '700', letterSpacing: -1.2 }}>{heading}</Text>
              <Text style={{ color: palette.muted, fontSize: 15 }}>{countText}{isToday ? `, it’s ${formatTime(now)} now` : ''}</Text>
            </View>
            <ServicesButton label="New booking" Icon={Plus} onPress={() => setPanel({ type: 'new' })} disabled={!query.data} />
          </View>
          <DayStrip weeks={2} value={date} onChange={(next) => { setDate(next); close(); }} marked={marked} />
          <DayMoney bookings={day} label={isToday ? 'booked today' : 'booked this day'} />
          {list ?? (
            <View style={{ flexDirection: 'row', gap: 20, alignItems: 'flex-start' }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <TeamCalendar bookings={day} team={teamMembers.map((member) => member.name?.trim()).filter(Boolean)} selected={shown?.id} now={isToday ? now : null} onOpen={pick} />
              </View>
              <View style={{ width: 480, height: panelHeight, position: 'sticky' as never, top: 24, borderRadius: 26, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, padding: 22 }}>
                {content ?? (
                  <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 12 }}>
                    <CalendarDays size={28} color={palette.faint} />
                    <Text style={{ color: palette.muted, fontSize: 15, textAlign: 'center', lineHeight: 22 }}>Nothing booked on this day. Add a booking and it shows here.</Text>
                    <ServicesButton label="New booking" Icon={Plus} onPress={() => setPanel({ type: 'new' })} />
                  </View>
                )}
              </View>
            </View>
          )}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: palette.page }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isLoading} onRefresh={() => { void query.refetch(); }} tintColor={palette.muted} />}
          contentContainerStyle={{ paddingHorizontal: isMobile ? 20 : 32, paddingTop: 20, paddingBottom: tabBarHeight + 24, gap: 18 }}
        >
          <Text style={{ color: palette.text, fontSize: 28, fontWeight: '700', letterSpacing: -0.8 }}>Bookings</Text>
          <DayStrip value={date} onChange={setDate} marked={marked} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[
              { k: isToday ? 'Today' : 'Booked', v: `${totals.count} ${totals.count === 1 ? 'person' : 'people'}` },
              { k: 'Paid in', v: formatMoney(totals.paid) },
              { k: 'To collect', v: formatMoney(totals.due) },
            ].map((stat) => (
              <View key={stat.k} style={{ flex: 1, borderRadius: 18, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, paddingHorizontal: 12, paddingVertical: 11, gap: 3 }}>
                <Text style={{ color: palette.muted, fontSize: 12 }}>{stat.k}</Text>
                <Text style={{ color: palette.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] }} numberOfLines={1} adjustsFontSizeToFit>{stat.v}</Text>
              </View>
            ))}
          </View>
          {list ?? (day.length === 0 ? (
            <Text style={{ color: palette.muted, fontSize: 15, lineHeight: 22, paddingVertical: 12 }}>No bookings on this day yet. Tap + to add one.</Text>
          ) : (
            <View style={{ gap: 10 }}>{day.map((booking) => <BookingCard key={booking.id} booking={booking} highlight={booking === (day.find((item) => item.status === 'in_progress'))} onPress={() => pick(booking.id)} />)}</View>
          ))}
        </ScrollView>
      </SafeAreaView>
      {/* On a phone a booking opens full screen: its details, and making or changing it in two steps. */}
      <Modal visible={content !== null} animationType="fade" onRequestClose={close}>
        <SafeAreaView style={{ flex: 1, backgroundColor: palette.page }} edges={['top', 'bottom']}>
          <View style={{ flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: 22, paddingTop: 12, paddingBottom: 8 }}>{content}</View>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

/** One booking on the phone list: time, who and what, where it stands, and a button for the next step when money is involved. */
export function BookingCard({ booking, highlight, onPress, showDate = false }: { booking: Booking; highlight?: boolean; onPress: () => void; showDate?: boolean }) {
  const palette = usePaymentsPalette();
  const { formatMoney } = useBusinessCurrency();
  const label = bookingLabel(booking);
  const step = nextBookingStep(booking);
  const off = booking.status === 'cancelled' || booking.status === 'no_show';
  const due = bookingDue(booking);
  const action = step === 'collect' || (booking.status === 'done' && due > 0) ? `Collect ${formatMoney(due)}` : step === 'deposit' ? 'Deposit received?' : step === 'check_in' && booking.date === toDateKey(new Date()) ? 'Check in' : '';
  const bar = booking.status === 'in_progress' ? FYLL_LIME : label.tone === 'awaiting' ? palette.tones.awaiting.dot : palette.outline;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={(state) => ({ flexDirection: 'row', gap: 12, padding: 14, borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: state.pressed || isHovered(state) ? palette.cardHover : palette.card, opacity: off || booking.status === 'done' && due === 0 ? 0.6 : 1 })}
    >
      <View style={{ width: 4, borderRadius: 2, backgroundColor: bar }} />
      <View style={{ width: 58, gap: 2 }}>
        <Text style={{ color: palette.text, fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{formatTime(booking.startMinutes)}</Text>
        {showDate ? <Text style={{ color: palette.faint, fontSize: 12 }}>{fromDateKey(booking.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</Text> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }} numberOfLines={1}>{booking.customerName}</Text>
        <Text style={{ color: palette.muted, fontSize: 13 }} numberOfLines={1}>{booking.serviceName}{booking.staffName ? ` with ${booking.staffName}` : ''}</Text>
        <StatusDot tone={label.tone} label={label.label} palette={palette} fontSize={13} />
        {action && !off ? (
          <View style={{ alignSelf: 'flex-start', marginTop: 6, borderRadius: 999, paddingHorizontal: 14, minHeight: 36, justifyContent: 'center', backgroundColor: highlight ? FYLL_LIME : palette.softFill }}>
            <Text style={{ color: highlight ? FYLL_LIME_INK : palette.text, fontSize: 13, fontWeight: '600' }}>{action}</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

function TeamCalendar({ bookings, team, selected, now, onOpen }: { bookings: Booking[]; team: string[]; selected?: string; now: number | null; onOpen: (id: string) => void }) {
  const palette = usePaymentsPalette();
  // Cancelled and missed bookings no longer hold a time, so they sit under the calendar instead of on it.
  const live = bookings.filter((booking) => booking.status !== 'cancelled' && booking.status !== 'no_show');
  const off = bookings.filter((booking) => !live.includes(booking));
  const named = [...new Set([...(team.length > 1 ? team : []), ...live.map((booking) => booking.staffName).filter(Boolean)])];
  const columns = live.some((booking) => !booking.staffName) || named.length === 0 ? [...named, ''] : named;
  const startHour = Math.floor(Math.min(DAY_START_MINUTES, ...live.map((booking) => booking.startMinutes)) / 60);
  const endHour = Math.ceil(Math.max(DAY_END_MINUTES, ...live.map((booking) => booking.startMinutes + booking.durationMinutes)) / 60);
  const hours = Array.from({ length: endHour - startHour }, (_, index) => startHour + index);
  const nowTop = now !== null && now >= startHour * 60 && now <= endHour * 60 ? ((now - startHour * 60) / 60) * HOUR_HEIGHT : null;
  return (
    <View style={{ gap: 16 }}>
      <View style={{ borderRadius: 26, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, overflow: 'hidden' }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ flexGrow: 1 }}>
          <View style={{ flexGrow: 1, minWidth: 70 + columns.length * 170 }}>
            <View style={{ flexDirection: 'row', height: 52, borderBottomWidth: 1, borderBottomColor: palette.border }}>
              <View style={{ width: 70 }} />
              {columns.map((name) => (
                <View key={name || 'none'} style={{ flex: 1, minWidth: 170, justifyContent: 'center', paddingHorizontal: 12, borderLeftWidth: 1, borderLeftColor: palette.hairline }}>
                  <Text style={{ color: palette.text, fontSize: 14, fontWeight: '700' }} numberOfLines={1}>{name || (named.length ? 'No one chosen' : 'All bookings')}</Text>
                </View>
              ))}
            </View>
            <View style={{ flexDirection: 'row', height: hours.length * HOUR_HEIGHT }}>
              {hours.map((hour, index) => <View key={hour} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: index * HOUR_HEIGHT, height: 1, backgroundColor: palette.hairline }} />)}
              <View style={{ width: 70 }}>
                {hours.map((hour, index) => <Text key={hour} style={{ position: 'absolute', right: 10, top: index * HOUR_HEIGHT + 5, color: palette.faint, fontSize: 12, fontVariant: ['tabular-nums'] }}>{formatTime(hour * 60)}</Text>)}
              </View>
              {columns.map((name) => (
                <View key={name || 'none'} style={{ flex: 1, minWidth: 170, borderLeftWidth: 1, borderLeftColor: palette.hairline }}>
                  {layoutColumn(live.filter((booking) => booking.staffName === name)).map(({ booking, lane, lanes }) => {
                    const label = bookingLabel(booking);
                    const height = Math.max(30, (booking.durationMinutes / 60) * HOUR_HEIGHT - 6);
                    const chosen = booking.id === selected;
                    const busy = booking.status === 'in_progress';
                    return (
                      <Pressable
                        key={booking.id}
                        accessibilityRole="button"
                        accessibilityState={{ selected: chosen }}
                        accessibilityLabel={`${booking.customerName}, ${booking.serviceName}, ${formatTime(booking.startMinutes)}, ${label.label}`}
                        onPress={() => onOpen(booking.id)}
                        style={(state) => ({ position: 'absolute', top: ((booking.startMinutes - startHour * 60) / 60) * HOUR_HEIGHT + 3, left: `${(lane / lanes) * 100}%`, width: `${100 / lanes}%`, height, paddingHorizontal: 5, opacity: state.pressed ? 0.8 : 1 })}
                      >
                        <View style={{ flex: 1, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 7, overflow: 'hidden', gap: 2, borderWidth: chosen ? 2 : 1, borderColor: chosen ? palette.text : busy ? '#B9C53A' : palette.border, backgroundColor: busy ? FYLL_LIME : label.tone === 'awaiting' ? palette.tones.awaiting.bg : label.tone === 'closed' ? palette.softFill : palette.card }}>
                          <Text style={{ color: busy ? FYLL_LIME_INK : palette.text, fontSize: 13, fontWeight: '700' }} numberOfLines={1}>{booking.customerName}</Text>
                          {height > 46 ? <Text style={{ color: busy ? FYLL_LIME_INK : palette.muted, fontSize: 12 }} numberOfLines={1}>{booking.serviceName}</Text> : null}
                          {height > 64 ? <Text style={{ color: busy ? FYLL_LIME_INK : palette.tones[label.tone].ink, fontSize: 12, fontWeight: '600' }} numberOfLines={1}>{label.label}</Text> : null}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
              {nowTop !== null ? (
                <>
                  <View pointerEvents="none" style={{ position: 'absolute', left: 70, right: 0, top: nowTop, height: 2, backgroundColor: palette.text }} />
                  <View pointerEvents="none" style={{ position: 'absolute', left: 6, top: nowTop - 10, borderRadius: 99, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: palette.text }}>
                    <Text style={{ color: palette.page, fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{formatTime(now ?? 0)}</Text>
                  </View>
                </>
              ) : null}
            </View>
          </View>
        </ScrollView>
      </View>
      {off.length ? (
        <View style={{ gap: 10 }}>
          <Text style={{ color: palette.muted, fontSize: 14 }}>Cancelled or did not come</Text>
          {off.map((booking) => <BookingCard key={booking.id} booking={booking} onPress={() => onOpen(booking.id)} />)}
        </View>
      ) : null}
    </View>
  );
}
