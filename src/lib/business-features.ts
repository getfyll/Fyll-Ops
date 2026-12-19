import { supabase } from '@/lib/supabase';
import { normalizeMerchantFeatureSwitches } from '@/lib/feature-access';

// Saves the business owner's own on/off switch for one tool (businesses.data.enabledFeatures).
// Callers should refresh ['businessSettings'] afterwards.
export async function setMerchantFeature(businessId: string, key: string, value: boolean): Promise<void> {
  const { data: row, error: readError } = await supabase.from('businesses').select('data').eq('id', businessId).maybeSingle();
  if (readError) throw readError;
  const existing = (row?.data as Record<string, unknown> | null) ?? {};
  const switches = { ...normalizeMerchantFeatureSwitches(existing.enabledFeatures), [key]: value };
  const { error: writeError } = await supabase.from('businesses').update({ data: { ...existing, enabledFeatures: switches } }).eq('id', businessId);
  if (writeError) throw writeError;
}
