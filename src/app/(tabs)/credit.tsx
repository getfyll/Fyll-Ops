import { Redirect } from 'expo-router';
import { LiteCredit } from '@/components/lite/LiteCredit';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';

// Fyll Lite's Credit tab: who owes, how much and when. Only Lite has it.
export default function CreditTab() {
  const { isLite } = useBusinessSettings();
  return isLite ? <LiteCredit /> : <Redirect href="/(tabs)" />;
}
