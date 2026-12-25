import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import useAuthStore from '@/lib/state/auth-store';
import { supabase } from '@/lib/supabase';
import type { RecordKind } from '@/lib/customer-records';

// How a Fyll Services business is set up: what kind of business it is, which customer details it keeps
// (one kind, chosen in settings: measurements for a fashion designer, dietary needs for a chef, or one it made), and whether
// it uses bookings. Saved in businesses.data.servicesSetup. A business that has never chosen keeps the
// layout it had before (bookings on, every built-in detail shown).

export type ServicesBusinessType = 'fashion' | 'chef' | 'beauty' | 'other';

export interface ServicesSetup {
  type: ServicesBusinessType | null; // null until the business picks one
  details: string[]; // the one record kind customers show, such as 'measurements' or a made one's slug
  customKinds: RecordKind[]; // details it named itself (only the one in `details` shows)
  bookings: boolean;
}

export const SERVICES_BUSINESS_TYPES: { type: ServicesBusinessType; title: string; detail: string; details: string[] }[] = [
  { type: 'fashion', title: 'Fashion designer or tailor', detail: 'Save each customer’s measurements', details: ['measurements'] },
  { type: 'chef', title: 'Chef or caterer', detail: 'Save allergies and what they eat', details: ['dietary'] },
  { type: 'beauty', title: 'Hair, nails or beauty', detail: 'Save hair or nail details', details: ['hair'] },
  { type: 'other', title: 'Something else', detail: 'Pick or make what you save', details: [] },
];

const ALL_BUILT_IN = ['measurements', 'dietary', 'hair', 'nails'];

/** Before a business picks, everything stays as it was: bookings on and every built-in detail shown. */
export const LEGACY_SETUP: ServicesSetup = { type: null, details: ALL_BUILT_IN, customKinds: [], bookings: true };

const strings = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim() !== '') : []);

export const normalizeServicesSetup = (value: unknown): ServicesSetup => {
  if (!value || typeof value !== 'object') return LEGACY_SETUP;
  const raw = value as Record<string, unknown>;
  const type = SERVICES_BUSINESS_TYPES.some((item) => item.type === raw.type) ? (raw.type as ServicesBusinessType) : null;
  if (!type) return LEGACY_SETUP;
  const customKinds = Array.isArray(raw.customKinds)
    ? raw.customKinds.flatMap((item): RecordKind[] => {
      if (!item || typeof item !== 'object') return [];
      const kind = item as Record<string, unknown>;
      if (typeof kind.kind !== 'string' || typeof kind.name !== 'string') return [];
      return [{ kind: kind.kind, name: kind.name, numeric: false, fields: strings(kind.fields) }];
    })
    : [];
  // One detail per business: the first one it had chosen.
  return { type, details: strings(raw.details).slice(0, 1), customKinds, bookings: raw.bookings === true };
};

/** The setup a business gets when it picks its type. */
export const setupForType = (type: ServicesBusinessType, current: ServicesSetup): ServicesSetup => ({
  type,
  details: SERVICES_BUSINESS_TYPES.find((item) => item.type === type)?.details ?? [],
  customKinds: current.customKinds,
  bookings: current.type ? current.bookings : false,
});

const useBusinessId = () => useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
const setupKey = (businessId: string | null) => ['services-setup', businessId] as const;

export function useServicesSetup() {
  const businessId = useBusinessId();
  const query = useQuery({
    queryKey: setupKey(businessId),
    enabled: Boolean(businessId),
    staleTime: 60_000,
    queryFn: async (): Promise<ServicesSetup> => {
      const { data, error } = await supabase.from('businesses').select('data').eq('id', businessId!).maybeSingle();
      if (error) throw error;
      return normalizeServicesSetup((data?.data as Record<string, unknown> | null)?.servicesSetup);
    },
  });
  return { setup: query.data ?? LEGACY_SETUP, isLoading: query.isLoading, isReady: query.isSuccess };
}

/** Reads the business row again just before writing, so other settings saved meanwhile are kept. */
export function useSaveServicesSetup() {
  const businessId = useBusinessId();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (change: (current: ServicesSetup) => ServicesSetup) => {
      if (!businessId) throw new Error('Sign in again to save this.');
      const { data: row, error: readError } = await supabase.from('businesses').select('data').eq('id', businessId).maybeSingle();
      if (readError) throw readError;
      if (!row) throw new Error('Business not found.');
      const existing = (row.data as Record<string, unknown> | null) ?? {};
      const next = change(normalizeServicesSetup(existing.servicesSetup));
      const { data: saved, error: writeError } = await supabase
        .from('businesses')
        .update({ data: { ...existing, servicesSetup: next } })
        .eq('id', businessId)
        .select('id');
      if (writeError) throw writeError;
      if (!saved?.length) throw new Error('Only the owner can change this.');
      return next;
    },
    onSuccess: (next) => { client.setQueryData(setupKey(businessId), next); },
  });
}
