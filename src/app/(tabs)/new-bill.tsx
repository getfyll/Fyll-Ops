import { Redirect } from 'expo-router';

// The + in Fyll Lite's tab bar opens New bill. This page only exists to give the tab a name.
export default function NewBillRoute() {
  return <Redirect href="/social-checkout/new" />;
}
