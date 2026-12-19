import { supabase } from '@/lib/supabase';

// Adds fields to businesses.data without touching the rest (same read-then-merge as saveAppMode).
export async function mergeBusinessData(businessId: string, patch: Record<string, unknown>): Promise<void> {
  const { data: row, error: readError } = await supabase.from('businesses').select('data').eq('id', businessId).maybeSingle();
  if (readError) throw readError;
  if (!row) throw new Error('Business not found.');
  const existing = (row.data as Record<string, unknown> | null) ?? {};
  const { data: saved, error: writeError } = await supabase
    .from('businesses')
    .update({ data: { ...existing, ...patch } })
    .eq('id', businessId)
    .select('id');
  if (writeError) throw writeError;
  if (!saved?.length) throw new Error('You do not have permission to change this.');
}
