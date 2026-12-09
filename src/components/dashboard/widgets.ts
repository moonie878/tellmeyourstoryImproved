/*
 * Widget registry for the dashboard (/admin/today).
 * Each widget names the server route it reads (several share "today") and how
 * often it refreshes. The page fetches each route at the shortest interval of
 * the widgets on screen that use it, so hidden widgets cost nothing.
 */

export type Breakpoint = 'desktop' | 'tablet' | 'phone'
export type Item = { i: string; x: number; y: number; w: number; h: number }

export type WidgetDef = {
  id: string
  title: string
  endpoint: string | null // key in the /admin/api/dashboard/summary reply; null = drawn in the browser
  refreshSeconds: number // how fresh the server keeps it (fast layer 2 min, slow 15 min); the page asks every 2 min
  minW: number
  minH: number
  adminOnly?: boolean // ADMIN_USER_IDS only; never shown to dashboard-only users
}

export const COLS: Record<Breakpoint, number> = { desktop: 12, tablet: 6, phone: 1 }

export const WIDGETS: WidgetDef[] = [
  { id: 'today',        title: 'Today',                         endpoint: 'today',        refreshSeconds: 60,   minW: 2, minH: 4 },
  { id: 'month',        title: 'This month',                    endpoint: 'today',        refreshSeconds: 60,   minW: 2, minH: 4 },
  { id: 'conversion',   title: 'Conversion · 30 days',          endpoint: 'today',        refreshSeconds: 60,   minW: 2, minH: 3 },
  { id: 'lifetime',     title: 'Lifetime conversion',           endpoint: 'lifetime',     refreshSeconds: 600,  minW: 2, minH: 4 },
  { id: 'gifts',        title: 'Scheduled gifts',               endpoint: 'today',        refreshSeconds: 60,   minW: 3, minH: 3 },
  { id: 'stories',      title: 'Answers saved',                 endpoint: 'today',        refreshSeconds: 60,   minW: 2, minH: 3 },
  { id: 'tasks',        title: 'Tasks',                         endpoint: 'tasks',        refreshSeconds: 60,   minW: 3, minH: 4 },
  { id: 'recent',       title: 'Recent orders',                 endpoint: 'today',        refreshSeconds: 60,   minW: 3, minH: 4 },
  { id: 'revenue',      title: 'Revenue',                       endpoint: 'revenue',      refreshSeconds: 600,  minW: 4, minH: 6 },
  { id: 'product-mix',  title: 'Product mix · this month',      endpoint: 'product-mix',  refreshSeconds: 600,  minW: 3, minH: 4 },
  { id: 'funnel',       title: 'Funnel · 30 days',              endpoint: 'funnel',       refreshSeconds: 1800, minW: 3, minH: 5 },
  { id: 'story-health', title: 'Story health',                  endpoint: 'story-health', refreshSeconds: 1800, minW: 2, minH: 3 },
  { id: 'next-gifts',   title: 'Next scheduled gifts',          endpoint: 'next-gifts',   refreshSeconds: 300,  minW: 3, minH: 4 },
  { id: 'cron',         title: 'Cron health',                   endpoint: 'cron',         refreshSeconds: 60,   minW: 3, minH: 3 },
  { id: 'discounts',    title: 'Discounts & refunds · month',   endpoint: 'discounts',    refreshSeconds: 1800, minW: 2, minH: 4 },
  { id: 'countdown',    title: 'Christmas countdown',           endpoint: null,           refreshSeconds: 0,    minW: 2, minH: 3 },
  { id: 'links',        title: 'Quick links',                   endpoint: null,           refreshSeconds: 0,    minW: 2, minH: 3 },
  { id: 'traffic',      title: 'Website traffic',               endpoint: 'traffic',      refreshSeconds: 600,  minW: 3, minH: 6 },
  { id: 'email',        title: 'Email health · 7 days',         endpoint: 'email',        refreshSeconds: 1800, minW: 2, minH: 3 },
  { id: 'print',        title: 'Print orders · 60 days',        endpoint: 'print',        refreshSeconds: 1800, minW: 2, minH: 3 },
  { id: 'search',       title: 'Google search · 28 days',       endpoint: 'search',       refreshSeconds: 21600, minW: 4, minH: 8 },
  { id: 'inbox',        title: 'Inbox',                         endpoint: null,           refreshSeconds: 300,  minW: 3, minH: 6, adminOnly: true },
]

export const WIDGET_BY_ID = Object.fromEntries(WIDGETS.map((w) => [w.id, w])) as Record<string, WidgetDef>

const it = (i: string, x: number, y: number, w: number, h: number): Item => ({ i, x, y, w, h })

export const DEFAULT_LAYOUTS: Record<Breakpoint, Item[]> = {
  // 1440px wide: money across the top, chart and gifts, then the rest.
  desktop: [
    it('today', 0, 0, 3, 5), it('month', 3, 0, 3, 5), it('conversion', 6, 0, 3, 5), it('lifetime', 9, 0, 3, 5),
    it('revenue', 0, 5, 8, 8), it('gifts', 8, 5, 4, 4), it('next-gifts', 8, 9, 4, 4),
    it('tasks', 0, 13, 4, 10), it('recent', 4, 13, 4, 10), it('traffic', 8, 13, 4, 10),
    it('product-mix', 0, 23, 4, 7), it('funnel', 4, 23, 4, 7), it('stories', 8, 23, 4, 3), it('cron', 8, 26, 4, 4),
    it('discounts', 0, 30, 3, 4), it('story-health', 3, 30, 3, 4), it('email', 6, 30, 3, 4), it('print', 9, 30, 3, 4),
    it('countdown', 0, 34, 4, 3), it('links', 4, 34, 8, 3),
    it('search', 0, 37, 8, 12), it('inbox', 8, 37, 4, 12),
  ],
  tablet: [
    it('today', 0, 0, 3, 5), it('month', 3, 0, 3, 5),
    it('gifts', 0, 5, 3, 4), it('conversion', 3, 5, 3, 4),
    it('revenue', 0, 9, 6, 8),
    it('tasks', 0, 17, 3, 8), it('recent', 3, 17, 3, 8),
    it('lifetime', 0, 25, 3, 5), it('next-gifts', 3, 25, 3, 5),
    it('traffic', 0, 30, 3, 10), it('product-mix', 3, 30, 3, 10),
    it('funnel', 0, 40, 3, 7), it('cron', 3, 40, 3, 4), it('stories', 3, 44, 3, 3),
    it('discounts', 0, 47, 2, 5), it('story-health', 2, 47, 2, 5), it('email', 4, 47, 2, 5),
    it('print', 0, 52, 2, 4), it('countdown', 2, 52, 2, 4), it('links', 4, 52, 2, 4),
    it('search', 0, 56, 6, 13),
    it('inbox', 0, 69, 6, 10),
  ],
  // The desk phone: what it showed before, plus cron health. The rest can be added.
  phone: [
    it('today', 0, 0, 1, 5), it('month', 0, 5, 1, 5), it('conversion', 0, 10, 1, 3), it('gifts', 0, 13, 1, 4),
    it('stories', 0, 17, 1, 4), it('tasks', 0, 21, 1, 9), it('recent', 0, 30, 1, 7), it('cron', 0, 37, 1, 4),
  ],
}

export type Link = { label: string; url: string }

export const DEFAULT_LINKS: Link[] = [
  { label: 'Stripe', url: 'https://dashboard.stripe.com/' },
  { label: 'Supabase', url: 'https://supabase.com/dashboard' },
  { label: 'Render', url: 'https://dashboard.render.com/' },
  { label: 'Vercel', url: 'https://vercel.com/dashboard' },
  { label: 'PostHog', url: 'https://eu.posthog.com/' },
  { label: 'Resend', url: 'https://resend.com/emails' },
  { label: 'Lulu', url: 'https://developers.lulu.com/' },
  { label: 'Trustpilot', url: 'https://businessapp.b2b.trustpilot.com/' },
  { label: 'CRM', url: 'https://tellmeyourstory.uk/admin/crm' },
  { label: 'Purchases', url: 'https://tellmeyourstory.uk/admin/purchases' },
]
