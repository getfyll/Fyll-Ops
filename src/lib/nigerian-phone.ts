// Get started: Nigerian WhatsApp numbers typed any way ("0803 555 0142", "803...", "+234...") become +2348035550142.
export function normalizeNigerianPhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('234')) return `+${digits}`;
  if (digits.startsWith('0')) return `+234${digits.slice(1)}`;
  return `+234${digits}`;
}

export const isNigerianMobile = (value: string) => /^\+234[789][01]\d{8}$/.test(normalizeNigerianPhone(value));
