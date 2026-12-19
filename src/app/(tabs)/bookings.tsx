import { Redirect } from 'expo-router';
import { BookingsScreen } from '@/components/services/BookingsScreen';
import { useIsServices } from '@/lib/services-api';

// Fyll Services' calendar. Other businesses never see it.
export default function BookingsRoute() {
  return useIsServices() ? <BookingsScreen /> : <Redirect href="/(tabs)" />;
}
