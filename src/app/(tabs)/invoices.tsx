import React from 'react';
import { Redirect } from 'expo-router';
import { InvoicesScreen } from '@/components/services/InvoicesScreen';
import { useIsServices } from '@/lib/services-api';

// Fyll Services' Invoices. Other businesses send quotes from Payments instead.
export default function InvoicesRoute() {
  return useIsServices() ? <InvoicesScreen /> : <Redirect href="/(tabs)" />;
}
