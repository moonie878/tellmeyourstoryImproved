import { authHeaders } from './authHeaders'

const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'https://tellmeyourstoryimproved.onrender.com'

/**
 * ready   — what they paid for has been saved; safe to say "Payment successful".
 * pending — the payment check answered, but not yet (webhook still on its way).
 * error   — the check itself failed (404/500/network); we can't tell either way.
 */
export type PaymentWait = 'ready' | 'pending' | 'error'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * After Stripe sends someone back, asks the server every 2 seconds (for up to
 * about 20) whether the webhook has granted what they bought. Never throws.
 * A 4xx other than 429 won't change by asking again, so it stops at once.
 */
export async function waitForPayment(
  sessionId: string,
  { timeoutMs = 20_000, intervalMs = 2_000 } = {},
): Promise<PaymentWait> {
  if (!sessionId) return 'error'
  const deadline = Date.now() + timeoutMs
  let last: PaymentWait = 'pending'
  for (;;) {
    try {
      const res = await fetch(`${SERVER_URL}/payment-status?session_id=${encodeURIComponent(sessionId)}`, {
        headers: await authHeaders(),
        signal: AbortSignal.timeout(8_000),
      })
      if (res.ok) {
        const data = await res.json().catch(() => null)
        if (data?.ready === true) return 'ready'
        last = data && data.ready === false ? 'pending' : 'error'
      } else {
        last = 'error'
        if (res.status >= 400 && res.status < 500 && res.status !== 429) return 'error'
      }
    } catch {
      last = 'error'
    }
    if (Date.now() + intervalMs > deadline) return last
    await sleep(intervalMs)
  }
}
