import { supabase } from './supabase'

/**
 * The signed-in user's token for our own server: /transcribe, /writing-assist
 * and the Lulu endpoints refuse calls without it (December 2026).
 */
export async function authHeaders(extra: Record<string, string> = {}): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  return token ? { ...extra, Authorization: `Bearer ${token}` } : { ...extra }
}
