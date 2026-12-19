import * as Clipboard from 'expo-clipboard';
import { openWhatsApp } from '@/lib/open-whatsapp';

export type ReceiptSendResult = 'shared' | 'saved' | 'cancelled';

/** Saves the receipt picture to the computer or phone (browser download). */
export function saveReceiptPicture(blob: Blob, fileName: string) {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Phones: the share sheet with the picture and the message together, so the seller picks WhatsApp and the chat.
 * Computers (no file sharing): the picture is saved and WhatsApp opens with the message typed.
 * The message is always copied too: WhatsApp on iPhone sometimes drops the text that comes with a picture.
 */
export async function sendReceiptPicture({ blob, fileName, message, phone }: { blob: Blob; fileName: string; message: string; phone?: string }): Promise<ReceiptSendResult> {
  await Clipboard.setStringAsync(message).catch(() => undefined);
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { canShare?: (data: ShareData) => boolean }) : null;
  const file = typeof File !== 'undefined' ? new File([blob], fileName, { type: 'image/png' }) : null;
  if (nav?.share && file && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], text: message });
      return 'shared';
    } catch (error) {
      if ((error as { name?: string })?.name === 'AbortError') return 'cancelled';
      // Some browsers refuse files at the last moment: fall through to save + WhatsApp.
    }
  }
  saveReceiptPicture(blob, fileName);
  await openWhatsApp(phone, message);
  return 'saved';
}
