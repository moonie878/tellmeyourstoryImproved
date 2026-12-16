<template>
  <!-- Success state -->
  <div v-if="route.query.success" class="min-h-screen bg-[#F5F0E8] flex items-center justify-center px-5">
    <div class="w-full max-w-md rounded-3xl bg-white p-8 text-center shadow-sm">
      <!-- Only once the webhook has saved the gift (it's what sends the email). -->
      <template v-if="giftWait === 'ready'">
        <p class="text-5xl">🎁</p>
        <h1 class="mt-4 font-display text-2xl font-bold text-stone-900">Gift purchased</h1>
        <template v-if="route.query.scheduled">
          <p class="mt-3 text-sm leading-6 text-stone-600">
            We'll email your gift to them at the time you chose. We're sending you a confirmation now,
            with the gift link as a backup.
          </p>
          <p class="mt-3 text-sm leading-6 text-stone-600">
            Need to change the date or their address? Just reply to your confirmation email.
          </p>
        </template>
        <template v-else>
          <p class="mt-3 text-sm leading-6 text-stone-600">
            We're sending your gift link to your email now. Share it with them whenever you're ready.
          </p>
          <p class="mt-3 text-sm leading-6 text-stone-600">
            Giving it in person? Print the email or write the link in a card — it works whenever they open it,
            and there's no deadline to use it.
          </p>
        </template>
        <p class="mt-4 text-xs text-stone-400">
          Can't find the email? Check your spam folder or contact
          <a href="mailto:hello@tellmeyourstory.uk" class="text-[#7C5C3B] hover:underline">hello@tellmeyourstory.uk</a>
        </p>
        <router-link to="/" class="mt-6 inline-block rounded-full bg-[#7C5C3B] px-6 py-2.5 text-sm font-medium text-white transition hover:opacity-90">
          Back to home
        </router-link>
      </template>
      <template v-else>
        <p class="text-5xl">🎁</p>
        <h1 class="mt-4 font-display text-2xl font-bold text-stone-900">Thank you</h1>
        <p v-if="giftWait === 'checking'" class="mt-3 text-sm leading-6 text-stone-600" role="status">Confirming your payment…</p>
        <template v-else>
          <p class="mt-3 text-sm leading-6 text-stone-600" role="status">We're just confirming your payment, this can take a minute.</p>
          <p v-if="giftWait === 'error'" class="mt-3 text-sm leading-6 text-stone-600">
            If this doesn't update, email
            <a href="mailto:hello@tellmeyourstory.uk" class="font-semibold text-[#7C5C3B] underline">hello@tellmeyourstory.uk</a>.
          </p>
          <button type="button" class="mt-5 min-h-[44px] rounded-full border border-stone-300 px-6 text-sm font-semibold text-stone-800" @click="confirmGiftPayment">Refresh</button>
        </template>
      </template>
    </div>
  </div>

  <div v-else class="min-h-screen bg-[#F5F0E8]">

    <!--
      Campaign confirmation. Someone arriving on ?campaign=christmas previously
      saw full price in the hero and only found the discount if they scrolled as
      far as the product cards — so the people the link was sent to were the
      least likely to see it. This says so straight away, and carries the print
      deadline, which motivates harder than the money does.
    -->
    <div
      v-if="campaignDiscountRef > 0"
      class="bg-[#7C5C3B] px-5 py-3 text-center text-white"
    >
      <p class="text-sm font-medium">
        Your {{ campaignDiscountRef }}% {{ campaignLabel }} discount is applied
      </p>
      <p v-if="showChristmasNote" class="mt-0.5 text-xs text-[#E8DDD0]">
        Their gift can arrive by email on Christmas morning. A printed book is made once their story is written, so it arrives after Christmas.
      </p>
    </div>

    <!-- Hero -->
    <section class="relative overflow-hidden bg-[#1C1917] px-5 py-16 sm:px-8 sm:py-24">
      <div class="relative mx-auto max-w-4xl">
        <div class="grid items-center gap-12 md:grid-cols-2">

          <!-- Left — copy -->
          <div class="text-center md:text-left">
            <p class="text-[11px] font-medium uppercase tracking-[0.22em] text-[#9C7C5C]">
              A gift that lasts forever
            </p>
            <h1 class="mt-4 font-display text-3xl font-bold leading-tight text-white sm:text-4xl md:text-[2.75rem]">
              Give them the gift of<br/>
              <em class="italic text-[#C4A882]">telling their story</em>
            </h1>

            <!--
              First screen on a phone. Before this, a 390px screen showed only the
              heading and the intro: no price and no button until well below the
              fold (PostHog, Nov 2026: 0% of mobile /gift landings clicked a CTA).
              Prices come from the same data as the cards, so they always match
              what checkout charges. The full list stays in the cards below.
            -->
            <div class="mx-auto mt-6 max-w-sm text-left md:mx-0">
              <ul class="divide-y divide-[#3C3430] rounded-2xl border border-[#3C3430] bg-[#2C2420]">
                <li class="flex items-baseline justify-between gap-3 px-4 py-3">
                  <span class="text-sm text-[#E8DDD0]">The Keepsake · printed hardback</span>
                  <span class="whitespace-nowrap">
                    <span class="font-display text-lg font-bold text-white">£{{ keepsake.displayPrice }}</span>
                    <span v-if="keepsake.originalPrice" class="ml-1.5 text-xs text-[#8C847E] line-through">£{{ wasPrice(keepsake.originalPrice) }}</span>
                  </span>
                </li>
                <li class="flex items-baseline justify-between gap-3 px-4 py-3">
                  <span class="text-sm text-[#E8DDD0]">Digital story gift</span>
                  <span class="whitespace-nowrap">
                    <span class="text-xs text-[#A8A29E]">from </span>
                    <span class="font-display text-lg font-bold text-white">£{{ cheapestDigital.displayPrice }}</span>
                    <span v-if="cheapestDigital.originalPrice" class="ml-1.5 text-xs text-[#8C847E] line-through">£{{ wasPrice(cheapestDigital.originalPrice) }}</span>
                  </span>
                </li>
              </ul>
              <button
                type="button"
                data-test="gift-hero-cta"
                @click="scrollToGifts"
                class="mt-4 min-h-[52px] w-full rounded-full bg-[#7C5C3B] px-6 text-sm font-semibold text-white shadow-lg transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#C4A882]/40"
              >
                {{ heroCtaLabel }}
              </button>
            </div>

            <p class="mt-5 text-sm leading-7 text-[#A8A29E] sm:text-base">
              For the parent, grandparent, or person whose memories deserve to be kept. They answer thoughtful questions in their own words — and record their voice, so family can hear them tell it.
            </p>
            <div class="mt-7 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-[#8C847E] md:justify-start">
              <span>✦ One-time payment</span>
              <span>✦ No subscription</span>
              <span>✦ Instant gift link, or emailed to them on the day</span>
            </div>
          </div>

          <!-- Right — gift card mockup -->
          <div class="flex justify-center">
            <div class="w-full max-w-[280px]">
              <div class="rounded-2xl bg-[#2C2420] p-6 shadow-2xl">
                <p class="text-[10px] font-medium uppercase tracking-widest text-[#9C7C5C]">Tell Me Your Story</p>
                <p class="mt-3 font-display text-lg font-medium text-white">🎁 A gift for Mum</p>
                <div class="mt-4 rounded-xl border-l-2 border-[#7C5C3B] bg-[#3C3430] p-4">
                  <p class="font-serif text-xs italic leading-relaxed text-[#C4A882]">
                   "I'd love to hear your stories properly. There's no rush and no right answers — just talk whenever you feel like it."
                  </p>
                </div>
                <div class="mt-4 flex items-center justify-between border-t border-[#3C3430] pt-4">
                  <p class="text-xs text-stone-400">Story + Photos</p>
                  <p class="font-display text-lg font-bold text-white">£{{ storyPhotosPrice }}</p>
                </div>
              </div>
              <div class="mx-5 h-2.5 rounded-b-xl bg-black/25"></div>
            </div>
          </div>

        </div>
      </div>
    </section>

    <!-- Gift cards (the hero button scrolls here) -->
    <section id="choose-gift" class="mx-auto max-w-5xl scroll-mt-20 px-5 py-14 sm:px-8 sm:py-16">

      <div class="text-center">
        <p class="text-[11px] font-medium uppercase tracking-[0.22em] text-[#9C7C5C]">Choose a gift</p>
        <h2 class="mt-3 font-display text-2xl font-bold text-stone-900 sm:text-3xl">
          Pick what feels right
        </h2>
        <p class="mx-auto mt-3 max-w-lg text-sm leading-6 text-stone-500">
          Every gift includes 100+ guided questions and voice recording, with a QR code beside each recorded story
          if they order a printed book (from £{{ printFrom }} including UK delivery).
          They can add their own questions, or reword ours, once they start.
        </p>
        <!--
          Someone choosing a gift could not see what any of it looked like
          without leaving this page via the top nav. Opens in a new tab so they
          keep their place.
        -->
        <a
          href="/example"
          target="_blank"
          rel="noopener"
          class="mt-4 inline-flex items-center gap-1.5 rounded-full border border-[#E8DDD0] bg-white px-4 py-2 text-sm font-medium text-[#7C5C3B] transition hover:border-[#7C5C3B]"
        >
          See a finished story first
          <span aria-hidden="true">→</span>
        </a>

        <!-- Gift buyers are the most nervous buyers: show the rating before any price. -->
        <a
          :href="TRUSTPILOT_URL"
          target="_blank"
          rel="noopener noreferrer"
          class="mt-3 flex items-center justify-center gap-2 text-sm text-stone-600 transition hover:text-stone-900"
        >
          <span class="text-base tracking-wide text-[#00B67A]" aria-hidden="true">★★★★★</span>
          <span>Rated <strong class="text-stone-900">5.0</strong> on <span class="font-semibold text-[#00B67A]">Trustpilot</span></span>
          <span class="text-xs text-stone-400">· 10 reviews</span>
        </a>
      </div>

      <!--
        The Keepsake sits above the grid, full width. It is the only gift that
        includes the printed book, so putting it in the 2x2 would both make an
        odd fifth cell and bury the one option where the recipient never sees a
        price at all.
      -->
      <div v-if="keepsake" class="mt-10 overflow-hidden rounded-3xl bg-[#1C1917]">
        <div class="grid items-center gap-6 p-7 sm:p-8 md:grid-cols-[1.5fr_1fr]">
          <div>
            <p class="text-[10px] font-medium uppercase tracking-[0.2em] text-[#9C7C5C]">
              The whole gift — nothing left for them to buy
            </p>
            <h3 class="mt-2.5 font-display text-2xl font-bold text-white">{{ keepsake.label }}</h3>
            <p class="mt-2 text-sm leading-6 text-[#A8A29E]">{{ keepsake.description }}</p>
            <ul class="mt-4 grid gap-2 sm:grid-cols-2">
              <li
                v-for="feature in keepsake.features"
                :key="feature"
                class="flex items-start gap-2 text-[13px] leading-5 text-[#E8DDD0]"
              >
                <span class="mt-0.5 flex-shrink-0 text-[#9C7C5C]">✓</span>{{ feature }}
              </li>
            </ul>
          </div>

          <div class="flex flex-col items-start gap-3 md:items-end md:text-right">
            <div>
              <div class="flex items-baseline gap-2 md:justify-end">
                <span class="font-display text-4xl font-bold text-white">£{{ keepsake.displayPrice }}</span>
                <span v-if="keepsake.originalPrice" class="text-sm text-[#6C6460] line-through">£{{ keepsake.originalPrice }}</span>
              </div>
              <p class="mt-1 text-[11px] text-[#9C7C5C]">Hardback and UK delivery included</p>
              <p data-test="print-uk-note" class="mt-1 text-[11px] text-[#A8A29E]">{{ PRINT_DELIVERY_NOTE }}</p>
              <p v-if="christmasSeason" class="mt-1 max-w-[16rem] text-[11px] leading-4 text-[#A8A29E] md:ml-auto">The book is made once their story is written, so it arrives after Christmas.</p>
            </div>
            <button
              @click="selectProduct(keepsake)"
              class="w-full rounded-full bg-white px-8 py-3 text-sm font-semibold text-[#1C1917] transition hover:opacity-90 md:w-auto"
            >
              Gift this
            </button>
            <a
              href="/example"
              target="_blank"
              rel="noopener"
              class="text-xs text-[#9C7C5C] underline underline-offset-2 transition hover:text-white"
            >See what it looks like →</a>
          </div>
        </div>
      </div>

      <p class="mt-8 text-center text-xs font-medium uppercase tracking-[0.2em] text-stone-400">
        Or a digital gift
      </p>

      <div class="mt-5 grid gap-4 sm:grid-cols-2">

        <div
          v-for="product in products"
          :key="product.key"
          class="relative flex flex-col rounded-3xl border bg-white p-6 transition hover:shadow-lg sm:p-7"
          :class="product.featured
            ? 'border-[#7C5C3B] shadow-md ring-1 ring-[#7C5C3B]/20'
            : 'border-stone-200'"
        >
          <div
            v-if="product.featured"
            class="absolute -top-3 left-6 rounded-full bg-[#7C5C3B] px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-white"
          >
            Recommended
          </div>

          <p class="text-xs font-medium uppercase tracking-wider text-stone-400">{{ product.label }}</p>

          <div class="mt-3 flex items-baseline gap-2">
            <span class="font-display text-3xl font-bold text-stone-900">£{{ product.displayPrice }}</span>
            <span v-if="product.originalPrice" class="text-sm text-stone-400 line-through">£{{ product.originalPrice }}</span>
            <span
              v-if="product.saving"
              class="rounded-full bg-green-50 px-2 py-0.5 text-[11px] font-medium text-green-700"
            >Save {{ product.saving }}</span>
          </div>

          <p class="mt-2 text-sm leading-6 text-stone-600">{{ product.description }}</p>

          <ul class="mt-5 flex-1 space-y-2.5">
            <li
              v-for="feature in product.features"
              :key="feature"
              class="flex items-start gap-2.5 text-[13px] leading-5 text-stone-600"
            >
              <span class="mt-0.5 flex-shrink-0 text-[#7C5C3B]">✓</span>{{ feature }}
            </li>
          </ul>

          <button
            @click="selectProduct(product)"
            class="mt-6 w-full rounded-full py-3 text-sm font-semibold transition"
            :class="product.featured
              ? 'bg-[#7C5C3B] text-white hover:opacity-90'
              : 'border border-stone-300 bg-white text-stone-900 hover:bg-stone-50'"
          >
            Gift this
          </button>

          <a
            href="/example"
            target="_blank"
            rel="noopener"
            class="mt-3 text-center text-xs text-stone-400 underline underline-offset-2 transition hover:text-[#7C5C3B]"
          >See a sample →</a>
        </div>

      </div>

      <!-- What buyers say. Real Trustpilot reviews, the same ones on the homepage. -->
      <div class="mt-12">
        <p class="text-center text-[11px] font-medium uppercase tracking-[0.22em] text-[#9C7C5C]">What families say</p>
        <div class="mt-5 grid gap-4 md:grid-cols-3">
          <figure
            v-for="review in reviews"
            :key="review.name"
            class="flex flex-col rounded-2xl border border-[#E8DDD0] bg-white p-5"
          >
            <p class="text-sm tracking-wide text-[#00B67A]" aria-label="5 out of 5 stars">★★★★★</p>
            <blockquote class="mt-3 flex-1 text-sm italic leading-6 text-stone-600">"{{ review.quote }}"</blockquote>
            <figcaption class="mt-4 text-xs">
              <span class="font-semibold text-stone-800">{{ review.name }}</span>
              <span class="text-stone-400"> · Verified Trustpilot review</span>
            </figcaption>
          </figure>
        </div>
        <p class="mt-4 text-center">
          <a
            :href="TRUSTPILOT_URL"
            target="_blank"
            rel="noopener noreferrer"
            class="text-xs font-medium text-[#7C5C3B] underline underline-offset-2"
          >Read all reviews on Trustpilot →</a>
        </p>
      </div>
    </section>

    <!-- How it works -->
    <section class="bg-white px-5 py-14 sm:px-8 sm:py-16">
      <div class="mx-auto max-w-4xl">
        <h2 class="text-center font-display text-2xl font-bold text-stone-900 sm:text-3xl">
          How gifting works
        </h2>

        <div class="mt-10 grid gap-8 sm:grid-cols-3">
          <div class="text-center">
            <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#1C1917] font-display text-lg font-bold text-white">1</div>
            <p class="mt-4 text-sm font-semibold text-stone-900">You buy the gift</p>
            <p class="mt-2 text-xs leading-5 text-stone-500">
              Choose a tier, add a personal message, and pay securely. You'll receive a unique gift link by email straight away.
            </p>
          </div>
          <div class="text-center">
            <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#1C1917] font-display text-lg font-bold text-white">2</div>
            <p class="mt-4 text-sm font-semibold text-stone-900">Share it whenever</p>
            <p class="mt-2 text-xs leading-5 text-stone-500">
              Forward the email, copy the link into a card, or send it by WhatsApp. Or we can email it to them on the day you choose, like Christmas morning. There's no expiry.
            </p>
          </div>
          <div class="text-center">
            <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#1C1917] font-display text-lg font-bold text-white">3</div>
            <p class="mt-4 text-sm font-semibold text-stone-900">They start their story</p>
            <p class="mt-2 text-xs leading-5 text-stone-500">
              They open the link, create a free account, and their access unlocks automatically. Your message is waiting for them.
            </p>
          </div>
        </div>
      </div>
    </section>

    <!-- Occasions -->
    <section class="px-5 py-14 sm:px-8">
      <div class="mx-auto max-w-4xl text-center">
        <p class="text-[11px] font-medium uppercase tracking-[0.22em] text-[#9C7C5C]">Perfect for</p>
        <h2 class="mt-3 font-display text-2xl font-bold text-stone-900">
          Any moment worth marking
        </h2>
        <div class="mt-8 flex flex-wrap justify-center gap-2.5">
          <span
            v-for="occasion in occasions"
            :key="occasion"
            class="rounded-full border border-[#E8DDD0] bg-white px-4 py-2 text-sm text-stone-600"
          >{{ occasion }}</span>
        </div>
      </div>
    </section>
<!-- Internal link — Christmas -->
<section class="px-5 pb-14 sm:px-8">
  <div class="mx-auto max-w-3xl text-center">
    <p class="text-[15px] leading-[1.8] text-[#5C534E]">
      Buying for Christmas? Read our guide to
      <router-link
        to="/christmas-gifts-for-grandparents"
        class="font-medium text-[#7C5C3B] underline underline-offset-2"
      >Christmas gifts for grandparents</router-link>.
    </p>
  </div>
</section>
    <!-- Gift form modal -->
    <Transition name="fade">
      <div
        v-if="selectedProduct"
        class="fixed inset-0 z-50 flex overflow-y-auto bg-black/50 px-4 py-6"
        @click.self="selectedKey = null"
      >
        <!-- m-auto + the scrolling overlay: centred when it fits, scrolls on a short phone screen. -->
        <div class="m-auto w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">

          <!-- Modal header -->
          <div class="bg-[#F5F0E8] px-6 py-5">
            <h2 class="font-display text-lg font-bold text-stone-900">🎁 Send your gift</h2>
            <p class="mt-1 text-sm text-stone-500">
              {{ selectedProduct.label }} — <strong class="text-[#7C5C3B]">£{{ selectedProduct.displayPrice }}</strong>
            </p>
            <p v-if="selectedProduct.key === 'keepsake'" data-test="print-uk-note" class="mt-1 text-xs text-stone-500">{{ PRINT_DELIVERY_NOTE }}</p>
          </div>

          <!-- A real form, so Enter goes to payment (once). novalidate: the
               page's own messages explain what's missing. -->
          <form class="px-6 py-5" novalidate @submit.prevent="handleGiftCheckout">
            <!-- Inputs are 16px below sm, so iOS doesn't zoom in when one is tapped. -->
            <div class="space-y-4">
              <div>
                <label for="gift-recipient-name" class="text-xs font-medium text-stone-700">Who's it for?</label>
                <input
                  id="gift-recipient-name"
                  v-model="form.recipientName"
                  type="text"
                  maxlength="100"
                  placeholder="Mum, Dad, Grandad…"
                  :class="inputClass"
                />
              </div>
              <div>
                <label for="gift-buyer-email" class="text-xs font-medium text-stone-700">Your email</label>
                <input
                  id="gift-buyer-email"
                  v-model="form.buyerEmail"
                  type="email"
                  autocomplete="email"
                  placeholder="you@email.com"
                  :class="inputClass"
                />
                <p class="mt-1 text-[11px] text-stone-400">
                  {{ form.deliveryMode === 'scheduled' ? "We'll send your confirmation and a backup link here" : "We'll send the gift link here" }}
                </p>
              </div>
              <div>
                <label for="gift-message" class="text-xs font-medium text-stone-700">A personal message <span class="text-stone-400">(optional)</span></label>
                <textarea
                  id="gift-message"
                  v-model="form.giftMessage"
                  rows="3"
                  :maxlength="GIFT_MESSAGE_MAX"
                  placeholder="I'd love to hear your stories. No rush — just talk whenever you fancy it 🤍"
                  :class="[inputClass, 'resize-none']"
                />
                <p class="mt-1 flex justify-between gap-3 text-[11px] text-stone-400">
                  <span>They'll see this when they open the gift</span>
                  <span v-if="form.giftMessage.length > GIFT_MESSAGE_MAX - 100">{{ form.giftMessage.length }}/{{ GIFT_MESSAGE_MAX }}</span>
                </p>
              </div>

              <!-- How the gift reaches them -->
              <fieldset>
                <legend class="text-xs font-medium text-stone-700">How should it reach them?</legend>
                <div class="mt-1.5 space-y-2">
                  <label
                    class="flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 transition"
                    :class="form.deliveryMode === 'buyer' ? 'border-[#7C5C3B] bg-[#FAF7F4]' : 'border-stone-200'"
                  >
                    <input v-model="form.deliveryMode" type="radio" value="buyer" class="mt-1 accent-[#7C5C3B]" />
                    <span class="text-sm text-stone-800">Send the gift link to me</span>
                  </label>
                  <label
                    class="flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 transition"
                    :class="form.deliveryMode === 'scheduled' ? 'border-[#7C5C3B] bg-[#FAF7F4]' : 'border-stone-200'"
                  >
                    <input v-model="form.deliveryMode" type="radio" value="scheduled" class="mt-1 accent-[#7C5C3B]" />
                    <span class="text-sm text-stone-800">Email it to them on a date I choose</span>
                  </label>
                </div>
              </fieldset>

              <div v-if="form.deliveryMode === 'scheduled'" class="space-y-4 rounded-2xl bg-stone-50 p-4">
                <div>
                  <label for="gift-recipient-email" class="text-xs font-medium text-stone-700">Their email</label>
                  <input
                    id="gift-recipient-email"
                    v-model="form.recipientEmail"
                    type="email"
                    autocomplete="off"
                    placeholder="their@email.com"
                    :class="inputClassWhite"
                  />
                </div>
                <div class="grid grid-cols-[1.4fr_1fr] gap-3">
                  <div>
                    <label for="gift-deliver-date" class="text-xs font-medium text-stone-700">Date</label>
                    <input
                      id="gift-deliver-date"
                      v-model="form.deliverDate"
                      type="date"
                      :min="minDate"
                      :max="maxDate"
                      :class="inputClassWhite"
                    />
                  </div>
                  <div>
                    <label for="gift-deliver-time" class="text-xs font-medium text-stone-700">Time (UK)</label>
                    <select
                      id="gift-deliver-time"
                      v-model="form.deliverTime"
                      :class="inputClassWhite"
                    >
                      <option v-for="t in DELIVERY_TIMES" :key="t.value" :value="t.value">{{ t.label }}</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label for="gift-buyer-name" class="text-xs font-medium text-stone-700">Your name, as they'll see it</label>
                  <input
                    id="gift-buyer-name"
                    v-model="form.buyerDisplayName"
                    type="text"
                    :maxlength="GIFT_NAME_MAX"
                    autocomplete="name"
                    placeholder="Sarah"
                    :class="inputClassWhite"
                  />
                  <p class="mt-1 text-[11px] text-stone-400">The email will say it's from {{ form.buyerDisplayName.trim() || 'you' }}</p>
                </div>
              </div>
            </div>

            <p
              v-if="deliverySummary"
              class="mt-4 rounded-xl bg-[#F5F0E8] px-3.5 py-3 text-sm leading-6 text-stone-700"
            >{{ deliverySummary }}</p>

            <p v-if="formError" class="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{{ formError }}</p>

            <div class="mt-5 flex gap-3">
              <button
                type="button"
                @click="selectedKey = null"
                class="flex-1 rounded-full border border-stone-200 py-3 text-sm text-stone-600 transition hover:bg-stone-50"
              >Cancel</button>
              <button
                type="submit"
                :disabled="loading"
                class="flex-1 rounded-full bg-[#7C5C3B] py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
              >
                {{ loading ? 'Preparing…' : 'Continue to payment' }}
              </button>
            </div>

            <p class="mt-3 text-center text-[11px] text-stone-400">
              Secure payment via Stripe · No subscription
            </p>
          </form>

        </div>
      </div>
    </Transition>

  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { waitForPayment, type PaymentWait } from '../lib/paymentStatus'
import { PRINTED_BOOK_FROM_PRICE, PRINT_DELIVERY_NOTE } from '../lib/printPricing'
import { isChristmasSeason } from '../lib/christmas'
import { anonymousAnalyticsId } from '../lib/posthog'
import {
  GIFT_MESSAGE_MAX, GIFT_NAME_MAX, DELIVERY_TIMES,
  londonToday, latestDate, isFutureLondon, describeDelivery, isEmail,
} from '../lib/giftSchedule'

const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'https://tellmeyourstoryimproved.onrender.com'
const printFrom = PRINTED_BOOK_FROM_PRICE.toFixed(2)

const route = useRoute()

// Gift success page: "Gift purchased" only once the webhook has saved it.
// A return address without a session id (a checkout started before this
// change) can't be checked, so it shows the old page straight away.
const giftWait = ref<'checking' | PaymentWait>('checking')
async function confirmGiftPayment() {
  const sessionId = typeof route.query.session_id === 'string' ? route.query.session_id : ''
  if (!sessionId) { giftWait.value = 'ready'; return }
  giftWait.value = 'checking'
  giftWait.value = await waitForPayment(sessionId)
}

// Campaign discounts live on the SERVER (GIFT_CAMPAIGNS in server.js), so the
// price charged can't be changed from the browser. We only ask the server
// what the discount is, to display it.
const campaignKey = typeof route.query.campaign === 'string' ? route.query.campaign : undefined
const campaignDiscountRef = ref(0)

/** "Christmas", "Mother's Day" … for the confirmation banner. */
const CAMPAIGN_LABELS: Record<string, string> = {
  christmas: 'Christmas',
  'mothers-day': "Mother's Day",
  'fathers-day': "Father's Day",
}
// Set while a site-wide sale (SITE_SALE in server.js) is running, e.g. "Black Friday".
const saleLabel = ref('')
// With no campaign link, the only discount that can apply is the public
// Christmas campaign (publicFrom in GIFT_CAMPAIGNS, server.js).
const campaignLabel = computed(
  () => saleLabel.value || (campaignKey && CAMPAIGN_LABELS[campaignKey]) || 'Christmas',
)

// A gifted printed book is made once their story is written, so it can never
// arrive for Christmas, whatever the print date. During the season the campaign
// banner says so, and points to Christmas-morning email instead (lib/christmas.ts).
const showChristmasNote = computed(() => campaignKey === 'christmas' && isChristmasSeason())
const christmasSeason = isChristmasSeason()

onMounted(async () => {
  if (route.query.success) void confirmGiftPayment()
  // Always ask: a site-wide sale applies even without a campaign link. The
  // server returns the bigger of the campaign and the sale, the same figure
  // checkout charges, so the page can never show a price checkout won't honour.
  try {
    const [campaignRes, saleRes] = await Promise.all([
      fetch(`${SERVER_URL}/gift-campaign/${encodeURIComponent(campaignKey || 'none')}`),
      fetch(`${SERVER_URL}/site-sale`),
    ])
    if (campaignRes.ok) campaignDiscountRef.value = Number((await campaignRes.json()).percent) || 0
    if (saleRes.ok) {
      const sale = await saleRes.json()
      if (Number(sale.percent) > 0 && sale.label) saleLabel.value = sale.label
    }
  } catch {
    // No discount shown if the server can't be reached — checkout still charges correctly
  }
})

const TRUSTPILOT_URL = 'https://uk.trustpilot.com/review/tellmeyourstory.uk'

// Word for word from Trustpilot. Keep in step with the homepage testimonials.
const reviews = [
  {
    name: 'Suzanne-May G.',
    quote: "I wasn't sure what to expect at first, but I found the app really easy to use. It guides you through everything step by step. I loved being able to add memories and stories in my own way, and seeing it all come together was really special.",
  },
  {
    name: 'Hollie',
    quote: "An amazing app to use to record your memories and make stories for your family to cherish! It's made to what you want and how you want to tell them. We absolutely love the ones we have made!",
  },
  {
    name: 'Jayne B.',
    quote: 'This app takes you through every step to create lovely memories and tributes. Such a lovely idea to create something truly special for family and friends to look back on.',
  },
]

const occasions = [
  'Birthdays',
  "Mother's Day",
  "Father's Day",
  'Christmas',
  'Anniversaries',
  'Retirement',
  'New grandchild',
  'Just because',
]

interface GiftProduct {
  key: string
  label: string
  description: string
  displayPrice: string
  originalPrice?: string
  saving?: string
  features: string[]
  featured: boolean
  discountPercent: number
}

function price(base: number): string {
  const d = campaignDiscountRef.value
  return d ? (base * (1 - d / 100)).toFixed(2) : base.toFixed(2)
}

const products = computed<GiftProduct[]>(() => {
  const campaignDiscount = campaignDiscountRef.value
  return [
  {
    key: 'single-story',
    label: 'Keepsake Book',
    description: 'One story type, beautifully designed as a PDF keepsake',
    displayPrice: price(3.99),
    originalPrice: campaignDiscount ? '3.99' : undefined,
    saving: campaignDiscount ? `${campaignDiscount}%` : undefined,
    features: [
      '100+ guided questions',
      'Voice recording with QR codes',
      'Beautifully typeset PDF keepsake',
      'Download and keep forever',
    ],
    featured: false,
    discountPercent: campaignDiscount,
  },
  {
    key: 'single-story-images',
    label: 'Story + Photos',
    description: 'One story type with photos woven into the keepsake',
    displayPrice: price(7.99),
    originalPrice: campaignDiscount ? '7.99' : undefined,
    saving: campaignDiscount ? `${campaignDiscount}%` : undefined,
    features: [
      'Everything in Keepsake Book',
      'Add photos to any answer',
      'Custom cover image',
      'Richer, more personal keepsake',
    ],
    featured: true,
    discountPercent: campaignDiscount,
  },
  {
    key: 'all-stories',
    label: 'All Stories',
    description: 'Every story type — Mum, Dad, Grandparents, and more',
    displayPrice: price(11.99),
    originalPrice: campaignDiscount ? '11.99' : undefined,
    saving: campaignDiscount ? `${campaignDiscount}%` : undefined,
    features: [
      'All 7 story types unlocked',
      'Unlimited stories',
      'Voice recording with QR codes',
      'Perfect for the whole family',
    ],
    featured: false,
    discountPercent: campaignDiscount,
  },
  {
    key: 'premium',
    label: 'Premium Keepsake',
    description: 'The complete experience — everything included',
    displayPrice: price(17.99),
    originalPrice: campaignDiscount ? '17.99' : undefined,
    saving: campaignDiscount ? `${campaignDiscount}%` : undefined,
    features: [
      'All story types and photos',
      'Premium layouts and cover design',
      'Tribute video creator',
      'Print-ready layouts for hardback',
    ],
    featured: false,
    discountPercent: campaignDiscount,
  },
]
})

/**
 * The Keepsake — rendered separately, above the grid.
 *
 * Kept out of `products` so the 2x2 of digital gifts stays a 2x2, and because
 * this is the only gift where the recipient never has to pay for anything
 * afterwards. Same campaign discount as everything else.
 */
const keepsake = computed<GiftProduct>(() => {
  const campaignDiscount = campaignDiscountRef.value
  return {
    key: 'keepsake',
    label: 'The Keepsake',
    description: 'Everything included, and a printed hardback posted to them — with QR codes that play their voice.',
    displayPrice: price(79),
    originalPrice: campaignDiscount ? '79.00' : undefined,
    saving: campaignDiscount ? `${campaignDiscount}%` : undefined,
    features: [
      'All 100+ guided questions',
      'Every story type unlocked',
      'Photos throughout the book',
      'Voice recording on every answer',
      'A printed hardback, posted to them',
      'Nothing more for them to pay',
    ],
    featured: true,
    discountPercent: campaignDiscount,
  }
})

// ─── Hero: prices and button on the first screen ─────────────────────────────

/** Cheapest digital gift, for "Digital story gift from £…". */
const cheapestDigital = computed(() =>
  products.value.reduce((a, b) => (Number(b.displayPrice) < Number(a.displayPrice) ? b : a)),
)

/** The price on the gift-card picture: Story + Photos, discounted like the card below. */
const storyPhotosPrice = computed(
  () => products.value.find((p) => p.key === 'single-story-images')?.displayPrice ?? price(7.99),
)

/** "79.00" → "79" for the crossed-out price. */
function wasPrice(p: string): string {
  return p.replace(/\.00$/, '')
}

/**
 * Must match GIFT_CAMPAIGNS.christmas.end in server.js. Only used for the
 * words "until 31 Dec": the percentage itself always comes from the server,
 * so the button can't promise a discount checkout won't apply.
 */
const CHRISTMAS_GIFT_OFFER_END = new Date('2026-12-31T23:59:59Z')

const heroCtaLabel = computed(() => {
  const d = campaignDiscountRef.value
  if (!d) return 'Choose their gift'
  // A site sale or another campaign link has its own end date: don't print ours.
  const isChristmasOffer = !saleLabel.value && (!campaignKey || campaignKey === 'christmas')
  return isChristmasOffer && new Date() <= CHRISTMAS_GIFT_OFFER_END
    ? `Choose their gift: ${d}% off until 31 Dec`
    : `Choose their gift: ${d}% off`
})

function scrollToGifts() {
  document.getElementById('choose-gift')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

const selectedKey = ref<string | null>(null)

/**
 * Recomputed if the campaign discount arrives after a product was picked.
 *
 * The Keepsake has to be looked up separately. It is deliberately NOT in
 * `products` so the digital grid stays a 2x2 — which meant selecting it found
 * nothing here, `selectedProduct` stayed null, and the modal (v-if on exactly
 * that) never opened. The £79 gift, the only one including the printed book,
 * was unbuyable from this page: the button simply did nothing.
 *
 * The server has always accepted it — GIFT_PRODUCTS.keepsake exists and grants
 * the print credit at redemption. Only this lookup was missing.
 */
const selectedProduct = computed<GiftProduct | null>(() => {
  if (!selectedKey.value) return null
  if (selectedKey.value === keepsake.value.key) return keepsake.value
  return products.value.find((p) => p.key === selectedKey.value) || null
})
const loading = ref(false)
const formError = ref('')

const form = ref({
  recipientName: '',
  buyerEmail: '',
  giftMessage: '',
  // ?schedule=1 (e.g. the homepage Christmas band) preselects "Email it to them on a date I choose".
  deliveryMode: (route.query.schedule === '1' ? 'scheduled' : 'buyer') as 'buyer' | 'scheduled',
  recipientEmail: '',
  deliverDate: '',
  deliverTime: '07:00',
  buyerDisplayName: '',
})

// Below sm the inputs are 16px, so iOS Safari doesn't zoom when one is tapped.
const INPUT_BASE =
  'mt-1.5 w-full rounded-xl border border-stone-200 px-3.5 py-3 text-base sm:text-sm focus:border-[#7C5C3B] focus:outline-none focus:ring-1 focus:ring-[#7C5C3B]/30'
const inputClass = `${INPUT_BASE} bg-stone-50`
const inputClassWhite = `${INPUT_BASE} bg-white`

// The prerendered page is built once, so these are worked out in the browser
// when the modal is used, not at build time.
const minDate = computed(() => (selectedKey.value ? londonToday() : ''))
const maxDate = computed(() => (selectedKey.value ? latestDate() : ''))

/** Problem with the scheduled-delivery fields, or '' if they're fine. */
function scheduleProblem(): string {
  const f = form.value
  if (!isEmail(f.recipientEmail)) return 'Please check their email address'
  if (!f.deliverDate) return 'Please choose the date to email it to them'
  if (f.deliverDate > latestDate()) return 'Please choose a date within the next 12 months'
  if (!isFutureLondon(f.deliverDate, f.deliverTime)) return 'Please choose a time in the future (UK time)'
  if (!f.buyerDisplayName.trim()) return "Please add your name as they'll see it"
  return ''
}

/** "We'll email Mum at mum@example.com at 7:00am on Friday 25 December." */
const deliverySummary = computed(() => {
  const f = form.value
  if (f.deliveryMode !== 'scheduled') return ''
  if (!isEmail(f.recipientEmail) || !f.deliverDate || !isFutureLondon(f.deliverDate, f.deliverTime)) return ''
  const who = f.recipientName.trim() || 'them'
  return `We'll email ${who} at ${f.recipientEmail.trim()} at ${describeDelivery(f.deliverDate, f.deliverTime)} (UK time).`
})

function selectProduct(product: GiftProduct) {
  selectedKey.value = product.key
  formError.value = ''
}

async function handleGiftCheckout() {
  if (loading.value) return   // Enter pressed again while it's working
  if (!form.value.recipientName.trim()) {
    formError.value = 'Please enter who the gift is for'
    return
  }
  if (!isEmail(form.value.buyerEmail)) {
    formError.value = form.value.deliveryMode === 'scheduled'
      ? 'Please enter your email so we can send you a confirmation'
      : 'Please enter your email so we can send you the gift link'
    return
  }
  const scheduled = form.value.deliveryMode === 'scheduled'
  if (scheduled) {
    const problem = scheduleProblem()
    if (problem) {
      formError.value = problem
      return
    }
  }

  loading.value = true
  formError.value = ''
  /** On the way to Stripe: the button stays greyed out until the page changes. */
  let leaving = false

  try {
    const response = await fetch(`${SERVER_URL}/create-gift-checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productKey:      selectedProduct.value!.key,
        buyerEmail:      form.value.buyerEmail.trim(),
        recipientName:   form.value.recipientName,
        giftMessage:     form.value.giftMessage,
        campaign:        campaignKey,
        // Anonymous PostHog id, only with analytics consent; left out otherwise.
        analyticsId:     anonymousAnalyticsId(),
        ...(scheduled ? {
          deliveryMode:     'scheduled',
          recipientEmail:   form.value.recipientEmail.trim(),
          deliverDate:      form.value.deliverDate,
          deliverTime:      form.value.deliverTime,
          buyerDisplayName: form.value.buyerDisplayName.trim(),
        } : {}),
      }),
    })

    const data = await response.json()
    if (data.url) {
      leaving = true
      window.location.href = data.url
    } else {
      // The server's checks (UK time, message length) explain themselves.
      formError.value = response.status === 400 && data.error
        ? data.error
        : 'Something went wrong. Please try again.'
    }
  } catch {
    formError.value = 'Could not connect. Please try again.'
  } finally {
    if (!leaving) loading.value = false
  }
}
</script>

<style scoped>
.font-display { font-family: 'Playfair Display', Georgia, serif; }
.fade-enter-active, .fade-leave-active { transition: opacity 0.2s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>