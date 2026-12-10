import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { getSavedPrinter, subscribePrinterChanges, type PrinterRole, type SavedPrinter } from './ble-printer';

/** The Bluetooth label printer for this kind of label, kept up to date when it is changed. */
export function useSavedPrinter(role: PrinterRole = 'shipping'): SavedPrinter | null {
  const [printer, setPrinter] = useState<SavedPrinter | null>(null);
  const refresh = useCallback(() => {
    let active = true;
    void getSavedPrinter(role).then((saved) => { if (active) setPrinter(saved); });
    return () => { active = false; };
  }, [role]);
  useFocusEffect(refresh);
  useEffect(() => subscribePrinterChanges(() => { refresh(); }), [refresh]);
  return printer;
}
