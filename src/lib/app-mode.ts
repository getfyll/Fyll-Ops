import { isBusinessFeatureEnabled, type BusinessFeatureAccess } from '@/lib/feature-access';
import { supabase } from '@/lib/supabase';

// One app, two sizes. 'lite' shows bills, orders and customers only; 'full' is everything. Switching only changes what
// is shown: every bill, order, product and customer stays exactly where it is.
export type AppMode = 'lite' | 'full';

export const APP_MODE_NAME: Record<AppMode, string> = { lite: 'Fyll Lite', full: 'Fyll Ops' };

export const normalizeAppMode = (value: unknown): AppMode => (value === 'lite' ? 'lite' : 'full');

// Fyll Ops is the paid plan. When Fyll has it switched off for a business in the console, that business is on Lite
// whatever its own setting says.
export const resolveAppMode = (value: unknown, platformAccess: Partial<BusinessFeatureAccess> | null | undefined): AppMode => (
  isBusinessFeatureEnabled(platformAccess, 'fyllOps') ? normalizeAppMode(value) : 'lite'
);

// Where "Ask about Fyll Ops" goes. No prices in the app: plans are agreed outside it.
export const ASK_ABOUT_OPS_URL = 'https://fyll.app/support';

export async function saveAppMode(businessId: string, mode: AppMode): Promise<void> {
  const { data: row, error: readError } = await supabase.from('businesses').select('data').eq('id', businessId).maybeSingle();
  if (readError) throw readError;
  if (!row) throw new Error('Business not found.');
  const existing = (row.data as Record<string, unknown> | null) ?? {};
  const { data: saved, error: writeError } = await supabase
    .from('businesses')
    .update({ data: { ...existing, appMode: mode } })
    .eq('id', businessId)
    .select('id');
  if (writeError) throw writeError;
  if (!saved?.length) throw new Error('You do not have permission to change this.');
}
