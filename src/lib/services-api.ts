import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { findClashes, type Booking } from '@/lib/bookings';
import type { CustomerRecord } from '@/lib/customer-records';
import { POLL_MS } from '@/lib/polling';
import useAuthStore from '@/lib/state/auth-store';
import { supabase } from '@/lib/supabase';
import { supabaseData } from '@/lib/supabase/data';
import { useBusinessSettings } from '@/hooks/useBusinessSettings';
import { isOnServicesHost } from '@/lib/services-host';

// Staff-side access to the two Fyll Services tables.
const BOOKINGS = 'service_bookings';
const RECORDS = 'customer_records';

export class FriendlyError extends Error {}
export const errorText = (error: unknown) =>
  error instanceof FriendlyError ? error.message : 'That did not save. Check your connection and try again.';

/**
 * Fyll Services is switched on per business from the Fyll console.
 * On services.fyll.app the app assumes Services until the business's settings arrive, so a refresh
 * never flashes the Fyll Ops dashboard first. A business without Services then gets the usual notice.
 */
export const useIsServices = () => {
  const { featureAccess, isLoading } = useBusinessSettings();
  const businessId = useAuthStore((s) => s.businessId);
  if (featureAccess.bookings === true) return true;
  return isOnServicesHost() && (isLoading || !businessId);
};

const useBusinessId = () => useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);

const fetchRows = async <T extends { id: string; businessId: string }>(table: string, businessId: string): Promise<T[]> => {
  const rows = await supabaseData.fetchCollection<T>(table, businessId, { orderBy: 'updated_at' });
  return rows.map((row) => ({ ...row.data, id: row.id, businessId }));
};

const fetchRow = async <T>(table: string, businessId: string, id: string): Promise<T | null> => {
  const { data, error } = await supabase.from(table).select('data').eq('business_id', businessId).eq('id', id).maybeSingle();
  if (error) throw error;
  return (data?.data as T | undefined) ?? null;
};

export function useBookings() {
  const businessId = useBusinessId();
  return useQuery({
    queryKey: [BOOKINGS, businessId],
    enabled: Boolean(businessId),
    queryFn: () => fetchRows<Booking>(BOOKINGS, businessId!),
    refetchInterval: POLL_MS.quotes,
  });
}

export function useCustomerRecords() {
  const businessId = useBusinessId();
  return useQuery({
    queryKey: [RECORDS, businessId],
    enabled: Boolean(businessId),
    queryFn: () => fetchRows<CustomerRecord>(RECORDS, businessId!),
  });
}

/** Puts a saved row into the cached list straight away, so the screen never waits for a refetch. */
const useSavedRow = <T extends { id: string }>(table: string) => {
  const client = useQueryClient();
  const businessId = useBusinessId();
  return (saved: T) => {
    client.setQueryData<T[]>([table, businessId], (rows) => [saved, ...(rows ?? []).filter((row) => row.id !== saved.id)]);
    void client.invalidateQueries({ queryKey: [table, businessId] });
  };
};

/** Saves a new or moved booking, after checking that nobody else has just taken the time. */
export function useSaveBooking() {
  const businessId = useBusinessId();
  const onSuccess = useSavedRow<Booking>(BOOKINGS);
  return useMutation({
    mutationFn: async ({ id, build }: { id: string; build: (current: Booking | null) => Booking }) => {
      if (!businessId) throw new FriendlyError('Sign in again to save this.');
      const latest = await fetchRows<Booking>(BOOKINGS, businessId);
      const next = { ...build(latest.find((booking) => booking.id === id) ?? null), id, businessId, updatedAt: new Date().toISOString() };
      if (findClashes(latest, next).length) throw new FriendlyError('That time has just been taken. Pick another one.');
      await supabaseData.upsertCollection(BOOKINGS, businessId, [next]);
      return next;
    },
    onSuccess,
  });
}

/** Changes a booking starting from the saved copy, so a payment recorded on another phone is not lost. */
export function useChangeBooking() {
  const businessId = useBusinessId();
  const onSuccess = useSavedRow<Booking>(BOOKINGS);
  return useMutation({
    mutationFn: async ({ id, change }: { id: string; change: (current: Booking) => Booking }) => {
      if (!businessId) throw new FriendlyError('Sign in again to save this.');
      const current = await fetchRow<Booking>(BOOKINGS, businessId, id);
      if (!current) throw new FriendlyError('This booking could not be found.');
      const next = { ...change(current), id, businessId, updatedAt: new Date().toISOString() };
      await supabaseData.upsertCollection(BOOKINGS, businessId, [next]);
      return next;
    },
    onSuccess,
  });
}

/** Saves a dated version on top of the latest saved copy of this customer's record. */
export function useSaveCustomerRecord() {
  const businessId = useBusinessId();
  const onSuccess = useSavedRow<CustomerRecord>(RECORDS);
  return useMutation({
    mutationFn: async ({ id, build }: { id: string; build: (current: CustomerRecord | undefined, businessId: string) => { record: CustomerRecord } | { error: string } }) => {
      if (!businessId) throw new FriendlyError('Sign in again to save this.');
      const current = await fetchRow<CustomerRecord>(RECORDS, businessId, id);
      const result = build(current ?? undefined, businessId);
      if ('error' in result) throw new FriendlyError(result.error);
      await supabaseData.upsertCollection(RECORDS, businessId, [result.record]);
      return result.record;
    },
    onSuccess,
  });
}
