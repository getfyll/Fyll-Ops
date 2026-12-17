import { DEFAULT_DURATION_MINUTES, formatDuration, parseDurationMinutes } from '@/lib/bookings';
import { normalizeProductType } from '@/lib/product-utils';
import type { Product, ServiceField } from '@/lib/state/fyll-store';

// The four things Fyll Services needs to know about a service, read from the same service records Fyll Ops uses.
export interface ServiceDetails { id: string; name: string; price: number; deposit: number; durationMinutes: number; active: boolean }

const isDurationField = (field: ServiceField) => field.id === 'duration' || field.label.trim().toLowerCase() === 'duration';

export const serviceDetails = (product: Product): ServiceDetails | null => {
  if (normalizeProductType(product.productType) !== 'service' || product.isArchived) return null;
  const duration = product.serviceFields?.find(isDurationField);
  return {
    id: product.id,
    name: product.name,
    price: product.variants?.[0]?.sellingPrice ?? 0,
    deposit: product.serviceDeposit ?? 0,
    durationMinutes: parseDurationMinutes(duration?.defaultValue ?? duration?.value) ?? DEFAULT_DURATION_MINUTES,
    active: !product.isDiscontinued,
  };
};

export const withDuration = (fields: ServiceField[] | undefined, minutes: number): ServiceField[] => [
  ...(fields ?? []).filter((field) => !isDurationField(field)),
  { id: 'duration', label: 'Duration', type: 'Text', defaultValue: formatDuration(minutes) },
];
