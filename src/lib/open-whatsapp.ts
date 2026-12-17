import { Linking, Platform, Share } from 'react-native';
import { buildWhatsAppUrl } from '@/lib/quotes';

/** Opens WhatsApp with the message ready (and the chat, when there is a number). Falls back to the share sheet. */
export async function openWhatsApp(phone: string | undefined, message: string): Promise<void> {
  const url = buildWhatsAppUrl(phone ?? '', message);
  if (Platform.OS === 'web') {
    window.open(url, '_blank', 'noopener');
    return;
  }
  try {
    await Linking.openURL(url);
  } catch {
    await Share.share({ message }).catch(() => undefined);
  }
}
