import { BusinessConsoleCard } from '@/components/home/BusinessConsoleCard';
import React, { useMemo } from 'react';
import { ImageBackground, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { SkeletonBox } from '@/components/SkeletonLoader';
import { usePaymentsPalette } from '@/components/payments/payments-ui';
import { BookingCard } from '@/components/services/BookingsScreen';
import { DayMoney } from '@/components/services/DayMoney';
import { ServicesButton, TextButton } from '@/components/services/services-ui';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { needsAttention, nextUp, sortBookings, toDateKey } from '@/lib/bookings';
import { useBookings } from '@/lib/services-api';
import { useServicesSetup } from '@/lib/services-setup';
import { ServicesInvoiceHome, ServicesSetupPrompt } from '@/components/services/ServicesInvoiceHome';
import useAuthStore from '@/lib/state/auth-store';
import { useBreakpoint } from '@/lib/useBreakpoint';
import { useTabBarHeight } from '@/lib/useTabBarHeight';

const field = require('../../../assets/fyll-field-phone.jpg');

const greeting = (hour: number) => (hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening');

// Fyll Services' Home. Without bookings it is about invoices; with them, today's bookings.
export function ServicesHome() {
  const palette = usePaymentsPalette();
  const { setup, isLoading } = useServicesSetup();
  if (isLoading) return <View style={{ flex: 1, backgroundColor: palette.page }} />;
  return setup.bookings ? <BookingsHome /> : <ServicesInvoiceHome />;
}

// With bookings: today's money, who is next, and what needs you. Everything else is one tap away.
function BookingsHome() {
  const palette = usePaymentsPalette();
  const router = useRouter();
  const { isMobile, isDesktop } = useBreakpoint();
  const tabBarHeight = useTabBarHeight();
  const { businessName } = useBusinessSettings();
  const firstName = useAuthStore((s) => s.currentUser?.name?.trim().split(/\s+/)[0] ?? '');
  const query = useBookings();
  const bookings = useMemo(() => query.data ?? [], [query.data]);
  const now = new Date();
  const today = useMemo(() => sortBookings(bookings.filter((booking) => booking.date === toDateKey(now))), [bookings, now.getDate()]); // eslint-disable-line react-hooks/exhaustive-deps
  const next = nextUp(bookings, now);
  const attention = needsAttention(bookings, now).filter((booking) => booking.id !== next?.id).slice(0, 5);
  const openBooking = (id: string) => router.push(`/(tabs)/bookings?open=${encodeURIComponent(id)}` as never);
  const newBooking = () => router.push('/(tabs)/bookings?new=1' as never);
  const dateText = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const title = `${greeting(now.getHours())}${firstName ? `, ${firstName}` : ''}`;

  const sectionTitle = (text: string, action?: React.ReactNode) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <Text style={{ color: palette.text, fontSize: 17, fontWeight: '600' }}>{text}</Text>
      {action}
    </View>
  );

  const body = query.isLoading ? (
    <View style={{ gap: 12 }}>{[0, 1, 2].map((key) => <SkeletonBox key={key} width="100%" height={72} />)}</View>
  ) : query.isError && !query.data ? (
    <View style={{ gap: 12, alignItems: 'flex-start' }}>
      <Text style={{ color: palette.text, fontSize: 15 }}>Could not load your bookings. Check your connection.</Text>
      <ServicesButton kind="plain" label="Try again" onPress={() => { void query.refetch(); }} />
    </View>
  ) : (
    <>
      <DayMoney bookings={today} />
      <View style={{ flexDirection: isDesktop ? 'row' : 'column', gap: 22, alignItems: 'flex-start' }}>
        <View style={{ flex: isDesktop ? 1 : undefined, width: isDesktop ? undefined : '100%', gap: 10 }}>
          {sectionTitle('Next up', <TextButton label="See today" onPress={() => router.push('/(tabs)/bookings' as never)} />)}
          {next ? <BookingCard booking={next} highlight onPress={() => openBooking(next.id)} /> : (
            <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, padding: 18, gap: 4 }}>
              <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>{today.length ? 'You are done for today' : 'Nobody booked today'}</Text>
              <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>Tap New booking to add someone.</Text>
            </View>
          )}
        </View>
        <View style={{ flex: isDesktop ? 1 : undefined, width: isDesktop ? undefined : '100%', gap: 10 }}>
          {sectionTitle('Needs you')}
          {attention.length ? attention.map((booking) => <BookingCard key={booking.id} booking={booking} showDate onPress={() => openBooking(booking.id)} />) : (
            <View style={{ borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.card, padding: 18 }}>
              <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>No deposits or balances waiting. Nice.</Text>
            </View>
          )}
        </View>
      </View>
    </>
  );

  return (
    <View style={{ flex: 1, backgroundColor: palette.page }}>
      <SafeAreaView style={{ flex: 1 }} edges={isDesktop ? [] : ['top']}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isLoading} onRefresh={() => { void query.refetch(); }} tintColor={palette.muted} />}
          contentContainerStyle={{ paddingHorizontal: isMobile ? 16 : 32, paddingTop: isDesktop ? 28 : 12, paddingBottom: isDesktop ? 48 : tabBarHeight + 24, gap: 22, width: '100%', maxWidth: 1180 }}
        >
          {isMobile ? (
            <ImageBackground source={field} resizeMode="cover" style={{ borderRadius: 26, overflow: 'hidden', minHeight: 168, justifyContent: 'flex-end' }}>
              <LinearGradient pointerEvents="none" colors={['rgba(20,20,20,0)', 'rgba(20,20,20,0.35)']} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
              <View style={{ margin: 12, borderRadius: 20, padding: 14, gap: 12, backgroundColor: 'rgba(20,20,20,0.45)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)' }}>
                <View style={{ gap: 2 }}>
                  <Text style={{ color: '#FFFFFF', fontSize: 22, fontWeight: '700', letterSpacing: -0.5 }} numberOfLines={1}>{title}</Text>
                  <Text style={{ color: 'rgba(255,255,255,0.82)', fontSize: 14 }} numberOfLines={1}>{dateText}{businessName ? `, ${businessName}` : ''}</Text>
                </View>
                <ServicesButton label="New booking" Icon={Plus} onPress={newBooking} />
              </View>
            </ImageBackground>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
              <View style={{ gap: 6 }}>
                <Text style={{ color: palette.text, fontSize: 34, fontWeight: '700', letterSpacing: -1.2 }}>{title}</Text>
                <Text style={{ color: palette.muted, fontSize: 15 }}>{dateText}{businessName ? `, ${businessName}` : ''}</Text>
              </View>
              <ServicesButton label="New booking" Icon={Plus} onPress={newBooking} />
            </View>
          )}
          <ServicesSetupPrompt />
          <BusinessConsoleCard />
          {body}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
