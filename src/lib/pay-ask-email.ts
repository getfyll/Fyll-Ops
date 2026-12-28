import { supabase } from '@/lib/supabase';

// Whether the business's pay pages ask customers for an email (businesses.data.payAskEmail).
// On unless the business switched it off: many customers would rather get everything on WhatsApp.
// The pay page loaders (get_social_checkout_public, get_fyll_pay_public) pass it to the page as askEmail.
export const payAskEmailKey = (businessId: string | null) => ['pay-ask-email', businessId] as const;

export async function fetchPayAskEmail(businessId: string): Promise<boolean> {
  const { data, error } = await supabase.from('businesses').select('data').eq('id', businessId).maybeSingle();
  if (error) throw error;
  return (data?.data as Record<string, unknown> | null)?.payAskEmail !== false;
}

export async function savePayAskEmail(businessId: string, on: boolean): Promise<void> {
  // Read, then write back the whole data object, so other settings saved since aren't lost.
  const { data, error } = await supabase.from('businesses').select('data').eq('id', businessId).maybeSingle();
  if (error) throw error;
  const existing = (data?.data as Record<string, unknown> | null) ?? {};
  const { error: writeError } = await supabase.from('businesses').update({ data: { ...existing, payAskEmail: on } }).eq('id', businessId);
  if (writeError) throw writeError;
}
