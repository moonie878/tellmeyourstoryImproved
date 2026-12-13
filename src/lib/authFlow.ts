import { supabase } from './supabase'

/**
 * A ?redirect= value that is safe to send someone to after signing in: a path
 * on this site only. Anything else (another site, "//evil.com", backslashes,
 * "javascript:") gives null, and the caller falls back to the dashboard.
 */
export function safeRedirect(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw) return null
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return null
  if (/[\u0000-\u001f\u007f]/.test(raw)) return null
  try {
    const base = window.location.origin
    const url = new URL(raw, base)
    if (url.origin !== base) return null
    // Sending someone back to log in or sign up would just loop.
    if (/^\/(login|register)(\/|$)/.test(url.pathname)) return null
    return url.pathname + url.search + url.hash
  } catch {
    return null
  }
}

/** Supabase's "Email not confirmed" error, however it's reported. */
export function isEmailNotConfirmed(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false
  return error.code === 'email_not_confirmed' || /email not confirmed/i.test(error.message || '')
}

/** Sends the sign-up confirmation email again. Resolves to an error message, or '' when sent. */
export async function resendConfirmation(email: string, redirectPath: string): Promise<string> {
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: `${window.location.origin}${redirectPath}` },
  })
  if (!error) return ''
  if (error.status === 429 || /rate limit|security purposes|seconds/i.test(error.message)) {
    return 'We sent one very recently. Please wait a minute, then try again.'
  }
  return "We couldn't send it just now. Please try again in a moment."
}
