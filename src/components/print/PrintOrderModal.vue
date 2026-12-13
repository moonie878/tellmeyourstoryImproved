<template>
  <div class="fixed inset-0 z-50 flex items-center justify-center px-4">
    <div class="absolute inset-0 bg-black/50" @click="$emit('close')" />

    <div class="relative w-full max-w-lg rounded-3xl bg-white px-8 py-8 shadow-2xl max-h-[90vh] overflow-y-auto">

      <!-- Success state -->
      <div v-if="success" class="py-4 text-center">
        <div class="text-4xl mb-4">📦</div>
        <h2 class="font-display text-2xl font-bold text-[#1C1917]">Order placed!</h2>
        <p class="mt-3 text-sm leading-relaxed text-[#5C534E]">
          Your keepsake book has gone to the printer and will be posted to
          <strong>{{ form.name }}</strong>. It usually arrives in 10–14 days.
          We've emailed you a confirmation.
        </p>
        <p v-if="trackingRef" class="mt-2 text-xs text-[#8C847E]">Order ref: {{ trackingRef }}</p>
        <button
          @click="$emit('close')"
          class="mt-6 rounded-full bg-[#1C1917] px-6 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
        >
          Done
        </button>
      </div>

      <!-- Form state -->
      <template v-else>
        <h2 class="font-display text-2xl font-bold text-[#1C1917]">Enter your delivery address</h2>
        <p class="mt-2 text-sm text-[#5C534E]">
          {{ props.included
            ? "Your book is included with The Keepsake. Enter where you'd like it delivered."
            : "Your payment has been taken. Enter where you'd like your book delivered." }}
        </p>

        <!-- Included with The Keepsake: nothing was charged for this book -->
        <div v-if="props.included" class="mt-4 rounded-2xl bg-[#F5F0E8] px-5 py-4">
          <div class="flex justify-between text-sm">
            <span class="text-[#5C534E]">{{ props.bindingLabel || 'Printed' }} keepsake book</span>
            <span class="font-medium text-[#1C1917]">Included</span>
          </div>
          <p class="mt-1 text-xs text-[#8C847E]">Part of The Keepsake, UK delivery included. Nothing more to pay.</p>
        </div>

        <!-- Price summary -->
<div v-else class="mt-4 rounded-2xl bg-[#F5F0E8] px-5 py-4">
  <div class="flex justify-between text-sm">
    <span class="text-[#5C534E]">{{ copies > 1 ? `${copies} × ` : '' }}{{ props.bindingLabel || 'Softcover' }} keepsake book</span>
    <span class="font-medium text-[#1C1917]">£{{ (props.printCost - 4.99).toFixed(2) }}</span>
  </div>
  <div class="flex justify-between text-sm mt-1">
    <span class="text-[#5C534E]">UK shipping — Royal Mail 2nd Class</span>
    <span class="font-medium text-[#1C1917]">£4.99</span>
  </div>
  <div class="mt-2 border-t border-[#E8DDD0] pt-2 flex justify-between text-sm font-semibold">
    <span class="text-[#1C1917]">Total paid</span>
    <span class="text-[#1C1917]">£{{ props.printCost.toFixed(2) }}</span>
  </div>
  <div v-if="props.photoBookBlob" class="mt-2 flex justify-between text-xs text-stone-500">
    <span>Includes photo book</span>
    <span>✓</span>
  </div>
</div>

        <!-- Address form -->
        <div class="mt-5 space-y-3">
          <div>
            <label class="label">Full name</label>
            <input v-model="form.name" type="text" placeholder="Margaret Griffiths" class="input" />
          </div>
          <div>
            <label class="label">Address line 1</label>
            <input v-model="form.street1" type="text" placeholder="12 Oak Street" class="input" />
          </div>
          <div>
            <label class="label">
              Address line 2
              <span class="text-[#8C847E] font-normal">(optional)</span>
            </label>
            <input v-model="form.street2" type="text" placeholder="Flat 2" class="input" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="label">City</label>
              <input v-model="form.city" type="text" placeholder="Southampton" class="input" />
            </div>
            <div>
              <label class="label">Postcode</label>
              <input v-model="form.postcode" type="text" placeholder="SO14 1AA" class="input" />
            </div>
          </div>
          <div>
            <label class="label">Phone number</label>
            <input v-model="form.phone" type="tel" placeholder="07700 900000" class="input" />
          </div>
        </div>

        <!-- Error -->
        <p v-if="errorMsg" class="mt-3 text-sm text-red-600">{{ errorMsg }}</p>

        <!-- Progress -->
        <div v-if="isOrdering" class="mt-4">
          <div class="h-1.5 w-full rounded-full bg-[#E8DDD0] overflow-hidden">
            <div class="h-full rounded-full bg-[#7C5C3B] animate-pulse" style="width: 60%" />
          </div>
          <p class="mt-2 text-center text-xs text-[#8C847E]">{{ orderStatus }}</p>
        </div>

        <!-- Actions -->
        <div class="mt-6 flex gap-3">
          <button
            @click="$emit('close')"
            class="flex-1 rounded-full border border-[#D6CFC8] py-2.5 text-sm font-medium text-[#1C1917] transition hover:bg-[#F5F0E8]"
          >
            Cancel
          </button>
          <button
            @click="handleOrder"
            :disabled="isOrdering || !isFormValid"
            class="flex-1 rounded-full bg-[#7C5C3B] py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
          >
            {{ isOrdering ? 'Placing order…' : 'Place order →' }}
          </button>
        </div>

        <p class="mt-3 text-center text-xs text-[#8C847E]">
          Printed by Lulu Press · Royal Mail 2nd Class · 10–14 days
        </p>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { useLuluPrint } from '../../lib/useLuluPrint'
import type { ShippingAddress } from '../../lib/useLuluPrint'

const props = defineProps<{
  interiorPdfBlob: Blob
  coverPdfBlob: Blob
  photoBookBlob: Blob | null
  photoBookCoverBlob: Blob | null  // ← add
  pageCount: number
  storyTitle: string
  storyId: string
  userId: string
  userEmail: string
  printCost: number
  stripePaymentId: string
  podId?: string
  bindingLabel?: string
  /** Copies paid for at checkout. Never changed here, after payment. */
  quantity?: number
  /** The Keepsake's included book: nothing was charged for it. */
  included?: boolean
}>()

const emit = defineEmits<{ close: []; ordered: [printJobId: string] }>()

const { isOrdering, orderStatus, orderPrintedBook } = useLuluPrint()





// ─── Form ─────────────────────────────────────────────────────────────────────

const form = ref({
  name: '', street1: '', street2: '', city: '', postcode: '', phone: '',
})

const copies      = computed(() => Math.max(1, props.quantity || 1))
const success     = ref(false)
const trackingRef = ref('')
const errorMsg    = ref('')

const isFormValid = computed(() =>
  form.value.name.trim() &&
  form.value.street1.trim() &&
  form.value.city.trim() &&
  form.value.postcode.trim() &&
  form.value.phone.trim()
)

async function handleOrder() {
  errorMsg.value = ''

  if (!isFormValid.value) {
    errorMsg.value = 'Please fill in all required fields.'
    return
  }

  const address: ShippingAddress = {
    name:         form.value.name,
    street1:      form.value.street1,
    street2:      form.value.street2 || undefined,
    city:         form.value.city,
    postcode:     form.value.postcode,
    country_code: 'GB',
    phone_number: form.value.phone,
    email:        props.userEmail,
  }

 const result = await orderPrintedBook(
  props.interiorPdfBlob,
  props.coverPdfBlob,
  props.pageCount,
  props.storyTitle,
  props.storyId,
  props.userId,
  address,
  props.stripePaymentId,
  'MAIL',
  copies.value,
  props.printCost,
  props.podId || '0600X0900.FC.STD.PB.060UW444.MXX',
  props.photoBookBlob ?? null,
  props.photoBookCoverBlob ?? null  // ← add
)

  if (result.success && result.lulu_print_job_id) {
    success.value     = true
    trackingRef.value = result.lulu_print_job_id
    emit('ordered', result.lulu_print_job_id)
  } else {
    errorMsg.value = result.error || 'Something went wrong. Please try again.'
  }
}
</script>

<style scoped>
.font-display { font-family: 'Playfair Display', Georgia, serif; }
.label { display: block; font-size: 13px; font-weight: 500; color: #1C1917; margin-bottom: 4px; }
.input { width: 100%; border-radius: 12px; border: 1px solid #E8DDD0; padding: 10px 14px; font-size: 13px; color: #1C1917; outline: none; transition: border-color 0.15s; background: white; }
.input:focus { border-color: #7C5C3B; box-shadow: 0 0 0 2px rgba(124,92,59,0.15); }
.input::placeholder { color: #C4B8B0; }
</style>