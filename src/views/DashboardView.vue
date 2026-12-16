<template>
  <div class="min-h-screen bg-[#FAF9F7]">

    <!-- ═══════════════════════════════════════════════════════════ -->
    <!-- HEADER — personal, with real stats                          -->
    <!-- ═══════════════════════════════════════════════════════════ -->
    <header class="border-b border-stone-200/80 bg-white">
      <div class="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">

        <div class="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">

          <div>
            <p class="text-[11px] font-medium uppercase tracking-[0.22em] text-[#9C7C5C]">
              {{ greeting }}
            </p>
            <h1 class="mt-2 font-display text-2xl font-bold tracking-[-0.02em] text-stone-900 sm:text-3xl">
              <template v-if="stories.length">Your stories</template>
              <template v-else>Let's begin</template>
            </h1>
            <p class="mt-2 max-w-md text-sm leading-relaxed text-stone-500">
              <template v-if="stories.length">
                Pick up where you left off, or start capturing someone new.
              </template>
              <template v-else>
                Choose who you'd like to capture first. You can start with just one question.
              </template>
            </p>
          </div>

          <!-- Stats -->
          <div v-if="stories.length" class="flex items-center gap-6 sm:gap-8">
            <div>
              <p class="font-display text-2xl font-bold text-stone-900">{{ stories.length }}</p>
              <p class="mt-0.5 text-[11px] uppercase tracking-wider text-stone-400">
                {{ stories.length === 1 ? 'Story' : 'Stories' }}
              </p>
            </div>
            <div class="h-8 w-px bg-stone-200"></div>
            <div>
              <p class="font-display text-2xl font-bold text-stone-900">{{ averageProgress }}%</p>
              <p class="mt-0.5 text-[11px] uppercase tracking-wider text-stone-400">Complete</p>
            </div>
            <div class="h-8 w-px bg-stone-200"></div>
            <div>
              <p class="font-display text-2xl font-bold text-[#7C5C3B]">{{ planLabel }}</p>
              <p class="mt-0.5 text-[11px] uppercase tracking-wider text-stone-400">Plan</p>
            </div>
          </div>

        </div>
      </div>
    </header>

    <!-- ═══════════════════════════════════════════════════════════ -->
    <!-- FIRST RUN — one question, nothing else to decide            -->
    <!-- ═══════════════════════════════════════════════════════════ -->
    <div v-if="isFirstRun" class="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <div class="text-center">
        <h2 class="font-display text-2xl font-bold text-stone-900 sm:text-3xl">
          Whose story would you like to keep?
        </h2>
        <p class="mx-auto mt-3 max-w-md text-base leading-relaxed text-stone-600">
          Pick one and we'll open the first question. You can answer it by typing, or just talking.
        </p>
      </div>

      <div class="mt-8 grid gap-3 sm:grid-cols-2">
        <button
          v-for="type in firstRunTypes"
          :key="type.id"
          type="button"
          :disabled="startingType !== ''"
          class="flex min-h-[72px] items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white px-6 text-left transition hover:border-[#7C5C3B] hover:shadow-sm disabled:opacity-50"
          @click="startFirstStory(type.id)"
        >
          <span>
            <span class="block font-display text-lg font-semibold text-stone-900">{{ type.short }}</span>
            <span class="mt-0.5 block text-sm text-stone-500">{{ type.hint }}</span>
          </span>
          <span class="flex-shrink-0 text-lg text-[#7C5C3B]" aria-hidden="true">
            {{ startingType === type.id ? '…' : '→' }}
          </span>
        </button>
      </div>

      <p class="mt-6 text-center text-sm text-stone-500">
        5 questions free · no card needed · you can add more people later
      </p>

      <p v-if="firstRunError" class="mt-4 text-center text-sm text-red-700" role="alert">{{ firstRunError }}</p>

      <div class="mt-10 rounded-2xl bg-white p-6">
        <p class="text-sm font-semibold text-stone-900">What happens next</p>
        <ol class="mt-3 space-y-2 text-sm leading-relaxed text-stone-600">
          <li>1. You'll see the first question. Type the answer, or tap the microphone and talk.</li>
          <li>2. We'll show you how it looks as a page in the book.</li>
          <li>3. Keep going whenever you like — or send them a link to answer at their own pace, with an optional weekly question by email.</li>
        </ol>
      </div>
    </div>

    <div v-else class="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6 sm:py-10">

      <!-- Paid book with no delivery address yet: nothing is lost, finish it here -->
      <section
        v-for="order in pendingPrintOrders"
        :key="order.id"
        data-test="pending-print-order"
        class="rounded-2xl border border-[#E8DDD0] bg-[#FFFBF2] p-5 sm:flex sm:items-center sm:justify-between sm:gap-6"
      >
        <div>
          <p class="text-sm font-semibold text-stone-900">
            {{ order.status === 'FAILED' ? "Your book hasn't gone to the printer yet" : 'Your book needs a delivery address' }}
          </p>
          <p class="mt-1 text-sm leading-relaxed text-stone-600">
            <template v-if="order.status === 'FAILED'">
              We couldn't send <em>{{ order.story_title || 'your story' }}</em> to the printer last time. Your order is saved, so you can try again.
            </template>
            <template v-else>
              <em>{{ order.story_title || 'Your story' }}</em> is paid for{{ String(order.payment_ref).startsWith('credit_') ? ' (included with The Keepsake)' : '' }}. Add where to send it and it goes to the printer.
            </template>
          </p>
        </div>
        <button
          type="button"
          class="mt-4 w-full rounded-full bg-[#7C5C3B] px-6 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50 sm:mt-0 sm:w-auto sm:flex-shrink-0"
          :disabled="generatingPrintId === order.story_id"
          @click="resumePrintOrder(order)"
        >{{ generatingPrintId === order.story_id ? 'Preparing your book…' : (order.status === 'FAILED' ? 'Try again' : 'Add delivery address') }}</button>
      </section>

      <!-- ═══════════════════════════════════════════════════════════ -->
      <!-- UPGRADE BANNER — free users only                            -->
      <!-- ═══════════════════════════════════════════════════════════ -->
      <section
        v-if="!hasAnyAccess"
        class="overflow-hidden rounded-2xl border border-[#E8DDD0] bg-gradient-to-br from-[#FDFBF8] to-[#F5F0E8]"
      >
        <div class="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div class="flex items-start gap-4">
            <div class="hidden h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-[#7C5C3B] sm:flex">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="11" width="18" height="11" rx="2"/>
                <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
              </svg>
            </div>
            <div>
              <p class="text-sm font-semibold text-stone-900">Unlock the full story</p>
              <p class="mt-1 text-sm leading-relaxed text-stone-600">
                You have 5 free questions. The Keepsake gives you all 100+, photos,
                and a printed hardback posted to you — £79, nothing else to pay.
              </p>
            </div>
          </div>
          <div class="flex flex-shrink-0 flex-col items-stretch gap-2 sm:items-end">
            <router-link
              to="/pricing#keepsake"
              class="rounded-full bg-[#7C5C3B] px-5 py-2.5 text-center text-sm font-semibold text-white transition hover:opacity-90"
            >
              Get The Keepsake — £79
            </router-link>
            <router-link
              to="/pricing"
              class="text-center text-xs text-stone-500 underline transition hover:text-[#7C5C3B]"
            >
              Or see all plans from £3.99
            </router-link>
          </div>
        </div>
      </section>

      <!-- ═══════════════════════════════════════════════════════════ -->
      <!-- STORIES — existing work comes first                         -->
      <!-- ═══════════════════════════════════════════════════════════ -->
      <section v-if="stories.length" class="space-y-4">

        <div class="grid gap-4 lg:grid-cols-2">
          <article
            v-for="story in stories"
            :key="story.id"
            class="group overflow-hidden rounded-2xl border border-stone-200 bg-white transition duration-300 hover:border-stone-300 hover:shadow-[0_8px_30px_-12px_rgba(0,0,0,0.15)]"
          >
            <div class="flex">

              <!-- Cover -->
              <div class="relative hidden w-[120px] flex-shrink-0 overflow-hidden bg-gradient-to-br from-stone-100 to-stone-200 sm:block">
                <img
                  v-if="story.cover_image_url"
                  :src="story.cover_image_url"
                  alt=""
                  class="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                  loading="lazy"
                />
                <div v-else class="flex h-full w-full items-center justify-center p-3">
                  <div class="w-full rounded-lg bg-white/70 px-2 py-6 text-center backdrop-blur-sm">
                    <p class="font-display text-[10px] font-semibold uppercase tracking-widest text-stone-400">
                      {{ formatStoryType(story.story_type) }}
                    </p>
                  </div>
                </div>
                <!-- Progress rail on the cover edge -->
                <div class="absolute inset-x-0 bottom-0 h-1 bg-black/10">
                  <div class="h-full bg-[#7C5C3B] transition-all duration-500" :style="{ width: `${story.progress}%` }"></div>
                </div>
              </div>

              <!-- Body -->
              <div class="min-w-0 flex-1 p-5">

                <!-- Title row -->
                <div class="flex items-start justify-between gap-3">
                  <div class="min-w-0">
                    <h3 class="truncate font-display text-lg font-semibold text-stone-900">
                      {{ story.title }}
                    </h3>
                    <p class="mt-0.5 text-xs text-stone-400">
                      {{ formatStoryType(story.story_type) }} · {{ formatDate(story.created_at) }}
                    </p>
                  </div>

                  <span
                    v-if="hasStoryAccess(story.story_type)"
                    class="flex-shrink-0 rounded-full bg-[#F0F5F1] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-[#4A7C59]"
                  >Unlocked</span>
                  <span
                    v-else
                    class="flex-shrink-0 rounded-full bg-[#FDF6EC] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-[#B07D3A]"
                  >Free draft</span>
                </div>

                <!-- Progress -->
                <div class="mt-4">
                  <div class="flex items-baseline justify-between">
                    <p class="text-xs text-stone-400">Progress</p>
                    <p class="font-display text-sm font-semibold text-stone-700">{{ story.progress }}%</p>
                  </div>
                  <div class="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-stone-100">
                    <div
                      class="h-full rounded-full bg-[#7C5C3B] transition-all duration-700"
                      :style="{ width: `${story.progress}%` }"
                    />
                  </div>
                </div>

                <!-- Actions -->
                <div class="mt-5 flex flex-wrap items-center gap-2">
                  <button
                    @click="openStory(story.id)"
                    class="rounded-full bg-[#7C5C3B] px-5 py-2 text-sm font-semibold text-white transition hover:opacity-90"
                  >
                    {{ story.progress > 0 ? 'Continue' : 'Start writing' }}
                  </button>
                  <button
                    type="button"
                    @click="openStoryteller(story)"
                    class="inline-flex items-center gap-1.5 rounded-full border border-[#7C5C3B] px-4 py-2 text-sm font-medium text-[#7C5C3B] transition hover:bg-[#FAF7F4]"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4 20-7z"/>
                    </svg>
                    {{ storytellerStatus(story)?.waiting ? `Resend to ${storytellerStatus(story)?.name}` : `Send ${storytellerLabel(story)} the questions` }}
                  </button>
                  <router-link
                    :to="`/story/${story.id}/questions`"
                    class="inline-flex items-center rounded-full border border-stone-200 px-4 py-2 text-sm font-medium text-stone-700 transition hover:border-[#7C5C3B] hover:text-[#7C5C3B]"
                  >
                    Customise questions
                  </router-link>
<p v-if="hasPrintAccess()" class="mt-2 text-xs text-stone-400">
  Printed and shipped from £{{ PRINTED_BOOK_FROM_PRICE.toFixed(2) }}, UK delivery included
</p>
                  <button
                    v-if="hasPrintAccess()"
                    @click="openBindingModal(story)"
                    :disabled="generatingPrintId === story.id"
                    class="rounded-full border border-stone-200 px-4 py-2 text-sm font-medium text-stone-700 transition hover:border-[#7C5C3B] hover:text-[#7C5C3B] disabled:opacity-50"
                  >
                    {{ generatingPrintId === story.id ? 'Preparing…' : 'Order print' }}
                  </button>
                </div>

                <p v-if="generatingPrintId === story.id" class="mt-2 text-xs text-stone-400">
                  Building your book for print — about 30 seconds…
                </p>

                <!-- Storyteller: has the person telling this story answered yet? -->
                <p
                  v-if="storytellerStatus(story)"
                  class="mt-3 text-sm"
                  :class="storytellerStatus(story)?.waiting ? 'text-stone-500' : 'text-green-700'"
                  data-test="storyteller-status"
                >{{ storytellerStatus(story)?.text }}</p>

                <!-- Footer: share + delete -->
                <div class="mt-5 flex items-center gap-3 border-t border-stone-100 pt-4">
                  <div class="min-w-0 flex-1">
                    <button
                      v-if="!shareLinks[story.id]"
                      @click="generateShareLink(story.id)"
                      :disabled="sharingStoryId === story.id"
                      class="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 transition hover:text-[#7C5C3B] disabled:opacity-50"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/>
                        <polyline points="16 6 12 2 8 6"/>
                        <line x1="12" y1="2" x2="12" y2="15"/>
                      </svg>
                      {{ sharingStoryId === story.id ? 'Generating…' : 'Share with family' }}
                    </button>

                    <div v-else class="space-y-2">
                      <div class="flex items-center gap-2 overflow-hidden rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5">
                        <p class="min-w-0 flex-1 truncate text-[11px] text-stone-500">{{ shareLinks[story.id] }}</p>
                        <button
                          @click="copyShareLink(story.id)"
                          class="flex-shrink-0 text-[11px] font-semibold text-[#7C5C3B] hover:underline"
                        >
                          {{ shareCopied === story.id ? '✓ Copied' : 'Copy' }}
                        </button>
                      </div>
                      <button
                        @click="shareStoryWhatsApp(story.id, story.title)"
                        class="inline-flex items-center gap-1 rounded-full border border-stone-200 px-3 py-1 text-[11px] font-medium text-stone-600 transition hover:bg-stone-50"
                      >
                        Send on WhatsApp
                      </button>
                    </div>
                  </div>

                  <button
                    @click.stop="deleteStory(story.id)"
                    :disabled="deletingStoryId === story.id"
                    class="flex-shrink-0 text-xs text-stone-300 transition hover:text-red-500 disabled:opacity-50"
                  >
                    {{ deletingStoryId === story.id ? 'Deleting…' : 'Delete' }}
                  </button>
                </div>

              </div>
            </div>
          </article>
        </div>
      </section>

      <!-- ═══════════════════════════════════════════════════════════ -->
      <!-- START A NEW STORY                                           -->
      <!-- ═══════════════════════════════════════════════════════════ -->
      <section>
        <div class="flex items-end justify-between">
          <div>
            <h2 class="font-display text-xl font-bold text-stone-900">
              {{ stories.length ? 'Start another story' : 'Choose a story to begin' }}
            </h2>
            <p class="mt-1 text-sm text-stone-500">
              Each story type has its own set of questions written for that person.
            </p>
          </div>
        </div>

        <div class="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <button
            v-for="type in storyTypes"
            :key="type.id"
            @click="createStory(type.id)"
            class="group relative overflow-hidden rounded-2xl border border-stone-200 bg-white p-5 text-left transition duration-300 hover:-translate-y-0.5 hover:border-[#7C5C3B]/40 hover:shadow-[0_8px_24px_-12px_rgba(124,92,59,0.25)]"
          >
            <!-- Hover wash -->
            <div class="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#FDFBF8] to-transparent opacity-0 transition duration-300 group-hover:opacity-100"></div>

            <div class="relative">
              <p v-if="type.label" class="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#9C7C5C]">
                {{ type.label }}
              </p>
              <h3 class="mt-2 font-display text-base font-semibold text-stone-900">{{ type.title }}</h3>
              <p class="mt-1.5 text-[13px] leading-relaxed text-stone-500">{{ type.description }}</p>
              <p class="mt-4 inline-flex items-center gap-1 text-[13px] font-semibold text-[#7C5C3B]">
                Start
                <span class="transition duration-300 group-hover:translate-x-0.5">→</span>
              </p>
            </div>
          </button>
        </div>
      </section>

      <!-- ═══════════════════════════════════════════════════════════ -->
      <!-- FIRST-TIME HELP                                             -->
      <!-- ═══════════════════════════════════════════════════════════ -->
      <section
        v-if="isFirstTimeUser"
        class="rounded-2xl border border-stone-200 bg-white p-6 sm:p-8"
      >
        <h2 class="font-display text-lg font-bold text-stone-900">How it works</h2>
        <div class="mt-6 grid gap-6 sm:grid-cols-3">
          <div v-for="(step, i) in howItWorks" :key="step.title" class="flex gap-3">
            <span class="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-[#F5F0E8] font-display text-xs font-bold text-[#7C5C3B]">
              {{ i + 1 }}
            </span>
            <div>
              <p class="text-sm font-semibold text-stone-900">{{ step.title }}</p>
              <p class="mt-1 text-[13px] leading-relaxed text-stone-500">{{ step.body }}</p>
            </div>
          </div>
        </div>
        <router-link
          to="/help"
          class="mt-6 inline-flex items-center gap-1 text-sm font-semibold text-[#7C5C3B] hover:underline"
        >
          Watch the short how-to videos →
        </router-link>
      </section>

      <!-- ═══════════════════════════════════════════════════════════ -->
      <!-- SHARE                                                       -->
      <!-- ═══════════════════════════════════════════════════════════ -->
      <section class="rounded-2xl border border-stone-200 bg-white p-6 sm:p-8">
        <div class="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 class="font-display text-lg font-bold text-stone-900">
              Know someone who'd love this?
            </h2>
            <p class="mt-2 max-w-lg text-sm leading-relaxed text-stone-500">
              If this means something to you, sharing it with one person who has an elderly parent or grandparent is the kindest thing you can do.
            </p>
          </div>
          <div class="flex flex-shrink-0 flex-col gap-2 sm:items-end">
            <button
              @click="handleShare"
              class="rounded-full bg-[#7C5C3B] px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
            >
              Share Tell Me Your Story
            </button>
            <div class="flex gap-2">
              <button
                @click="shareWhatsApp('dashboard')"
                class="rounded-full border border-stone-200 px-4 py-1.5 text-xs font-medium text-stone-600 transition hover:bg-stone-50"
              >WhatsApp</button>
              <button
                @click="shareEmail('dashboard')"
                class="rounded-full border border-stone-200 px-4 py-1.5 text-xs font-medium text-stone-600 transition hover:bg-stone-50"
              >Email</button>
            </div>
            <p v-if="shareResult" class="text-xs text-[#4A7C59]">{{ shareResult }}</p>
          </div>
        </div>
      </section>

    </div>

    <!-- Print Order Modal -->
    <PrintOrderModal
      v-if="printModalOpen && printModalData"
      :interior-pdf-blob="printModalData.interiorBlob"
      :cover-pdf-blob="printModalData.coverBlob"
      :photo-book-blob="printModalData.photoBookBlob"
      :photo-book-cover-blob="printModalData.photoBookCoverBlob"
      :page-count="printModalData.pageCount"
      :story-title="printModalData.storyTitle"
      :story-id="printModalData.storyId"
      :user-id="printModalData.userId"
      :user-email="printModalData.userEmail"
      :print-cost="printModalData.printCost"
      :stripe-payment-id="printModalData.stripePaymentId"
      :pod-id="printModalData.podId"
      :binding-label="printModalData.bindingLabel"
      :quantity="printModalData.quantity"
      :included="printModalData.included"
      :cover-design="printModalData.coverDesign"
      @close="printModalOpen = false"
      @ordered="onOrdered"
    />

    <!-- Binding select modal -->
    <Transition name="fade">
      <div v-if="bindingModalOpen && bindingModalStory" class="fixed inset-0 z-50 flex items-center justify-center sm:px-4">
        <div class="absolute inset-0 bg-black/50" @click="bindingModalOpen = false" />
        <!-- Full screen on phones; a card on larger screens. -->
        <div class="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[92vh] sm:max-w-md sm:rounded-2xl">
          <div class="flex-1 overflow-y-auto">

          <div class="border-b border-stone-100 px-6 py-5">
            <h2 class="font-display text-lg font-bold text-stone-900">Check and order your book</h2>
            <p class="mt-1 text-sm text-stone-500">Price includes UK delivery.</p>
          </div>

          <div class="px-6 py-5">
            <CoverDesigner
              v-if="coverDesign"
              :design="coverDesign"
              :title="bindingModalStory.title || 'My Story'"
              :default-subtitle="defaultSubtitleFor(bindingModalStory.story_type)"
              :page-count="bindingModalPageCount"
              :binding="selectedBindingType"
              :sheet="coverSheet"
              :photos="coverPhotos"
              :load-image="loadImageAsBase64"
              :upload-photo="uploadPrintCoverPhoto"
              @update:design="onCoverDesign"
              @update:title="onCoverTitle"
              @status="(st) => (coverStatus = st)"
              @photo-added="onCoverPhotoAdded"
            />
            <p v-if="coverSaving === 'error'" class="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
              Your cover couldn't be saved just now. Check your connection; we'll try again when you continue.
            </p>

            <!-- Inside the book -->
            <div class="my-5 border-t border-stone-100 pt-5">
              <h3 class="font-display text-base font-bold text-stone-900">Inside the book</h3>
              <label class="mt-3 flex items-start gap-3 text-sm text-stone-700">
                <input v-model="bookQuotePages" type="checkbox" class="mt-0.5 h-5 w-5 accent-[#7C5C3B]" @change="rebuildBookInterior" />
                <span>
                  Add quote pages
                  <span class="block text-xs text-stone-500">A line or two from some answers, on a page of its own. Adds pages, which can change the price.</span>
                </span>
              </label>
            </div>

            <div v-if="!bindingModalPricesReady" class="flex flex-col items-center gap-3 py-8">
              <svg class="h-6 w-6 animate-spin text-[#7C5C3B]" viewBox="0 0 24 24" fill="none">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"/>
                <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"/>
              </svg>
              <p class="text-xs text-stone-500">Laying out your pages and working out the price…</p>
            </div>

            <div v-else class="space-y-2">
              <!-- Look before you pay -->
              <div class="mb-4 rounded-xl bg-[#F5F0E8] p-4">
                <p class="text-sm font-semibold text-stone-900">Check every page first</p>
                <p class="mt-1 text-xs leading-relaxed text-stone-600">
                  This is exactly what will be printed — {{ bindingModalPageCount }} pages.
                  Spotted something to change? Close this, edit your story, and come back.
                </p>
                <button
                  type="button"
                  class="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[#7C5C3B] bg-white text-sm font-semibold text-[#7C5C3B] transition hover:bg-[#FAF7F4]"
                  @click="openPrintPreview"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>
                  </svg>
                  Preview your book
                </button>
              </div>
              <button
                v-for="b in bindingOptions"
                :key="b.id"
                @click="selectedBindingId = b.id"
                class="w-full rounded-xl border p-4 text-left transition"
                :class="selectedBindingId === b.id
                  ? 'border-[#7C5C3B] bg-[#FAF7F4] ring-1 ring-[#7C5C3B]/20'
                  : 'border-stone-200 hover:bg-stone-50'"
              >
                <div class="flex items-center justify-between">
                  <p class="text-sm font-semibold text-stone-900">{{ b.label }}</p>
                  <p class="font-display text-sm font-bold text-stone-900">
                    £{{ getPrintPrice(b.id, bindingModalPageCount || 0).toFixed(2) }}
                  </p>
                </div>
                <p class="mt-0.5 text-xs text-stone-500">{{ b.desc }}</p>
              </button>
              <p v-if="printCreditCount > 0" class="rounded-xl bg-[#F0F5F1] px-4 py-3 text-center text-sm font-semibold text-[#3B6D11]">
                Your printed book is included — nothing more to pay.
              </p>
              <p class="pt-1 text-center text-xs text-stone-500">
                {{ bindingModalPageCount }} pages · UK delivery included · usually arrives in 10–14 days
              </p>
              <p v-if="christmasPrintNote" class="text-center text-xs font-medium text-[#86664A]">
                {{ christmasPrintNote }}
              </p>
            </div>

          </div>
          </div>

          <!-- Always in reach, however long the window -->
          <div class="border-t border-stone-100 bg-white px-6 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
            <p v-if="coverStatus.blocked" class="mb-2 text-center text-xs text-red-700">{{ coverStatus.message }}</p>
            <div class="flex gap-3">
              <button
                @click="bindingModalOpen = false"
                class="min-h-[44px] flex-1 rounded-full border border-stone-200 text-sm font-medium text-stone-700 transition hover:bg-stone-50"
              >Cancel</button>
              <button
                @click="startPrintOrder(bindingModalStory)"
                :disabled="!bindingModalPricesReady || coverStatus.blocked"
                class="min-h-[44px] flex-1 rounded-full bg-[#7C5C3B] text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
              >{{ printCreditCount > 0 ? 'Order my book' : 'Continue to payment' }}</button>
            </div>
          </div>

        </div>
      </div>
    </Transition>

  </div>
  <StorytellerInviteModal
    :open="!!storytellerStory"
    :project-id="storytellerStory?.id || ''"
    :story-title="storytellerStory?.title || ''"
    :suggested-name="storytellerStory ? storytellerLabel(storytellerStory, true) : ''"
    @close="storytellerStory = null; loadStorytellerLinks(stories.map((s: any) => s.id))"
  />

    <!-- Dev only: ?covertest=1 to generate a cover PDF without buying a book -->
    <CoverTestPanel />
</template>

<script setup lang="ts">
import { ref, onMounted, nextTick, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { supabase } from '../lib/supabase'
import { authHeaders } from '../lib/authHeaders'
import { loadQuestionList, toSection } from '../lib/questionList'
import { track } from '../lib/analytics'
import { hasStorytellerAnswered, type StorytellerLink } from '../lib/storytellerInvite'
import { STORY_TYPES } from '../data/storyTypes'
import StorytellerInviteModal from '../components/story/StorytellerInviteModal.vue'
import { isValidStoryType, takePendingStoryType } from '../lib/pendingStoryTypes'
import { useStoryTrueBookExport, defaultSubtitleFor, type TrueBookOptions } from '../composables/useTrueBookExport'
import { generateCoverPDF, resolveSpineMm } from '../lib/generateCoverPDF'
import { bindingFromPodId } from '../lib/coverSpec'
import { defaultDesign, normaliseDesign, type CoverDesign } from '../lib/coverDesign'
import CoverDesigner, { type CoverStatus } from '../components/print/CoverDesigner.vue'
import {
  designForStory, fetchSavedDesign, hasSavedDesign, saveDesign, signPhoto, storyPhotos, uploadCoverPhoto,
  type CoverPhotoOption,
} from '../composables/useCoverDesign'
import CoverTestPanel from '../components/dev/CoverTestPanel.vue'
import PrintOrderModal from '../components/print/PrintOrderModal.vue'
import { useShare } from '../composables/useShare'
import { PRINTED_BOOK_FROM_PRICE } from '../lib/printPricing'
import { usePhotoBookExport } from '../composables/usePhotoBookExport'
import { refreshStoryCovers, getProjectImagesForExport, extractStoragePath } from '../lib/storyImageUrls'

// ─── State ────────────────────────────────────────────────────────────────────

const stories           = ref<any[]>([])
const userAccess        = ref<any[]>([])
const isFirstTimeUser   = ref(false)
const storiesLoaded     = ref(false)
const startingType      = ref('')
const firstRunError     = ref('')

/** Brand-new user with nothing to show: give them one decision, not a dashboard. */
const isFirstRun = computed(() => storiesLoaded.value && stories.value.length === 0)

/** The four people most families start with, plus a catch-all. */
const firstRunTypes = [
  { id: 'mum',     short: 'Mum',           hint: 'Her childhood, family, and the life she has lived' },
  { id: 'dad',     short: 'Dad',           hint: 'Work, first cars, and the lessons he would pass on' },
  { id: 'grandma', short: 'Nan',           hint: 'Growing up, family life, and the world she remembers' },
  { id: 'grandad', short: 'Grandad',       hint: 'His younger years, work, and the stories rarely told' },
  { id: 'life',    short: 'Someone else',  hint: 'A partner, a friend, or your own story' },
]

const planAfterFirstStory = ref('')

async function startFirstStory(typeId: string) {
  if (startingType.value) return
  startingType.value = typeId
  firstRunError.value = ''
  try {
    await createStory(typeId, 'first_run', planAfterFirstStory.value)
  } catch {
    firstRunError.value = "Sorry — that didn't work. Please try again."
  } finally {
    startingType.value = ''
  }
}
const deletingStoryId   = ref<string | null>(null)
const generatingPrintId = ref<string | null>(null)
const printModalOpen    = ref(false)
const printModalData    = ref<{
  interiorBlob: Blob
  coverBlob: Blob
  photoBookCoverBlob: Blob | null  // ← add
  photoBookBlob: Blob | null   // ← add this
  pageCount: number
  storyTitle: string
  storyId: string
  userId: string
  userEmail: string
  stripePaymentId: string
  printCost: number
   podId: string        // ← add
  bindingLabel: string // ← add
  quantity: number
  included: boolean
  /** The cover design the cover PDF was made from. */
  coverDesign: CoverDesign
} | null>(null)

const router     = useRouter()
const storyTypes = STORY_TYPES
const { exportTrueBookAsBlob } = useStoryTrueBookExport()
const { exportPhotoBookAsBlob } = usePhotoBookExport()
const hasAnyAccess = computed(() => userAccess.value.length > 0)
// ─── Dashboard header ─────────────────────────────────────────────────────────

const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
})

const averageProgress = computed(() => {
  if (!stories.value.length) return 0
  const total = stories.value.reduce((sum, s) => sum + (s.progress || 0), 0)
  return Math.round(total / stories.value.length)
})

const planLabel = computed(() => {
  if (!hasAnyAccess.value) return 'Free'
  if (hasAllStoriesAccess() && hasPrintAccess()) return 'Premium'
  if (hasAllStoriesAccess()) return 'All'
  return 'Paid'
})

const howItWorks = [
  {
    title: 'Choose a story',
    body: 'Pick who you want to capture. Each type has its own questions.',
  },
  {
    title: 'Answer at your own pace',
    body: 'Type or record your voice. Everything autosaves as you go.',
  },
  {
    title: 'Turn it into a keepsake',
    body: 'Export a PDF or order a printed book with QR codes inside.',
  },
]


const API_BASE = import.meta.env.VITE_API_BASE_URL as string
/** Only for an order whose metadata has no package (it always should). */
const POD_PACKAGE_ID = '0600X0900.FC.STD.PB.080CW444.MXX'



const shareResult    = ref<string>('')

const sharingStoryId   = ref<string | null>(null)
const shareLinks       = ref<Record<string, string>>({})
const shareCopied      = ref<string | null>(null)

const { share, shareWhatsApp, shareEmail } = useShare()

const bindingModalOpen  = ref(false)
const bindingModalStory = ref<any>(null)
const selectedBindingId = ref<BindingId>('softcover')
const bindingModalPricesReady  = ref(false)
const bindingModalPageCount    = ref<number | null>(null)
const bindingModalInteriorBlob = ref<Blob | null>(null)

// What the customer chose in the order window. The cover design is saved on
// the story (story_projects.cover_design) and the cover is made from it after
// payment; the subtitle and quote pages also travel with the order (Stripe
// metadata / print session) so the interior matches what they priced.
const coverDesign  = ref<CoverDesign | null>(null)
const coverPhotos  = ref<CoverPhotoOption[]>([])
const coverStatus  = ref<CoverStatus>({ blocked: false, message: null, dpi: null })
/** Lulu's cover sheet for this book and binding, for the live preview. */
const coverSheet   = ref<{ w: number; h: number; spine: number } | null>(null)
const coverSaving  = ref<'idle' | 'saving' | 'saved' | 'error'>('idle')
const bookQuotePages = ref(false)
/** The choices (and title) the cached interior was built with. */
let bindingModalBuiltKey = ''
/** Bumped on every rebuild, so a slow earlier build can't land on top of a newer one. */
let interiorBuildId = 0

function currentBookOptions(): TrueBookOptions {
  return {
    subtitle: coverDesign.value?.subtitle ?? null,
    quotePages: bookQuotePages.value,
  }
}

/** The same choices, read back from an order's metadata. */
function bookOptionsFromMetadata(meta: Record<string, string> | undefined, story: any): TrueBookOptions {
  return {
    subtitle: meta?.coverNoSubtitle === 'true'
      ? null
      : (meta?.coverSubtitle || defaultSubtitleFor(story.story_type)),
    quotePages: meta?.quotePages === 'true',
  }
}

const optionsKey = (o: TrueBookOptions, title = '') => JSON.stringify([title, o.subtitle ?? null, !!o.quotePages])

const PRINT_CHOICES_KEY = (storyId: string) => `print-choices:${storyId}`

function rebuildBookInterior() {
  const story = bindingModalStory.value
  if (!story) return
  try {
    localStorage.setItem(PRINT_CHOICES_KEY(story.id), JSON.stringify({ quotePages: bookQuotePages.value }))
  } catch { /* private mode: choices just aren't remembered */ }
  if (optionsKey(currentBookOptions(), story.title) === bindingModalBuiltKey && bindingModalInteriorBlob.value) return
  bindingModalPricesReady.value = false
  prepareInteriorForPricing(story)
}

let coverSaveTimer: ReturnType<typeof setTimeout> | null = null
let interiorTimer: ReturnType<typeof setTimeout> | null = null

/** Every change in the picker: saved shortly after, the interior rebuilt if its words changed. */
function onCoverDesign(design: CoverDesign) {
  const story = bindingModalStory.value
  if (!story) return
  const subtitleChanged = design.subtitle !== coverDesign.value?.subtitle
  coverDesign.value = design
  story.cover_design = design
  coverSaving.value = 'saving'
  if (coverSaveTimer) clearTimeout(coverSaveTimer)
  coverSaveTimer = setTimeout(flushCoverDesign, 700)
  if (subtitleChanged) {
    if (interiorTimer) clearTimeout(interiorTimer)
    interiorTimer = setTimeout(rebuildBookInterior, 600)
  }
}

/** Saves the design now. False if it couldn't be saved. */
async function flushCoverDesign(): Promise<boolean> {
  if (coverSaveTimer) { clearTimeout(coverSaveTimer); coverSaveTimer = null }
  const story = bindingModalStory.value
  if (!story || !coverDesign.value || coverSaving.value === 'idle' || coverSaving.value === 'saved') return true
  const ok = await saveDesign(story.id, coverDesign.value)
  coverSaving.value = ok ? 'saved' : 'error'
  return ok
}

/** The title, edited (or the apostrophe hint accepted) in the picker. */
async function onCoverTitle(title: string) {
  const story = bindingModalStory.value
  if (!story) return
  const { error } = await supabase.from('story_projects').update({ title }).eq('id', story.id)
  if (error) { alert('Could not save the title. Please try again.'); return }
  story.title = title
  rebuildBookInterior()   // the title is on the title page and running heads
}

async function loadCoverPhotos(story: any) {
  coverPhotos.value = []
  const list = await storyPhotos(story, coverDesign.value?.photo?.path ?? null)
  if (bindingModalStory.value?.id === story.id) coverPhotos.value = list
}
function onCoverPhotoAdded(p: CoverPhotoOption) {
  coverPhotos.value = [p, ...coverPhotos.value.filter((x) => x.path !== p.path)]
}
function uploadPrintCoverPhoto(file: File) {
  return uploadCoverPhoto(bindingModalStory.value.id, file)
}

// The Keepsake (£79) includes one printed hardback. The credit is how that
// gets ordered without charging again — see /redeem-print-credit in server.js.
const printCreditCount = ref(0)

async function loadPrintCredits() {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) { printCreditCount.value = 0; return }

  const { count, error } = await supabase
    .from('print_credits')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .is('used_at', null)

  if (error) { console.error('Print credits error:', error.message); printCreditCount.value = 0; return }
  printCreditCount.value = count || 0
}

import { BINDING_CONFIGS, getPrintPrice, type BindingId } from '../lib/printPricing'
import { christmasPhase, PRINT_CUTOFF_LABEL } from '../lib/christmas'

const bindingOptions = BINDING_CONFIGS

const selectedPodId = computed(() => bindingOptions.find((b) => b.id === selectedBindingId.value)?.podId ?? POD_PACKAGE_ID)
const selectedBindingType = computed(() => bindingFromPodId(selectedPodId.value))

// Lulu's sheet for the live preview, once the page count is known.
const coverSheetCache = new Map<string, { w: number; h: number; spine: number }>()
watch([selectedPodId, bindingModalPageCount], async ([pod, pages]) => {
  if (!pages) { coverSheet.value = null; return }
  const key = `${pod}:${pages}`
  const cached = coverSheetCache.get(key)
  if (cached) { coverSheet.value = cached; return }
  try {
    const res = await fetch(`${API_BASE}/lulu-cover-dimensions`, {
      method: 'POST',
      headers: await authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ pod_package_id: pod, interior_page_count: pages, unit: 'mm' }),
    })
    if (!res.ok) return   // the picker falls back to an estimate
    const d = await res.json()
    const w = parseFloat(d.width), h = parseFloat(d.height)
    if (!(w > 0 && h > 0)) return
    const luluSpine = parseFloat(d.spine ?? d.spine_mm ?? d.spine_width ?? d.spine_width_mm ?? '0')
    const sheet = { w, h, spine: resolveSpineMm({ totalW: w, luluSpine, pageCount: pages, bindingType: bindingFromPodId(pod) }).spine }
    coverSheetCache.set(key, sheet)
    if (selectedPodId.value === pod && bindingModalPageCount.value === pages) coverSheet.value = sheet
  } catch { /* estimate */ }
})

async function handleShare() {
  const result = await share('dashboard')
  if (result === 'copied') {
    shareResult.value = 'Link copied to clipboard!'
    setTimeout(() => shareResult.value = '', 3000)
  }
}

function openBindingModal(story: any) {
  // The Keepsake promises a hardback, so its included book starts on
  // Hardcover. Softcover stays available if they'd rather have it.
  selectedBindingId.value = printCreditCount.value > 0 ? 'hardcover' : 'softcover'
  bindingModalStory.value = story
  bindingModalOpen.value  = true
  bindingModalPricesReady.value = false
  bindingModalPageCount.value = null
  bindingModalInteriorBlob.value = null
  bindingModalBuiltKey = ''

  coverSheet.value = null
  coverSaving.value = 'idle'
  coverStatus.value = { blocked: false, message: null, dpi: null }
  bookQuotePages.value = false
  // A subtitle chosen before cover styles existed (batch 1) was remembered
  // in this browser; it seeds a story that has no saved design yet.
  let earlierSubtitle: string | null | undefined
  try {
    const saved = JSON.parse(localStorage.getItem(PRINT_CHOICES_KEY(story.id)) || 'null')
    if (saved) {
      bookQuotePages.value = saved.quotePages === true
      if (saved.noSubtitle === true) earlierSubtitle = null
      else if (typeof saved.subtitle === 'string' && saved.subtitle.trim()) earlierSubtitle = saved.subtitle.trim()
    }
  } catch { /* nothing remembered */ }
  const design = designForStory(story, defaultSubtitleFor(story.story_type))
  if (!hasSavedDesign(story) && earlierSubtitle !== undefined) design.subtitle = earlierSubtitle
  coverDesign.value = design
  loadCoverPhotos(story)

  // Generate the interior PDF immediately so we know the REAL page count
  // before showing any price. Previously, a flat price was shown here and
  // the actual page count (which drives Lulu's real cost) was only
  // discovered AFTER payment — meaning long books were being sold at a
  // loss. See printPricing.ts for the bracket pricing this now uses.
  prepareInteriorForPricing(story)
}

// ─── Print preview ─────────────────────────────────────────────────────────
// Opens the exact interior PDF that will be sent to the printer, so people can
// check every page before paying.
let printPreviewUrl: string | null = null

function openPrintPreview() {
  if (!bindingModalInteriorBlob.value) return
  if (printPreviewUrl) URL.revokeObjectURL(printPreviewUrl)
  printPreviewUrl = URL.createObjectURL(bindingModalInteriorBlob.value)
  window.open(printPreviewUrl, '_blank', 'noopener')
  track('print_preview_opened', { pages: bindingModalPageCount.value })
}

const christmasPrintNote = computed(() => {
  const phase = christmasPhase()
  if (phase === 'early' || phase === 'countdown') return `For Christmas, order by ${PRINT_CUTOFF_LABEL}.`
  if (phase === 'digital') return 'Ordered now, this will arrive after Christmas.'
  return ''
})

/**
 * The questions that go in this story's printed book, each joined to its
 * answer: the story's own list (hidden ones left out, its own questions in),
 * under the wording each was answered with. The page count, the price and
 * the book sent to the printer all come from this, so they always agree.
 */
async function bookSectionsFor(story: any) {
  const { visible } = await loadQuestionList(story.id)
  return visible.map(toSection)
}

async function prepareInteriorForPricing(story: any) {
  const buildId = ++interiorBuildId
  const options = currentBookOptions()
  try {
    const mergedSections = await bookSectionsFor(story)

    async function getAllImagesForExport() {
      return getProjectImagesForExport(story.id)
    }

    const { blob: interiorBlob, pageCount: actualPageCount } = await exportTrueBookAsBlob(
      story, mergedSections, getAllImagesForExport, loadImageAsBase64, story.cover_image_url || '', options
    )

    // Only apply if the modal is still open for this same story, and this is
    // the latest build — guards against a stale result landing late.
    if (bindingModalStory.value?.id !== story.id || buildId !== interiorBuildId) return

    bindingModalBuiltKey = optionsKey(options, story.title)
    bindingModalInteriorBlob.value = interiorBlob
    bindingModalPageCount.value    = actualPageCount
    bindingModalPricesReady.value  = true
  } catch (err) {
    if (buildId !== interiorBuildId) return
    console.error('Failed to prepare interior for pricing:', err)
    bindingModalPricesReady.value = false
    alert('Could not calculate pricing for this book. Please try again.')
    bindingModalOpen.value = false
  }
}

// ─── "Send Mum the questions" ───────────────────────────────────────────────
const storytellerStory = ref<any | null>(null)

const STORYTELLER_NAMES: Record<string, string> = { mum: 'Mum', dad: 'Dad', grandma: 'Nan', grandad: 'Grandad' }

/** "Mum" for a Mum story; "them" otherwise (or '' as a form suggestion). */
function storytellerLabel(story: any, forForm = false) {
  return STORYTELLER_NAMES[story?.story_type] || (forForm ? '' : 'them')
}

// ─── Storyteller status on each card ─────────────────────────────────────────
const storytellerLinks = ref<Record<string, StorytellerLink>>({})

async function loadStorytellerLinks(projectIds: string[]) {
  if (!projectIds.length) return
  // select('*') so this keeps working before the new columns exist.
  const { data } = await supabase.from('storyteller_links').select('*').in('project_id', projectIds)
  storytellerLinks.value = Object.fromEntries(((data as StorytellerLink[]) || []).map((l) => [l.project_id, l]))
}

/**
 * "Waiting for Mum's first answer · sent 2 days ago" once the link has been
 * shared (a share button tapped, or an email sent), and "Mum has started
 * answering" once they have. Nothing for a link that was made but never sent.
 */
function storytellerStatus(story: any): { text: string; waiting: boolean; name: string } | null {
  const link = storytellerLinks.value[story.id]
  if (!link) return null
  const name = link.storyteller_name || storytellerLabel(story)
  if (hasStorytellerAnswered(link)) return { text: `✓ ${name} has started answering`, waiting: false, name }
  const sentAt = link.shared_at || link.last_prompted_at
  if (!sentAt) return null
  const days = Math.floor((Date.now() - new Date(sentAt).getTime()) / 86_400_000)
  const when = days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
  return { text: `Waiting for ${name}'s first answer · sent ${when}`, waiting: true, name }
}

function openStoryteller(story: any) {
  storytellerStory.value = story
  track('storyteller_modal_opened', { story_type: story?.story_type })
}

async function generateShareLink(storyId: string) {
  sharingStoryId.value = storyId

  try {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    // Check if a share already exists for this story
    const { data: existing } = await supabase
      .from('story_shares')
      .select('token')
      .eq('project_id', storyId)
      .eq('created_by', user.id)
      .maybeSingle()

    if (existing?.token) {
      shareLinks.value[storyId] = `${window.location.origin}/story/share/${existing.token}`
      return
    }

    // Create a new share
    const { data, error } = await supabase
      .from('story_shares')
      .insert({ project_id: storyId, created_by: user.id })
      .select('token')
      .single()

    if (error) throw error
    shareLinks.value[storyId] = `${window.location.origin}/story/share/${data.token}`

  } catch (err) {
    console.error('Share link error:', err)
  } finally {
    sharingStoryId.value = null
  }
}

async function copyShareLink(storyId: string) {
  const link = shareLinks.value[storyId]
  if (!link) return
  await navigator.clipboard.writeText(link)
  shareCopied.value = storyId
  setTimeout(() => shareCopied.value = null, 2000)
}

async function shareStoryWhatsApp(storyId: string, storyTitle: string) {
  const link = shareLinks.value[storyId]
  if (!link) return
  const text = encodeURIComponent(`Come and read ${storyTitle} — a keepsake story being written on Tell Me Your Story 🤍\n\n${link}`)
  window.open(`https://wa.me/?text=${text}`, '_blank')
}



// ─── Helpers ──────────────────────────────────────────────────────────────────

function getStoryTitle(type: string) {
  return STORY_TYPES.find(s => s.id === type)?.projectTitle || 'New Story'
}

function formatStoryType(type: string) {
  const labels: Record<string, string> = {
    mum: "Mum's Story", dad: "Dad's Story", grandma: "Grandma's Story",
    grandad: "Grandad's Story", life: 'Life Story', couple: 'Couple Story',
    child_story: "Your Child's Story",
  }
  return labels[type] || type
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString()
}

// ─── Access helpers ───────────────────────────────────────────────────────────

function hasStoryAccess(storyType: string) {
  return userAccess.value.some(
    item => item.access_type === 'story' &&
      (item.story_type === storyType || item.story_type === 'all')
  )
}

function hasAllStoriesAccess() {
  return userAccess.value.some(
    item => item.access_type === 'story' && item.story_type === 'all'
  )
}

function hasPrintAccess() {
  return userAccess.value.some(
    item => item.access_type === 'print' ||
      item.variant === 'premium' ||
      item.variant === 'with_images'
  )
}

// ─── Image helpers ────────────────────────────────────────────────────────────

function debugPdfEnabled() {
  try { return localStorage.getItem('tmys-debug-pdf') === '1' } catch { return false }
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

async function loadImageAsBase64(url: string): Promise<string> {
  const response = await fetch(url)
  const blob     = await response.blob()
  return new Promise((resolve, reject) => {
    const reader   = new FileReader()
    reader.onload  = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

// ─── Print order flow ─────────────────────────────────────────────────────────

/** The book's words, as the print endpoints expect them. */
function bookChoicesBody() {
  const subtitle = coverDesign.value?.subtitle ?? null
  return {
    coverSubtitle: subtitle ?? '',
    noSubtitle:    subtitle === null,
    quotePages:    bookQuotePages.value,
  }
}

// Step 1 — redirect to Stripe checkout
async function startPrintOrder(story: any) {
  if (coverStatus.value.blocked) return
  // The cover is made from the saved design after payment, so it must be
  // saved before they pay.
  if (coverSaving.value !== 'idle' && !(await flushCoverDesign())) {
    alert("We couldn't save your cover design. Please check your connection and try again.")
    return
  }
  generatingPrintId.value = story.id
  bindingModalOpen.value  = false

  try {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    const binding = bindingOptions.find((b) => b.id === selectedBindingId.value)!
    const pageCount = bindingModalPageCount.value || 0
    const price = getPrintPrice(binding.id, pageCount)

    // The Keepsake (£79) includes one printed hardback. If they have an
    // unspent credit, redeem it instead of charging again. The endpoint
    // returns the same success URL Stripe would have, so everything that
    // happens after this point is unchanged.
    if (printCreditCount.value > 0) {
      const { data: { session } } = await supabase.auth.getSession()

      const creditResponse = await fetch(`${API_BASE}/redeem-print-credit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({
          storyId:    story.id,
          storyTitle: story.title || 'My Story',
          podId:      binding.podId,
          pageCount,
          ...bookChoicesBody(),
        }),
      })

      // Parse defensively: a 404 or a Render error page is HTML, not JSON, and
      // response.json() on it throws a SyntaxError that says nothing useful
      // about what actually went wrong.
      let creditResult: any = {}
      try {
        creditResult = await creditResponse.json()
      } catch {
        creditResult = {}
      }

      if (creditResponse.ok && creditResult.url) {
        window.location.href = creditResult.url
        return
      }

      // 402 means the credit was already spent — fall through and charge.
      // Anything else is a real failure and must NOT quietly become a sale:
      // someone holding a credit should see an error, not a payment screen
      // for a book they have already bought.
      if (creditResponse.status !== 402) {
        throw new Error(
          creditResult.error || `Could not redeem your included book (${creditResponse.status}).`,
        )
      }

      printCreditCount.value = 0
    }

    console.log('Sending to checkout:', {
      amount: Math.round(price * 100),
      podId: binding.podId,
      binding: binding.label,
      pageCount,
    })

    const response = await fetch(`${API_BASE}/create-print-checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId:     user.id,
        storyId:    story.id,
        storyTitle: story.title || 'My Story',
        amount:     Math.round(price * 100), // pence — now correctly bracketed by real page count
        podId:      binding.podId,
        binding:    binding.label,
        includesPhotoBook:  binding.includesPhotoBook,
        pageCount,
        ...bookChoicesBody(),
      }),
    })

    const { url, error } = await response.json()
    if (error) throw new Error(error)
    window.location.href = url

  } catch (err) {
    console.error('Print checkout error:', err)
    alert('Something went wrong. Please try again.')
  } finally {
    generatingPrintId.value = null
  }
}

// Step 2 — generate PDFs and open modal (called after Stripe payment success)
async function openPrintModal(story: any, sessionId: string) {
  generatingPrintId.value = story.id
  try {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    const storyTitle = story.title || 'My Story'

    // The order's metadata says which book was bought and with which words.
    const sessionResponse = await fetch(`${API_BASE}/stripe-session/${sessionId}`)
    const sessionData     = await sessionResponse.json()
    const podId           = sessionData.metadata?.podId || POD_PACKAGE_ID
    const amountCharged   = parseInt(sessionData.metadata?.amount || '2998') / 100
    const bookOptions     = bookOptionsFromMetadata(sessionData.metadata, story)
    console.log('Session metadata:', JSON.stringify(sessionData.metadata))

    // The cover design saved before payment, read fresh. A story without one
    // prints the Original style exactly as before (and the order's own
    // subtitle choice, for orders started before cover styles).
    const savedDesign = await fetchSavedDesign(story.id)
    const coverPath = story.cover_image_url ? extractStoragePath(story.cover_image_url) : null
    const design: CoverDesign | null = savedDesign
      ? normaliseDesign(savedDesign, defaultDesign({ title: storyTitle, subtitle: bookOptions.subtitle ?? null, photoPath: coverPath }))
      : null
    if (design) bookOptions.subtitle = design.subtitle
    const subtitle = bookOptions.subtitle ?? null
    const coverPhotoUrl = design?.photo ? await signPhoto(design.photo.path) : null
    if (design?.photo && !coverPhotoUrl) throw new Error('The cover photo could not be opened')

    async function getAllImagesForExport() {
      return getProjectImagesForExport(story.id)
    }

    // Reuse the interior PDF generated earlier in prepareInteriorForPricing
    // (before checkout) if it's still available for this story — avoids
    // regenerating the same PDF twice. Falls back to regenerating if the
    // page was refreshed or the cached blob isn't for this story.
    let interiorBlob: Blob
    let actualPageCount: number

    if (
      bindingModalInteriorBlob.value &&
      bindingModalStory.value?.id === story.id &&
      bindingModalBuiltKey === optionsKey(bookOptions, story.title)
    ) {
      interiorBlob = bindingModalInteriorBlob.value
      actualPageCount = bindingModalPageCount.value!
      console.log('Reusing pre-generated interior PDF, page count:', actualPageCount)
    } else {
      const mergedSections = await bookSectionsFor(story)

      const result = await exportTrueBookAsBlob(
        story, mergedSections, getAllImagesForExport, loadImageAsBase64, story.cover_image_url || '', bookOptions
      )
      interiorBlob = result.blob
      actualPageCount = result.pageCount
      console.log('Regenerated interior PDF (no cached version available), page count:', actualPageCount)
    }


// Only generate photo book if they purchased the bundle
const includesPhotoBook = sessionData.metadata?.includesPhotoBook === 'true'
const photoBookBlob = includesPhotoBook
  ? await exportPhotoBookAsBlob(story.id, story.cover_image_url || '', getAllImagesForExport)
  : null
// Get exact cover dimensions from Lulu for this page count and binding —
// ALWAYS call the real API, for every binding type. Hardcoding case wrap
// and dust jacket dimensions here previously caused Lulu order rejections
// once page count or Lulu's own spec drifted from the hardcoded values
// (incident June 2026 — case wrap order rejected, dimensions outside
// Lulu's accepted tolerance).
let luluWidth: number
let luluHeight: number
let luluSpine: number

const dimsResponse = await fetch(`${API_BASE}/lulu-cover-dimensions`, {
  method: 'POST',
  headers: await authHeaders({ 'Content-Type': 'application/json' }),
  body: JSON.stringify({
    pod_package_id:      podId,
    interior_page_count: actualPageCount,
    unit:                'mm',
  }),
})

if (!dimsResponse.ok) {
  const errText = await dimsResponse.text()
  console.error('Lulu cover dimensions request failed:', errText)
  throw new Error('Could not get cover dimensions from Lulu. Please try again or contact support.')
}

const dims = await dimsResponse.json()
console.log('Raw dims response:', JSON.stringify(dims))
luluWidth  = parseFloat(dims.width)
luluHeight = parseFloat(dims.height)
// Lulu returns the spine in the same response. Pass it through — deriving it
// from a hardcoded wrap constant is what shifted the hardcover front panel.
luluSpine  = parseFloat(dims.spine ?? dims.spine_mm ?? dims.spine_width ?? dims.spine_width_mm ?? '0')
console.log('Cover dims from Lulu for', podId, ':', luluWidth, luluHeight)

console.log('Converted dims mm:', luluWidth, luluHeight)

    // Generate cover PDF using Lulu's exact dimensions
    const coverBlob = await generateCoverPDF({
      title:         storyTitle,
      subtitle,
      pageCount:     actualPageCount,
      coverImageUrl: story.cover_image_url || '',
      loadImageAsBase64,
      luluWidth:     luluWidth,
      luluHeight:    luluHeight,
      luluSpine:     luluSpine,
      // From the package's binding segment (.CW. / .LW. / .PB.), so matte,
      // gloss, premium and standard colour all get the right layout.
      bindingType:   bindingFromPodId(podId),
      design,
      photoUrl:      coverPhotoUrl,
    })

if (debugPdfEnabled()) {
  const stamp = `${podId}-${actualPageCount}p`
  downloadBlob(coverBlob, `cover-${stamp}.pdf`)
  downloadBlob(interiorBlob, `interior-${stamp}.pdf`)
  console.log(
    `[debug] saved cover + interior · ${podId} · ${actualPageCount} pages · ` +
    `sheet ${luluWidth}x${luluHeight}mm · spine ${luluSpine}mm`,
  )
}

    // Generate separate cover for photo book — premium softcover dimensions
let photoBookCoverBlob: Blob | null = null
if (includesPhotoBook) {
  photoBookCoverBlob = await generateCoverPDF({
    title:         `${storyTitle} — Photo Book`,
    subtitle:      'A collection of memories and moments',
    pageCount:     32,
    coverImageUrl: story.cover_image_url || '',
    loadImageAsBase64,
    luluWidth:     314.5,
    luluHeight:    234.95,
    bindingType:   'softcover',
  })
}


    printModalData.value = {
      interiorBlob,
      coverBlob,
      photoBookBlob,        // ← add this
       photoBookCoverBlob,   // ← add
      pageCount:       actualPageCount,
      storyTitle,
      storyId:         story.id,
      userId:          user.id,
      userEmail:       user.email || '',
      stripePaymentId: sessionId,
      printCost:  amountCharged,
      podId:           podId,                                    // ← add
  bindingLabel:    sessionData.metadata?.binding || 'Softcover', // ← add
      quantity:        parseInt(sessionData.metadata?.quantity || '1', 10) || 1,
      included:        String(sessionId).startsWith('credit_'),
      // Kept with the order so a reprint matches.
      coverDesign:     design ?? defaultDesign({ title: storyTitle, subtitle, photoPath: coverPath }),
    }
    printModalOpen.value = true

  } catch (err) {
    console.error('Print modal error:', err)
    alert('Something went wrong preparing your book. Please try again.')
  } finally {
    generatingPrintId.value = null
  }
}

function onOrdered(printJobId: string) {
  track('print_book_ordered', { print_job_id: printJobId })
  // A credit may have just been spent — don't leave "included" showing.
  loadPrintCredits()
  loadPendingPrintOrders()
}

// ─── Paid books still waiting for an address ─────────────────────────────────
// The server writes a print_orders row as soon as a book is paid for. If the
// address screen was closed, the order waits here (and an email goes after an
// hour) instead of being lost. Also catches people whose login dropped the
// link's ?print=… parameters.
const pendingPrintOrders = ref<any[]>([])

async function loadPendingPrintOrders() {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return
  const { data, error } = await supabase
    .from('print_orders')
    .select('id, payment_ref, story_id, story_title, binding, status')
    .eq('user_id', user.id)
    .in('status', ['AWAITING_ADDRESS', 'FAILED'])
    .order('created_at', { ascending: false })
  if (error) { console.error('Pending print orders:', error.message); return }
  pendingPrintOrders.value = (data || []).filter((o: any) => o.payment_ref && o.story_id)
}

async function resumePrintOrder(order: any) {
  const story = stories.value.find((s: any) => s.id === order.story_id)
  if (!story) { alert("We couldn't find that story. Please email hello@tellmeyourstory.uk and we'll sort it out."); return }
  track('print_order_resumed', { failed: order.status === 'FAILED' })
  await openPrintModal(story, order.payment_ref)
}

// ─── CRUD ─────────────────────────────────────────────────────────────────────

async function createStory(type: string, source = 'dashboard', plan = '') {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return

  const { data, error } = await supabase
    .from('story_projects')
    .insert([{ user_id: user.id, title: getStoryTitle(type), story_type: type }])
    .select()
    .single()

  if (!error && data) {
    track('story_started', { source, story_type: type })
    if (plan) {
      try { localStorage.removeItem('tmys-pending-plan') } catch { /* not essential */ }
      router.push(`/story/${data.id}?plan=${plan}`)
    } else {
      router.push(`/story/${data.id}`)
    }
  }
}

async function fetchStories() {
  const { data, error } = await supabase
    .from('story_projects')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) { console.error('Fetch stories error:', error.message); return }

  if (data) {
    const storiesWithProgress = await Promise.all(
      data.map(async story => ({ ...story, progress: await getProgress(story) }))
    )
   stories.value = storiesWithProgress
   loadStorytellerLinks(storiesWithProgress.map((s: any) => s.id))
    isFirstTimeUser.value = storiesWithProgress.length === 0
    storiesLoaded.value = true

    // Cover URLs are signed and expire after 7 days. Without this they render
    // as broken images until someone opens the story and comes back.
    await refreshStoryCovers(stories.value)
  }
}

function openStory(id: string) { router.push(`/story/${id}`) }

async function deleteStory(id: string) {
  if (deletingStoryId.value) return
  if (!window.confirm('Are you sure you want to delete this story?')) return

  deletingStoryId.value = id
  const { error } = await supabase.from('story_projects').delete().eq('id', id)
  if (error) { console.error('Delete error:', error.message); alert(error.message) }
  deletingStoryId.value = null
  await fetchStories()
}

async function getProgress(story: any) {
  try {
    // Answered questions out of the story's own questions (hidden ones left out).
    const { visible } = await loadQuestionList(story.id)
    const total     = visible.length
    const completed = visible.filter((q) => q.answered).length
    return total === 0 ? 0 : Math.round((completed / total) * 100)
  } catch (err) {
    console.error('Progress error:', err)
    return 0
  }
}

async function loadUserAccess() {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) { userAccess.value = []; return }

  const { data, error } = await supabase
    .from('user_access').select('*').eq('user_id', user.id)
  if (error) { console.error('User access error:', error.message); userAccess.value = []; return }
  userAccess.value = data || []
}

// ─── Lifecycle ────────────────────────────────────────────────────────────────

onMounted(async () => {
  await loadUserAccess()
  await loadPrintCredits()
  await fetchStories()
  await loadPendingPrintOrders()

  // Detect return from Stripe print payment
  const params      = new URLSearchParams(window.location.search)
  const printStatus = params.get('print')
  const storyId     = params.get('story')
  const sessionId   = params.get('session_id')

  if (printStatus === 'success' && storyId && sessionId) {
    window.history.replaceState({}, '', '/dashboard')
    await nextTick()
    const story = stories.value.find((s: any) => s.id === storyId)
    if (story) await openPrintModal(story, sessionId)
  }

  // ─── Auto-checkout from register-as-premium flow ──────────────────────────
  // Plan comes from ?plan= (register redirect / confirmation email link).
  // Backup: RegisterView also saves it to localStorage, for people who confirm
  // their email and then log in via /login instead of clicking the link.
  // The backup is only trusted for a brand-new account (under 24h old) so a
  // stale value can never send an existing user to checkout by surprise.
  const VALID_PLANS = ['tier1', 'tier2', 'tier3', 'tier4', 'bundle']
  const PLAN_STORAGE_KEY = 'tmys-pending-plan'

  let storedPlan: string | null = null
  try {
    storedPlan = localStorage.getItem(PLAN_STORAGE_KEY)
    localStorage.removeItem(PLAN_STORAGE_KEY)
  } catch {
    // storage unavailable
  }

  const { data: { user: currentUser } } = await supabase.auth.getUser()
  const isNewAccount =
    !!currentUser?.created_at &&
    Date.now() - new Date(currentUser.created_at).getTime() < 24 * 60 * 60 * 1000

  // Story type picked on the homepage ("Whose story?") — same rules as the plan.
  const queryType = params.get('type')
  // Clear any saved choice, but don't act on it: a leftover value was opening
  // a Mum story for people who never picked one.
  takePendingStoryType()
  const pendingStoryType = isValidStoryType(queryType) ? queryType : null

  const queryPlan = params.get('plan')
  const planFromRegister =
    queryPlan && VALID_PLANS.includes(queryPlan)
      ? queryPlan
      : storedPlan && VALID_PLANS.includes(storedPlan) && isNewAccount
        ? storedPlan
        : null

  if (planFromRegister) {
    // Clear the param so refresh doesn't re-trigger
    if (queryPlan || queryType) window.history.replaceState({}, '', '/dashboard')

    // No story type chosen yet? Don't guess. Keep the plan and let them pick
    // on the first-run screen; checkout happens as soon as they do.
    if (!pendingStoryType && stories.value.length === 0) {
      planAfterFirstStory.value = planFromRegister
      try { localStorage.setItem(PLAN_STORAGE_KEY, planFromRegister) } catch { /* not essential */ }
      return
    }

    const user = currentUser
    if (!user) return

    // Use the story they already have; otherwise create the type they picked
    let targetStoryId = stories.value[0]?.id

    if (!targetStoryId && pendingStoryType) {
      const { data: newStory, error: storyErr } = await supabase
        .from('story_projects')
        .insert([{
          user_id: user.id,
          title: getStoryTitle(pendingStoryType),
          story_type: pendingStoryType,
        }])
        .select()
        .single()

      if (storyErr || !newStory) {
        console.error('Auto-create story failed:', storyErr?.message)
        return
      }
      targetStoryId = newStory.id
      track('story_auto_created', { source: 'register_premium', plan: planFromRegister })
    }

    // Nothing to open (no story and no chosen type) — let them pick first
    if (!targetStoryId) {
      planAfterFirstStory.value = planFromRegister
      return
    }

    track('checkout_from_register', { plan: planFromRegister, source: queryPlan ? 'query' : 'stored' })

    // Forward to editor with plan param — editor triggers checkout
    router.push(`/story/${targetStoryId}?plan=${planFromRegister}`)
    return
  }

  // ─── Free signup from a homepage "Whose story?" button ───────────────────
  // Brand-new user with no stories → open the story they picked straight away.
  if (pendingStoryType) {
    if (queryType) window.history.replaceState({}, '', '/dashboard')
    if (stories.value.length === 0) {
      await createStory(pendingStoryType, 'homepage_story_type')
    }
  }

})
</script>
<style scoped>
.font-display {
  font-family: 'Playfair Display', Georgia, serif;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>