// Old full-page link: opens the label printer pop-up instead and returns to the page before.
import { useEffect } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { openPrinterSheet } from '@/components/printer/PrinterSettingsSheet';

export default function PrinterSettingsRoute() {
  const router = useRouter();
  const { role } = useLocalSearchParams<{ role?: string }>();
  useEffect(() => {
    openPrinterSheet(role === 'product' ? 'product' : 'shipping');
    if (router.canGoBack()) router.back();
    else router.replace('/fyll-print' as never);
  }, [role, router]);
  return null;
}
