import { Redirect } from 'expo-router';

// services.fyll.app/dashboard: a plain address for the signed-in home, so "/" can be a landing page.
export default function DashboardRoute() {
  return <Redirect href="/(tabs)" />;
}
