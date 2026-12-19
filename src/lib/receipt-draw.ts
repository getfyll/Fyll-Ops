import type { ReceiptSpec } from '@/lib/receipt-image';

// Phones (native): the receipt picture is web only for now, while the iPhone app is in App Review.
// receipt-draw.web.ts draws it in the browser.
export async function drawReceiptImage(_spec: ReceiptSpec, _formatMoney: (value: number) => string): Promise<Blob | null> {
  return null;
}
