import React from 'react';
import { ServicesInvoiceHome } from '@/components/services/ServicesInvoiceHome';

// Fyll Services' Home: always the invoice Home. Bookings, when on, add a "Today" section to it (TodayBookings in HomeExtras).
export function ServicesHome() {
  return <ServicesInvoiceHome />;
}
