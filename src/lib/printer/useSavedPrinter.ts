import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { getSavedPrinter, type SavedPrinter } from './ble-printer';

/** The Bluetooth label printer saved on this device, re-read whenever the screen comes into view. */
export function useSavedPrinter(): SavedPrinter | null {
  const [printer, setPrinter] = useState<SavedPrinter | null>(null);
  useFocusEffect(useCallback(() => {
    let active = true;
    void getSavedPrinter().then((saved) => { if (active) setPrinter(saved); });
    return () => { active = false; };
  }, []));
  return printer;
}
