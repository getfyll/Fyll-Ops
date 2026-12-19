import { Redirect } from 'expo-router';

// The + in Fyll Services' tab bar opens Bookings with a new booking. This page only exists to give the tab a name.
export default function NewBookingRoute() {
  return <Redirect href="/(tabs)/bookings?new=1" />;
}
