/**
 * Storyteller invite: one place for the link, the message and the share URLs,
 * used by the first screen of a new story (SendFirstQuestion.vue) and the
 * invite window on the dashboard (StorytellerInviteModal.vue).
 */
import { supabase } from './supabase'

const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'https://tellmeyourstoryimproved.onrender.com'

export interface StorytellerLink {
  id: string
  project_id: string
  token: string
  storyteller_name: string
  storyteller_email: string | null
  from_name: string
  prompt_day: number | null
  paused: boolean
  created_at?: string
  last_prompted_at?: string | null
  last_owner_notified_at?: string | null
  // Added by server/sql/storyteller_links_invite.sql. Undefined until it is run.
  shared_via?: string | null
  shared_at?: string | null
  first_answered_at?: string | null
  emails_stopped_at?: string | null
}

export type ShareChannel = 'whatsapp' | 'sms' | 'email' | 'copy'

export function newToken(): string {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function linkUrl(token: string): string {
  return `${window.location.origin}/tell/${token}`
}

/** The default message, in the family's own words. Editable before sending. */
export function defaultMessage(storytellerName: string, fromName: string, url: string): string {
  // "them" is what older links saved when no name was given.
  const name = storytellerName.trim()
  const to = name && name !== 'them' ? name : 'there'
  const from = fromName.trim()
  return `Hi ${to}, I'd love to hear your stories properly, the ones I've never asked about. ` +
    `Here's the first question. There's no app or password, and you can just talk: ${url}` +
    (from ? ` Love, ${from} x` : '')
}

export function whatsAppHref(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`
}

/** `sms:?&body=` opens the messages app with the text filled in on iPhone and Android. */
export function smsHref(message: string): string {
  return `sms:?&body=${encodeURIComponent(message)}`
}

/** Today's weekday in the UK, 0 = Sunday: the default day for weekly questions. */
export function ukWeekday(): number {
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(
    new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'Europe/London' }).format(new Date()),
  )
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** True once the storyteller has answered at least once. */
export function hasStorytellerAnswered(link: StorytellerLink | null): boolean {
  return !!(link && (link.first_answered_at || link.last_owner_notified_at))
}

export async function getLink(projectId: string): Promise<StorytellerLink | null> {
  const { data } = await supabase.from('storyteller_links').select('*').eq('project_id', projectId).maybeSingle()
  return (data as StorytellerLink) || null
}

export async function createLink(input: {
  projectId: string
  storytellerName: string
  fromName: string
  email?: string | null
  promptDay?: number | null
}): Promise<StorytellerLink> {
  const email = input.email?.trim() || null
  const { data, error } = await supabase
    .from('storyteller_links')
    .insert({
      project_id: input.projectId,
      token: newToken(),
      storyteller_name: input.storytellerName,
      from_name: input.fromName,
      storyteller_email: email,
      prompt_day: email ? (input.promptDay ?? null) : null,
    })
    .select()
    .single()
  if (error) throw error
  return data as StorytellerLink
}

export async function updateLink(id: string, patch: Partial<StorytellerLink>): Promise<StorytellerLink | null> {
  const { data, error } = await supabase.from('storyteller_links').update(patch).eq('id', id).select().maybeSingle()
  if (error) throw error
  return (data as StorytellerLink) || null
}

/**
 * Notes which button was tapped. Best effort: it never blocks sharing, and it
 * does nothing until the SQL adding shared_via / shared_at has been run.
 */
export async function markShared(id: string, channel: ShareChannel): Promise<void> {
  try {
    await supabase.from('storyteller_links').update({ shared_via: channel, shared_at: new Date().toISOString() }).eq('id', id)
  } catch {
    // not essential
  }
}

/** Emails the storyteller their first question now (the server sends it). */
export async function sendInviteEmail(linkId: string): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession()
  const r = await fetch(`${SERVER_URL}/storyteller-links/${linkId}/invite`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session?.access_token || ''}` },
  })
  if (!r.ok) {
    const body = await r.json().catch(() => ({}))
    throw new Error(body.error || "Couldn't send the email. Please try again.")
  }
}

/**
 * Has this account redeemed a gift? A gift recipient tells their own story,
 * so they must never get "Send Mum her first question".
 *
 * Asks the database function is_gift_recipient() (server/sql/
 * storyteller_links_invite.sql), which answers only true/false for the
 * signed-in account. Anything other than a clear false (the SQL not run yet,
 * an error, no session) counts as a gift recipient, so the screen shown is
 * the safe one: the guided first question, exactly as before.
 */
export async function isGiftRecipient(): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('is_gift_recipient')
    if (error) return true
    return data !== false
  } catch {
    return true
  }
}
