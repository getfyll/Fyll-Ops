// The customer's receipt lives on Fyll Pay (pay.fyll.app/r/{code}), drawn from the live payment link once it is confirmed.
// The receipt picture's "Scan to verify" QR opens it, so anyone can check a receipt is real.
export const FYLL_PAY_RECEIPT_ORIGIN = 'https://pay.fyll.app';

export const buildReceiptUrl = (code: string) => `${FYLL_PAY_RECEIPT_ORIGIN}/r/${encodeURIComponent(code.trim())}`;

