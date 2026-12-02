import { BricolageGrotesque_600SemiBold, useFonts } from '@expo-google-fonts/bricolage-grotesque';

export function useBricolageButtonLabel() {
  const [loaded] = useFonts({ BricolageGrotesque_600SemiBold });

  return {
    fontFamily: loaded ? 'BricolageGrotesque_600SemiBold' : undefined,
    fontWeight: loaded ? '400' as const : '600' as const,
  };
}
