import { ref } from 'vue'
import { supabase } from './supabase'
import { authHeaders } from './authHeaders'

export interface ShippingAddress {
  name: string
  street1: string
  street2?: string
  city: string
  state?: string
  postcode: string
  country_code: string
  phone_number: string
  email: string
}

export interface PrintOrderResult {
  success: boolean
  lulu_print_job_id?: string
  status?: string
  error?: string
}

const BACKEND_URL     = import.meta.env.VITE_API_BASE_URL as string

/** An error the server wrote for the customer to read. */
class PrintOrderError extends Error {}
const POD_PACKAGE_ID  = '0600X0900.FC.STD.PB.080CW444.MXX'

async function uploadBlob(blob: Blob, path: string): Promise<string> {
  const { error } = await supabase.storage
    .from('story-exports')
    .upload(path, blob, { contentType: 'application/pdf', upsert: true })

  if (error) throw new Error(`Upload failed: ${error.message}`)

  const { data: { publicUrl } } = supabase.storage
    .from('story-exports')
    .getPublicUrl(path)

  return publicUrl
}

export function useLuluPrint() {
  const isOrdering  = ref(false)
  const orderStatus = ref('')
  const printJobId  = ref('')

  async function orderPrintedBook(
  interiorBlob: Blob,
  coverBlob: Blob,
  pageCount: number,
  storyTitle: string,
  storyId: string,
  userId: string,
  shippingAddress: ShippingAddress,
  stripePaymentId: string,
  shippingLevel = 'MAIL',
  quantity = 1,
  _amountCharged = 0,   // kept for callers; the server records the amount now
  podPackageId = POD_PACKAGE_ID,   // ← add this, defaults to softcover
   photoBookBlob: Blob | null = null,   // ← add this
   photoBookCoverBlob: Blob | null = null,  // ← add this
  /** The cover design the files were made from; the server keeps a copy. */
  coverDesign: unknown = null,
): Promise<PrintOrderResult> {

    isOrdering.value  = true
    orderStatus.value = 'Uploading your book…'
    printJobId.value  = ''

    try {
      const ts = Date.now()

      orderStatus.value = 'Uploading interior…'
      const interiorUrl = await uploadBlob(
        interiorBlob,
        `print-orders/${userId}/${storyId}-interior-${ts}.pdf`
      )

      // Upload photo book interior if bundle
let photoBookUrl: string | null = null
if (photoBookBlob) {
  orderStatus.value = 'Uploading photo book…'
  photoBookUrl = await uploadBlob(
    photoBookBlob,
    `print-orders/${userId}/${storyId}-photobook-${ts}.pdf`
  )
}

      let photoBookCoverUrl: string | null = null
if (photoBookBlob && photoBookCoverBlob) {
  orderStatus.value = 'Uploading photo book cover…'
  photoBookCoverUrl = await uploadBlob(
    photoBookCoverBlob,
    `print-orders/${userId}/${storyId}-photobook-cover-${ts}.pdf`
  )
}

      orderStatus.value = 'Uploading cover…'
      const coverUrl = await uploadBlob(
        coverBlob,
        `print-orders/${userId}/${storyId}-cover-${ts}.pdf`
      )



// Build line items
const lineItems: any[] = [
  {
    title:          storyTitle,
    interior:       { source_url: interiorUrl },
    cover:          { source_url: coverUrl },
    pod_package_id: podPackageId,
    page_count:     pageCount,
    quantity,
  },
]

if (photoBookUrl) {
  lineItems.push({
    title:          `${storyTitle} — Photo Book`,
    interior:       { source_url: photoBookUrl },
    cover:          { source_url: photoBookCoverUrl || coverUrl },
    pod_package_id: '0600X0900.FC.PRE.PB.080CW444.MXX',  // ← correct premium coated
    page_count:     pageCount,                  // approximate — Lulu will validate
    quantity,
  })
}

      orderStatus.value = 'Sending to print…'

      const response = await fetch(`${BACKEND_URL}/lulu-print-job`, {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          contact_email: shippingAddress.email,
          external_id:   stripePaymentId,
          line_items: lineItems,
          production_delay: 120,
          shipping_address: {
            name:         shippingAddress.name,
            street1:      shippingAddress.street1,
            street2:      shippingAddress.street2 || '',
            city:         shippingAddress.city,
            state_code:   shippingAddress.state || '',
            postcode:     shippingAddress.postcode,
            country_code: shippingAddress.country_code,
            phone_number: shippingAddress.phone_number,
            email:        shippingAddress.email,
          },
          shipping_level: shippingLevel,
          cover_design: coverDesign,
        }),
      })

      const responseText = await response.text()
      console.log('Lulu print job response:', response.status, responseText.slice(0, 300))

      let data: any = {}
      try {
        data = JSON.parse(responseText)
      } catch {
        data = {}
      }

      // The server's message is written for the customer (payment safe,
      // included book not used up, try again). Show it as it is.
      if (!response.ok) {
        throw new PrintOrderError(
          data.error || "We couldn't send your book to the printer just now. Your payment is safe. Please try again in a few minutes.",
        )
      }

      const luluPrintJobId = String(data.id)
      const status         = data.status?.name || 'CREATED'

      printJobId.value  = luluPrintJobId
      orderStatus.value = 'Order placed!'

      // The server has already recorded the order (print_orders) and sent the
      // confirmation email; nothing to write from here.

      return { success: true, lulu_print_job_id: luluPrintJobId, status }

    } catch (err) {
      // Anything before the server answered (usually an upload on a weak
      // connection) gets a plain message, not a storage error.
      const message = err instanceof PrintOrderError
        ? err.message
        : "We couldn't upload your book. Please check your connection and try again. Your payment is safe."
      orderStatus.value = 'Failed'
      console.error('Lulu print order error:', err)
      return { success: false, error: message }

    } finally {
      isOrdering.value = false
    }
  }

  async function getPrintJobStatus(luluPrintJobId: string) {
    const response = await fetch(`${BACKEND_URL}/lulu-print-job-status/${luluPrintJobId}`, { headers: await authHeaders() })
    if (!response.ok) throw new Error(`Status check failed: ${response.status}`)
    return response.json()
  }

  async function cancelPrintJob(luluPrintJobId: string): Promise<boolean> {
    // The server checks this order belongs to the signed-in user
    const { data: { session } } = await supabase.auth.getSession()
    const response = await fetch(
      `${BACKEND_URL}/lulu-print-job-cancel/${luluPrintJobId}`,
      { method: 'POST', headers: { Authorization: `Bearer ${session?.access_token ?? ''}` } }
    )
    return response.ok
  }

  return { isOrdering, orderStatus, printJobId, orderPrintedBook, getPrintJobStatus, cancelPrintJob }
}