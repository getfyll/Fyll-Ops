import { Redirect } from 'expo-router';

// The + in Fyll Services' tab bar (when bookings are off) opens a new invoice. This page only names the tab.
export default function NewInvoiceRoute() {
  return <Redirect href={'/invoice/new' as never} />;
}
