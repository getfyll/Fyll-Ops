import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Lets a signed-in user permanently delete their own Fyll login (required by
// Apple App Store guideline 5.1.1(v)). Removes their profile row and auth user.
// Business records (orders, products, etc.) belong to the team and are kept.

const SUPABASE_URL = (Deno.env.get('SUPABASE_URL') ?? '').trim()
const SUPABASE_SERVICE_ROLE_KEY = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '').trim()

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' })

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return json(401, { error: 'Not signed in' })

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data, error } = await admin.auth.getUser(token)
  if (error || !data?.user) return json(401, { error: 'Not signed in' })
  const userId = data.user.id

  const { error: profileError } = await admin.from('profiles').delete().eq('id', userId)
  if (profileError) console.error('delete-account: profile delete failed', profileError)

  const { error: deleteError } = await admin.auth.admin.deleteUser(userId)
  if (deleteError) {
    console.error('delete-account: auth delete failed', deleteError)
    return json(500, { error: 'Could not delete account. Please contact support.' })
  }

  return json(200, { ok: true })
})
