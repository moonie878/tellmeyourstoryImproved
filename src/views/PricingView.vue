<template>
  <main class="bg-[#F5F0E8] min-h-screen">

    <!-- Hero -->
    <section class="px-5 py-16 sm:px-8 sm:py-20">
      <div class="mx-auto max-w-3xl text-center">
        <p class="eyebrow">Pricing</p>
        <h1 class="mt-4 font-display text-3xl font-bold leading-tight tracking-[-0.02em] text-[#1C1917] sm:text-4xl md:text-5xl">
          Start free, upgrade when you're ready
        </h1>
        <p class="mx-auto mt-5 max-w-2xl text-base leading-7 text-[#5C534E] sm:text-lg">
           Try 5 questions free — no card needed. See your story take shape, then upgrade to unlock the full set and export your finished keepsake.
        </p>
        <div class="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-[#8C847E]">
          <span class="flex items-center gap-1.5"><span class="text-[#7C5C3B] font-semibold">✓</span> One-time payment</span>
          <span class="flex items-center gap-1.5"><span class="text-[#7C5C3B] font-semibold">✓</span> No subscription</span>
          <span class="flex items-center gap-1.5"><span class="text-[#7C5C3B] font-semibold">✓</span> No renewal</span>
        </div>
      </div>
    </section>

    <!-- ── The Keepsake — everything in one price ──────────────────────── -->
    <!--
      Deliberately above the comparison table and outside it. The table
      compares digital tiers; this is the only option that includes the
      physical book, and burying it as a sixth column would make it look
      like more of the same.
    -->
    <section id="keepsake" class="scroll-mt-20 px-5 pb-10 sm:px-8">
      <div class="mx-auto max-w-6xl">
        <div class="overflow-hidden rounded-3xl bg-[#1C1917]">
          <div class="grid items-center gap-8 p-8 sm:p-10 md:grid-cols-[1.4fr_1fr]">

            <div>
              <p class="text-[10px] font-medium uppercase tracking-[0.2em] text-[#9C7C5C]">
                Everything included
              </p>
              <h2 class="mt-3 font-display text-2xl font-bold text-white sm:text-3xl">
                The Keepsake
              </h2>
              <p class="mt-3 max-w-xl text-sm leading-7 text-[#A8A29E]">
                Their life story, printed as a hardback with their voice in it.
                All 100+ questions, photos, and one hardback book posted to you.
                Nothing else to pay.
              </p>
              <ul class="mt-5 grid gap-2 sm:grid-cols-2">
                <li v-for="f in keepsakeFeatures" :key="f" class="flex items-start gap-2 text-sm text-[#E8DDD0]">
                  <span class="mt-0.5 flex-shrink-0 text-[#9C7C5C]">✓</span>
                  {{ f }}
                </li>
              </ul>
            </div>

            <div class="flex flex-col items-start gap-4 md:items-end md:text-right">
              <div>
                <p class="font-display text-5xl font-bold text-white">£79</p>
                <p class="mt-1 text-xs text-[#9C7C5C]">One payment · hardback and UK delivery included</p>
              </div>
              <button
                @click="handleTierClick('bundle')"
                class="w-full rounded-full bg-white px-8 py-3.5 text-sm font-semibold text-[#1C1917] transition hover:opacity-90 md:w-auto"
              >
                Get The Keepsake
              </button>
              <p class="text-xs text-[#6C6460]">Extra copies cost the same as any printed book</p>
              <p data-test="print-uk-note" class="text-xs text-[#A8A29E]">{{ PRINT_DELIVERY_NOTE }}</p>
            </div>

          </div>
        </div>
      </div>
    </section>

    <section class="px-5 pb-10 sm:px-8">
  <div class="mx-auto max-w-3xl rounded-3xl border border-[#E8DDD0] bg-white p-8 text-center sm:p-10">
    <h2 class="font-display text-xl font-bold text-[#1C1917] sm:text-2xl">
      What if they don't finish?
    </h2>
    <p class="mx-auto mt-4 max-w-xl text-sm leading-7 text-[#5C534E]">
      Most people don't answer all hundred. That's fine, and it's worth saying
      out loud. Nothing expires, nothing needs renewing, and we will never
      email anyone to tell them they're behind. Order the book whenever you
      like — twenty stories in their own voice is a keepsake, not an
      unfinished one.
    </p>
  </div>
</section>

    <!-- Table — desktop -->
    <section class="px-5 pb-8 sm:px-8">
      <div class="mx-auto max-w-6xl">
        <p class="mb-5 text-center text-sm text-[#8C847E]">
          Or choose a digital plan and order a printed book separately.
          <span class="block text-xs">{{ PRINT_DELIVERY_NOTE }}</span>
        </p>
        <div class="hidden overflow-hidden rounded-3xl border border-[#E8DDD0] bg-white md:block">
          <table class="w-full border-collapse">
            <thead>
              <tr class="border-b border-[#E8DDD0]">
                <th class="w-[28%] px-6 py-6 text-left text-xs font-medium uppercase tracking-[0.15em] text-[#8C847E]">What you get</th>

                <th class="w-[14%] px-4 py-6 text-center">
                  <p class="text-base font-semibold text-[#1C1917]">Free</p>
                  <p class="mt-1 text-2xl font-bold text-[#1C1917]">£0</p>
                  <p class="mt-1 text-xs text-[#8C847E]">No card needed</p>
                  <router-link to="/register"
                    class="mt-3 block rounded-full border border-[#D6CFC8] px-3 py-2 text-xs font-medium text-[#1C1917] transition hover:bg-[#F5F0E8]">
                    Start free
                  </router-link>
                </th>

                <th class="w-[14%] px-4 py-6 text-center">
                  <p class="text-base font-semibold text-[#1C1917]">Keepsake Book</p>
                  <p class="mt-1 text-2xl font-bold text-[#1C1917]">£3.99</p>
                  <p class="mt-1 text-xs text-[#8C847E]">One-time</p>
                  <button @click="handleTierClick('tier1')"
                    class="mt-3 block w-full rounded-full border border-[#D6CFC8] px-3 py-2 text-xs font-medium text-[#1C1917] transition hover:bg-[#F5F0E8]">
                    Get started
                  </button>
                </th>

                <th class="w-[14%] bg-[#1C1917] px-4 py-6 text-center">
                  <p class="text-[10px] font-medium uppercase tracking-[0.15em] text-[#9C7C5C]">Recommended</p>
                  <p class="mt-1 text-base font-semibold text-white">Book + Photos</p>
                  <p class="mt-1 text-2xl font-bold text-white">£7.99</p>
                  <p class="mt-1 text-xs text-[#9C7C5C]">One-time</p>
                  <button @click="handleTierClick('tier2')"
                    class="mt-3 block w-full rounded-full bg-white px-3 py-2 text-xs font-semibold text-[#1C1917] transition hover:opacity-90">
                    Get started
                  </button>
                </th>

                <th class="w-[14%] px-4 py-6 text-center">
                  <p class="text-base font-semibold text-[#1C1917]">All Stories</p>
                  <p class="mt-1 text-2xl font-bold text-[#1C1917]">£11.99</p>
                  <p class="mt-1 text-xs text-[#8C847E]">One-time</p>
                  <button @click="handleTierClick('tier3')"
                    class="mt-3 block w-full rounded-full border border-[#D6CFC8] px-3 py-2 text-xs font-medium text-[#1C1917] transition hover:bg-[#F5F0E8]">
                    Get started
                  </button>
                </th>

                <th class="w-[16%] px-4 py-6 text-center">
                  <p class="text-[10px] font-medium uppercase tracking-[0.15em] text-[#7C5C3B]">✦ Premium</p>
                  <p class="text-base font-semibold text-[#1C1917]">Premium Keepsake</p>
                  <p class="mt-1 text-2xl font-bold text-[#1C1917]">£17.99</p>
                  <p class="mt-1 text-xs text-[#8C847E]">One-time</p>
                  <button @click="handleTierClick('tier4')"
                    class="mt-3 block w-full rounded-full bg-[#7C5C3B] px-3 py-2 text-xs font-semibold text-white transition hover:opacity-90">
                    Get started
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr class="bg-[#FAF7F4]">
                <td colspan="6" class="px-6 py-2 text-[10px] font-medium uppercase tracking-[0.15em] text-[#8C847E]">Writing &amp; saving</td>
              </tr>
              <tr v-for="row in writingRows" :key="row.label" class="border-t border-[#F0EBE3] transition hover:bg-[#FAF7F4]">
                <td class="px-6 py-3 text-sm text-[#3C3530]">{{ row.label }}</td>
                <td class="px-4 py-3 text-center"><span :class="row.free ? 'check' : 'cross'">{{ row.free ? '✓' : '—' }}</span></td>
                <td class="px-4 py-3 text-center"><span :class="row.book ? 'check' : 'cross'">{{ row.book ? '✓' : '—' }}</span></td>
                <td class="bg-[#F5F0E8] px-4 py-3 text-center"><span :class="row.photos ? 'check' : 'cross'">{{ row.photos ? '✓' : '—' }}</span></td>
                <td class="px-4 py-3 text-center"><span :class="row.all ? 'check' : 'cross'">{{ row.all ? '✓' : '—' }}</span></td>
                <td class="px-4 py-3 text-center"><span :class="row.premium ? 'check' : 'cross'">{{ row.premium ? '✓' : '—' }}</span></td>
              </tr>

              <tr class="bg-[#FAF7F4]">
                <td colspan="6" class="px-6 py-2 text-[10px] font-medium uppercase tracking-[0.15em] text-[#8C847E]">Keepsake book (PDF)</td>
              </tr>
              <tr v-for="row in bookRows" :key="row.label" class="border-t border-[#F0EBE3] transition hover:bg-[#FAF7F4]">
                <td class="px-6 py-3 text-sm text-[#3C3530]">{{ row.label }}</td>
                <td class="px-4 py-3 text-center"><span :class="row.free ? 'check' : 'cross'">{{ row.free ? '✓' : '—' }}</span></td>
                <td class="px-4 py-3 text-center"><span :class="row.book ? 'check' : 'cross'">{{ row.book ? '✓' : '—' }}</span></td>
                <td class="bg-[#F5F0E8] px-4 py-3 text-center"><span :class="row.photos ? 'check' : 'cross'">{{ row.photos ? '✓' : '—' }}</span></td>
                <td class="px-4 py-3 text-center"><span :class="row.all ? 'check' : 'cross'">{{ row.all ? '✓' : '—' }}</span></td>
                <td class="px-4 py-3 text-center"><span :class="row.premium ? 'check' : 'cross'">{{ row.premium ? '✓' : '—' }}</span></td>
              </tr>

              <tr class="bg-[#FAF7F4]">
                <td colspan="6" class="px-6 py-2 text-[10px] font-medium uppercase tracking-[0.15em] text-[#8C847E]">Story types &amp; extras</td>
              </tr>
              <tr v-for="row in extrasRows" :key="row.label" class="border-t border-[#F0EBE3] transition hover:bg-[#FAF7F4]">
                <td class="px-6 py-3 text-sm text-[#3C3530]">{{ row.label }}</td>
                <td class="px-4 py-3 text-center">
                  <span v-if="typeof row.free === 'boolean'" :class="row.free ? 'check' : 'cross'">{{ row.free ? '✓' : '—' }}</span>
                  <span v-else class="text-sm text-[#5C534E]">{{ row.free }}</span>
                </td>
                <td class="px-4 py-3 text-center">
                  <span v-if="typeof row.book === 'boolean'" :class="row.book ? 'check' : 'cross'">{{ row.book ? '✓' : '—' }}</span>
                  <span v-else class="text-sm text-[#5C534E]">{{ row.book }}</span>
                </td>
                <td class="bg-[#F5F0E8] px-4 py-3 text-center">
                  <span v-if="typeof row.photos === 'boolean'" :class="row.photos ? 'check' : 'cross'">{{ row.photos ? '✓' : '—' }}</span>
                  <span v-else class="text-sm text-[#5C534E]">{{ row.photos }}</span>
                </td>
                <td class="px-4 py-3 text-center">
                  <span v-if="typeof row.all === 'boolean'" :class="row.all ? 'check' : 'cross'">{{ row.all ? '✓' : '—' }}</span>
                  <span v-else class="text-sm text-[#5C534E]">{{ row.all }}</span>
                </td>
                <td class="px-4 py-3 text-center">
                  <span v-if="typeof row.premium === 'boolean'" :class="row.premium ? 'check' : 'cross'">{{ row.premium ? '✓' : '—' }}</span>
                  <span v-else class="text-sm text-[#5C534E]">{{ row.premium }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Mobile cards -->
        <div class="grid gap-4 md:hidden">
          <div v-for="plan in mobilePlans" :key="plan.name"
            :class="['rounded-3xl border p-6',
              plan.featured ? 'border-[#1C1917] bg-[#1C1917]' :
              plan.premium ? 'border-[#D6CFC8] bg-white' :
              'border-[#E8DDD0] bg-white']">
            <div v-if="plan.badge" class="mb-1 text-[10px] font-medium uppercase tracking-[0.15em]"
              :class="plan.featured ? 'text-[#9C7C5C]' : 'text-[#7C5C3B]'">
              {{ plan.badge }}
            </div>
            <div class="flex items-baseline justify-between">
              <p class="text-lg font-semibold" :class="plan.featured ? 'text-white' : 'text-[#1C1917]'">{{ plan.name }}</p>
              <p class="text-2xl font-bold" :class="plan.featured ? 'text-white' : 'text-[#1C1917]'">{{ plan.price }}</p>
            </div>
            <p class="mt-1 text-xs" :class="plan.featured ? 'text-[#9C7C5C]' : 'text-[#8C847E]'">{{ plan.tier ? 'One-time payment' : 'No card needed' }}</p>
            <ul class="mt-4 space-y-2">
              <li v-for="feature in plan.features" :key="feature"
                class="flex items-start gap-2 text-sm"
                :class="plan.featured ? 'text-[#A8A29E]' : 'text-[#5C534E]'">
                <span :class="plan.featured ? 'text-[#9C7C5C]' : 'text-[#7C5C3B]'" class="mt-0.5 flex-shrink-0">✓</span>
                {{ feature }}
              </li>
            </ul>
            <router-link v-if="!plan.tier" to="/register"
              :class="['mt-5 block rounded-full px-4 py-2.5 text-center text-sm font-semibold transition',
                plan.featured ? 'bg-white text-[#1C1917] hover:opacity-90' :
                plan.premium ? 'bg-[#7C5C3B] text-white hover:opacity-90' :
                'border border-[#D6CFC8] text-[#1C1917] hover:bg-[#F5F0E8]']">
              {{ plan.cta }}
            </router-link>
            <button v-else @click="handleTierClick(plan.tier)"
              :class="['mt-5 block w-full rounded-full px-4 py-2.5 text-center text-sm font-semibold transition',
                plan.featured ? 'bg-white text-[#1C1917] hover:opacity-90' :
                plan.premium ? 'bg-[#7C5C3B] text-white hover:opacity-90' :
                'border border-[#D6CFC8] text-[#1C1917] hover:bg-[#F5F0E8]']">
              {{ plan.cta }}
            </button>
          </div>
        </div>

        <p class="mt-6 text-center text-xs text-[#8C847E]">
          One-time payment · No subscription · No renewal · Download when ready
        </p>
        <p class="mt-2 text-center text-xs text-[#8C847E]">
          Add your own questions on every plan. On Free they count towards your 5.
        </p>
        <!-- Trustpilot link badge -->
<div class="mt-6 flex justify-center">
  
    <a href="https://uk.trustpilot.com/review/tellmeyourstory.uk"
    target="_blank"
    rel="noopener noreferrer"
    class="inline-flex items-center gap-2 rounded-full border border-[#E8DDD0] bg-white px-5 py-2.5 text-sm text-stone-600 transition hover:border-[#00B67A]"
  >
    <span class="text-base" style="color: #00B67A;">★★★★★</span>
    <span>Rated <strong class="text-stone-900">5.0</strong> on</span>
    <span class="font-semibold" style="color: #00B67A;">Trustpilot</span>
    <span class="text-xs text-stone-400">· 10 reviews</span>
  </a>
</div>
      </div>
    </section>
<!-- ── Printed Book callout ──────────────────────────────────────── -->
<section class="px-5 pb-8 sm:px-8">
  <div class="mx-auto max-w-6xl">
    <div class="overflow-hidden rounded-3xl border border-[#E8DDD0] bg-white">
      <div class="grid md:grid-cols-2">

        <!-- Left — info -->
        <div class="p-8 sm:p-10">
          <p class="eyebrow">Physical keepsake</p>
          <h2 class="mt-3 font-display text-2xl font-bold text-[#1C1917] sm:text-3xl">
            Order a Printed Book
          </h2>
          <p class="mt-3 text-sm leading-7 text-[#5C534E]">
            Turn any completed story into a professionally printed 6×9 softcover keepsake book — the same beautiful design as the digital version, physically printed and shipped to your door.
          </p>
          <ul class="mt-5 space-y-2">
            <li v-for="f in printedBookFeatures" :key="f" class="flex items-start gap-2 text-sm text-[#3C3530]">
              <span class="mt-0.5 flex-shrink-0 text-[#7C5C3B]">✓</span>
              {{ f }}
            </li>
          </ul>
          <div class="mt-6 flex flex-wrap items-center gap-4">
            <router-link
              :to="isLoggedIn ? '/dashboard' : '/register'"
              class="rounded-full bg-[#1C1917] px-6 py-3 text-sm font-semibold text-white transition hover:opacity-90"
            >
              {{ isLoggedIn ? 'Order your printed book' : 'Start your book free' }}
            </router-link>
            <div>
              <p class="text-2xl font-bold text-[#1C1917]">£{{ PRINTED_BOOK_FROM_PRICE.toFixed(2) }}</p>
              <p class="text-xs text-[#8C847E]">Per book, including UK delivery</p>
            </div>
          </div>
        </div>

        <!-- Right — dark details -->
        <div class="bg-[#1C1917] p-8 sm:p-10">
          <p class="text-[10px] font-medium uppercase tracking-[0.2em] text-[#9C7C5C]">
            What's in the book
          </p>
          <div class="mt-5 space-y-5">
            <div v-for="step in printedBookSteps" :key="step.title" class="flex items-start gap-4">
              <div class="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-[#2C2420] text-sm">
                {{ step.icon }}
              </div>
              <div>
                <p class="text-sm font-semibold text-[#E8DDD0]">{{ step.title }}</p>
                <p class="mt-0.5 text-xs leading-5 text-[#6C6460]">{{ step.desc }}</p>
              </div>
            </div>
          </div>
          <div class="mt-8 border-t border-[#2C2420] pt-6">
            <p class="text-xs text-[#5C534E]">
              Printed by Lulu Press · UK delivery, usually 10–14 days · Available on all paid tiers
            </p>
          </div>
        </div>

      </div>
    </div>
  </div>
</section>
    <!-- ── Tribute Video callout ──────────────────────────────────────── -->
    <section class="px-5 pb-8 sm:px-8">
      <div class="mx-auto max-w-6xl">
        <div class="overflow-hidden rounded-3xl border border-[#E8DDD0] bg-white">
          <div class="grid md:grid-cols-2">

            <!-- Left — info -->
            <div class="p-8 sm:p-10">
              <p class="eyebrow">Also available</p>
              <h2 class="mt-3 font-display text-2xl font-bold text-[#1C1917] sm:text-3xl">
                Tribute Video Creator
              </h2>
              <p class="mt-3 text-sm leading-7 text-[#5C534E]">
                Create a beautiful memorial video for someone you've lost.
                Upload photos, choose music, and generate a full HD MP4 —
                no account needed.
              </p>

              <ul class="mt-5 space-y-2">
                <li v-for="f in tributeFeatures" :key="f" class="flex items-start gap-2 text-sm text-[#3C3530]">
                  <span class="mt-0.5 flex-shrink-0 text-[#7C5C3B]">✓</span>
                  {{ f }}
                </li>
              </ul>

              <div class="mt-6 flex flex-wrap items-center gap-4">
                <router-link
                  to="/tribute"
                  class="rounded-full bg-[#1C1917] px-6 py-3 text-sm font-semibold text-white transition hover:opacity-90"
                >
                  Create a tribute video
                </router-link>
                <div>
                  <p class="text-2xl font-bold text-[#1C1917]">£19.99</p>
                  <p class="text-xs text-[#8C847E]">Preview free · Pay to download</p>
                </div>
              </div>
            </div>

            <!-- Right — dark how it works -->
            <div class="bg-[#1C1917] p-8 sm:p-10">
              <p class="text-[10px] font-medium uppercase tracking-[0.2em] text-[#9C7C5C]">
                How it works
              </p>
              <div class="mt-5 space-y-5">
                <div v-for="step in tributeSteps" :key="step.title" class="flex items-start gap-4">
                  <div class="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-[#2C2420] text-sm">
                    {{ step.icon }}
                  </div>
                  <div>
                    <p class="text-sm font-semibold text-[#E8DDD0]">{{ step.title }}</p>
                    <p class="mt-0.5 text-xs leading-5 text-[#6C6460]">{{ step.desc }}</p>
                  </div>
                </div>
              </div>
              <div class="mt-8 border-t border-[#2C2420] pt-6">
                <p class="text-xs text-[#5C534E]">
                  No account required. Preview with watermark for free —
                  pay £19.99 to download the full HD version.
                  Included free with Premium Keepsake.
                </p>
              </div>
            </div>

          </div>
        </div>
      </div>
    </section>

    <!-- FAQ -->
    <section class="px-5 py-16 sm:px-8 sm:py-20">
      <div class="mx-auto max-w-2xl">
        <h2 class="font-display text-2xl font-bold text-[#1C1917] sm:text-3xl text-center">Common questions</h2>
        <div class="mt-8 space-y-4">
          <div v-for="faq in faqs" :key="faq.q" class="rounded-2xl border border-[#E8DDD0] bg-white px-6 py-5">
            <p class="font-semibold text-[#1C1917] text-sm">{{ faq.q }}</p>
            <p class="mt-2 text-sm leading-relaxed text-[#5C534E]">{{ faq.a }}</p>
          </div>
        </div>
      </div>
    </section>

    <!-- Bottom CTA -->
    <section class="px-5 pb-20 sm:px-8">
      <div class="mx-auto max-w-2xl rounded-3xl bg-[#1C1917] px-6 py-10 sm:px-8 sm:py-12 text-center">
        <p class="text-[11px] font-medium uppercase tracking-[0.22em] text-[#9C7C5C]">Tell Me Your Story</p>
        <h3 class="mt-3 font-display text-2xl font-bold text-white sm:text-3xl">
          Start free today
        </h3>
        <p class="mx-auto mt-4 max-w-lg text-sm leading-7 text-[#A8A29E]">
          No credit card needed. Answer 5 questions free and see your story come to life — then upgrade to unlock the full set and create your keepsake.
        </p>
        <router-link
          to="/register"
          class="mt-8 inline-block rounded-full bg-white px-7 py-3 text-sm font-semibold text-[#1C1917] transition hover:opacity-90"
        >
         Try it free — 5 questions to start
        </router-link>
      </div>
    </section>

    <!-- ── Project picker — shown when logged-in user has multiple stories ── -->
    <div
      v-if="showProjectPicker"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      @click.self="showProjectPicker = false"
    >
      <div class="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
        <h3 class="text-base font-semibold text-[#1C1917]">
          {{ unlocksEverything ? 'Pick any story to continue' : 'Which story is this for?' }}
        </h3>
        <p class="mt-1.5 text-sm text-[#8C847E]">
          {{ unlocksEverything
            ? 'This unlocks all of your stories — choosing one here just decides where you land afterwards.'
            : "Choose the story you'd like to upgrade." }}
        </p>
        <p v-if="pendingTier === 'bundle'" data-test="print-uk-note" class="mt-2 text-sm text-[#8C847E]">{{ PRINT_DELIVERY_NOTE }}</p>
        <div class="mt-4 space-y-2">
          <button
            v-for="proj in userProjects"
            :key="proj.id"
            @click="selectProjectForUpgrade(proj.id)"
            class="w-full rounded-xl border border-[#E8DDD0] px-4 py-3 text-left text-sm text-[#1C1917] transition hover:bg-[#F5F0E8]"
          >
            {{ proj.title || 'Untitled story' }}
          </button>
        </div>
        <button
          @click="showProjectPicker = false"
          class="mt-4 w-full rounded-full px-4 py-2 text-center text-sm font-medium text-[#8C847E] hover:bg-[#F5F0E8]"
        >
          Cancel
        </button>
      </div>
    </div>

  </main>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useSeo } from '../composables/useSeo'
import { supabase } from '../lib/supabase'
import { PRINTED_BOOK_FROM_PRICE, PRINT_DELIVERY_NOTE } from '../lib/printPricing'

const router = useRouter()


// ─── Logged-in upgrade flow ──────────────────────────────────────────
// Paid tiers need a projectId to check out (see useStoryCheckout.ts),
// so a logged-in user clicking a tier here needs routing into their
// project's editor rather than /register.
const isLoggedIn = ref(false)
const userProjects = ref<Array<{ id: string; title: string | null }>>([])
const showProjectPicker = ref(false)
const pendingTier = ref<string | null>(null)

// All Stories and Premium unlock every story, so the picker is only choosing
// where the customer lands after paying — not what they are buying. Saying so
// is the difference between a confident purchase and an abandoned one.
const unlocksEverything = computed(
  () => pendingTier.value === 'tier3'
    || pendingTier.value === 'tier4'
    || pendingTier.value === 'bundle'
)

onMounted(async () => {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return

  isLoggedIn.value = true

  const { data } = await supabase
    .from('story_projects')
    .select('id, title')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })

  userProjects.value = data || []
})

function goToCheckout(tier: string, projectId: string) {
  router.push(`/story/${projectId}?upgrade=${tier}`)
}

function handleTierClick(tier: string) {
  if (!isLoggedIn.value) {
    router.push(`/register?plan=${tier}`)
    return
  }

  if (userProjects.value.length === 0) {
    router.push(`/dashboard?plan=${tier}`)
    return
  }

  // One story — nothing to choose.
  if (userProjects.value.length === 1) {
    goToCheckout(tier, userProjects.value[0].id)
    return
  }

  // More than one story: always ask, every tier.
  //
  // tier3 and tier4 unlock every story, so the project picked here is only an
  // anchor for Stripe's return URL. This used to skip the picker and silently
  // use userProjects[0] — the most recently CREATED story — which showed people
  // a story name they weren't expecting at checkout and made it look as though
  // the upgrade was about to go to the wrong story. A customer stopped buying
  // over exactly that on 23 October 2026. The picker's wording below explains
  // that these tiers cover everything, so the choice can't be got wrong.
  pendingTier.value = tier
  showProjectPicker.value = true
}

function selectProjectForUpgrade(projectId: string) {
  if (!pendingTier.value) return
  goToCheckout(pendingTier.value, projectId)
  showProjectPicker.value = false
}

const keepsakeFeatures = [
  'All 100+ guided questions',
  'Every story type unlocked',
  'Photos in every download and in the book',
  'Voice recording on every answer',
  'A printed hardback, posted to you',
  'QR codes that play their voice',
]

const printedBookFeatures = [
  'Professionally printed 6×9 softcover',
  'Chapters, layouts and cover image',
  'QR codes printed next to voice answers',
  'Family scan to hear their voice',
  'UK delivery, usually 10–14 days',
  'Available on all paid tiers',
]

const printedBookSteps = [
  { icon: '📖', title: 'Beautiful typeset layout', desc: 'The same design as your digital PDF — chapters, drop caps, quote pages, and photos.' },
  { icon: '🎙️', title: 'QR codes for voice recordings', desc: 'Each voice answer gets a QR code printed next to it. Family scan to hear their loved one speak.' },
  { icon: '📦', title: 'Printed and shipped', desc: 'Professionally printed by Lulu Press and shipped directly to your door in 10–14 days.' },
  { icon: '💷', title: `From £${PRINTED_BOOK_FROM_PRICE.toFixed(2)} per book`, desc: `One copy or multiple — from £${PRINTED_BOOK_FROM_PRICE.toFixed(2)} per book, including UK delivery.` },
]

const writingRows = [
  { label: 'Start any story type', free: true, book: true, photos: true, all: true, premium: true },
  { label: '5 guided questions to try', free: true, book: false, photos: false, all: false, premium: false },
{ label: 'All 100+ guided questions', free: false, book: true, photos: true, all: true, premium: true }, 
  { label: 'Autosave', free: true, book: true, photos: true, all: true, premium: true },
  { label: 'Add photos per answer', free: true, book: true, photos: true, all: true, premium: true },
  { label: 'Voice recording per answer 🎙️', free: true, book: true, photos: true, all: true, premium: true },
]

const bookRows = [
  { label: 'PDF export', free: false, book: true, photos: true, all: true, premium: true },
  { label: 'Chapters, drop caps & layouts', free: false, book: true, photos: true, all: true, premium: true },
  { label: 'Design themes', free: false, book: true, photos: true, all: true, premium: true },
  { label: 'Photos included in PDF', free: false, book: false, photos: true, all: false, premium: true },
  { label: 'Photos in printed books', free: false, book: true, photos: true, all: true, premium: true },
  { label: 'Cover image', free: false, book: false, photos: true, all: false, premium: true },
  { label: 'Premium layouts & styling', free: false, book: false, photos: false, all: false, premium: true },
  { label: 'Portrait & Open Spread formats', free: false, book: false, photos: false, all: false, premium: true },
]

const extrasRows = [
  { label: 'Number of stories', free: false, book: '1 story', photos: '1 story', all: 'Unlimited', premium: 'Unlimited' },
  { label: 'All story types unlocked', free: false, book: false, photos: false, all: true, premium: true },
  { label: 'Video export (MP4)', free: false, book: false, photos: false, all: false, premium: true },
  { label: 'Tribute video creator', free: false, book: false, photos: false, all: false, premium: true },
  { label: `Order printed book (from £${PRINTED_BOOK_FROM_PRICE.toFixed(2)})`, free: false, book: true, photos: true, all: true, premium: true },
]

const mobilePlans = [
  {
    name: 'The Keepsake',
    tier: 'bundle',
    price: '£79',
    badge: '✦ Everything included',
    featured: false,
    premium: true,
    cta: 'Get The Keepsake',
    features: [
      'All 100+ guided questions',
      'Every story type unlocked',
      'Photos in every download and in the book',
      'Voice recording on every answer',
      'A printed hardback, posted to you',
      'QR codes that play their voice',
      'Extra copies at the same price as any printed book',
    ],
  },
  {
    name: 'Free',
    tier: null,
    price: '£0',
    badge: null,
    featured: false,
    premium: false,
    cta: 'Start free',
    features: [
  'Start any story type',
  '5 guided questions to try',
  'See your answers as a book page',
  'Autosave',
],
  },
  {
    name: 'Keepsake Book',
    tier: 'tier1',
    price: '£3.99',
    badge: null,
    featured: false,
    premium: false,
    cta: 'Get Keepsake Book',
    features: [
      'Everything in Free',
      'PDF keepsake export',
      'Chapters, drop caps & layouts',
      'Design themes',
      // Add to Keepsake Book, Book + Photos, All Stories features:
'Voice recording per answer 🎙️',
`Order a printed book from £${PRINTED_BOOK_FROM_PRICE.toFixed(2)}`,
    ],
  },
  {
    name: 'Book + Photos',
    tier: 'tier2',
    price: '£7.99',
    badge: 'Recommended',
    featured: true,
    premium: false,
    cta: 'Get Book + Photos',
    features: [
      'Everything in Keepsake Book',
      'Photos included in PDF',
      'Cover image',
      // Add to Keepsake Book, Book + Photos, All Stories features:
'Voice recording per answer 🎙️',
`Order a printed book from £${PRINTED_BOOK_FROM_PRICE.toFixed(2)}`,
    ],
  },
  {
    name: 'All Stories',
    tier: 'tier3',
    price: '£11.99',
    badge: null,
    featured: false,
    premium: false,
    cta: 'Get All Stories',
    features: [
      'All story types unlocked',
      'Unlimited stories',
      'Text-only PDF exports',
      // Add to Keepsake Book, Book + Photos, All Stories features:
'Voice recording per answer 🎙️',
`Order a printed book from £${PRINTED_BOOK_FROM_PRICE.toFixed(2)}`,
    ],
  },
  {
    name: 'Premium Keepsake',
    tier: 'tier4',
    price: '£17.99',
    badge: '✦ Premium',
    featured: false,
    premium: true,
    cta: 'Get Premium Keepsake',
    features: [
      'All story types unlocked',
      'Photos in all exports',
      'Premium layouts & styling',
      'Portrait & Open Spread formats',
      'Video export (MP4)',
      'Tribute video creator (free)',
       'Voice recording per answer 🎙️',  // add
    `Order a printed book from £${PRINTED_BOOK_FROM_PRICE.toFixed(2)}`, // add
    ],
  },
]

const tributeFeatures = [
  'Up to 30 photos in any order',
  'Choose from curated music or upload your own',
  'Fade, slow-fade or cut transitions',
  'Personal tribute text as a quote slide',
  'Full HD 1920×1080 MP4 download',
  'No account needed',
]

const tributeSteps = [
  { icon: '📸', title: 'Upload their photos', desc: 'Add up to 30 photos and arrange them in any order you like.' },
  { icon: '🎵', title: 'Choose music', desc: 'Pick a curated gentle track or upload a song that was meaningful to them.' },
  { icon: '👁', title: 'Preview free', desc: 'Generate a watermarked preview instantly to see how it looks.' },
  { icon: '⬇', title: 'Download for £19.99', desc: 'Pay once to download the full HD clean version — yours to keep forever.' },
]

const faqs = [
  {
    q: 'Is it really free to start?',
    a: 'Yes — completely free, no credit card needed. You can answer 5 questions and see your story start to take shape as a real book page. Voice recording is included free. Upgrade any time to unlock all 100+ questions, export your keepsake, and order a printed book.',
  },
  {
    q: 'What\'s the difference between Keepsake Book and Book + Photos?',
    a: 'The Keepsake Book (£3.99) exports a beautifully designed PDF with chapters, layouts, and themes — but without your uploaded photos. Book + Photos (£7.99) includes all your photos in the PDF alongside each answer, plus a cover image. Printed books always include your photos.',
  },
  {
    q: 'Can I upgrade later after starting free?',
    a: 'Yes — your answers are always saved. Start with 5 free questions, then upgrade to any tier whenever you\'re ready to keep going and export your keepsake.',
  },
  {
    q: 'Is this a one-time payment or a subscription?',
    a: 'One-time payment only. You pay once to unlock your chosen tier and keep it forever. No subscription, no renewal, no hidden fees.',
  },
  {
    q: 'What is All Stories — who is it for?',
    a: 'All Stories (£11.99) is for families who want to capture multiple people\'s stories — a mum, a dad, grandparents. You unlock all story types and can create unlimited text-only PDF exports.',
  },
  {
    q: 'What does Premium Keepsake include that others don\'t?',
    a: 'Premium Keepsake (£17.99) is the most complete tier — it includes everything, plus premium layouts and styling, Portrait and Open Spread book formats, photos in all exports, video export as an MP4, and the Tribute Video Creator free.',
  },
  {
    q: 'What is the Tribute Video Creator?',
    a: 'The Tribute Video Creator is a separate tool for creating memorial videos for someone you\'ve lost. Upload up to 30 photos, choose music, and generate a full HD MP4. It\'s free to preview and £19.99 to download — no account needed. It\'s included free with Premium Keepsake.',
  },
  {
  q: 'Can I record voice answers?',
  a: 'Yes — tap the microphone button on any question and speak naturally. Your words are typed up for you when you finish speaking, no typing needed. The audio recording is saved alongside your written answer. Perfect for elderly parents who find typing difficult.',
},
{
  q: 'What are QR codes in the printed book?',
  a: 'When you record a voice answer, a small QR code is printed next to that answer in your physical book. Family members scan it with their phone camera and hear your loved one\'s voice reading that memory — years from now, at Christmas, a birthday, or whenever they open the book.',
},
  {
    q: 'Will the recordings and QR codes still work in years to come?',
    a: 'Your recordings are stored securely in your account, and every QR code in the book links through tellmeyourstory.uk. You can also download all of your recordings as audio files, with the typed-up answers, from your account page at any time — so your family always has its own copy.',
  },
  {
    q: 'Do you deliver printed books outside the UK?',
    a: `Not at the moment. ${PRINT_DELIVERY_NOTE} That includes the hardback that comes with The Keepsake. If you're outside the UK and have bought The Keepsake, contact us and we'll refund it in full.`,
  },
  {
  q: 'What if they only answer a few questions?',
  a: "Most people don't answer all 100, and that's completely fine. Your answers are saved for good — there's no subscription to expire and no deadline to miss. You can order a printed book at any point with however many answers there are: twenty stories in their own voice makes a real book, not a book with eighty blank pages in it. And we'll never email anyone to tell them they're behind.",
},
]

// ─── SEO + structured data ────────────────────────────────────────────────
// Declared last so it can read mobilePlans and faqs. Offers are built from the
// same plan list the page shows, so schema prices can never drift from the page.
const toPrice = (label: string) => label.replace(/[^0-9.]/g, '') || '0'

useSeo({
  title: 'Pricing — Memory Book With Voice Recordings',
  description: 'Start free with 5 questions, no time limit. Unlock a printed keepsake book or video when you\'re ready. One payment — no subscription, no renewal.',
  schema: {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Product',
        name: 'Tell Me Your Story',
        description: 'Guided life story questions answered by typing or voice, turned into a keepsake book with a QR code beside every recorded story.',
        brand: { '@id': 'https://tellmeyourstory.uk/#organization' },
        image: 'https://tellmeyourstory.uk/images/example-story-hero-cover.jpg',
        offers: [
          ...mobilePlans.map((plan) => ({
            '@type': 'Offer',
            name: plan.name,
            price: toPrice(plan.price),
            priceCurrency: 'GBP',
            availability: 'https://schema.org/InStock',
            url: 'https://tellmeyourstory.uk/pricing',
          })),
          {
            '@type': 'Offer',
            name: 'Printed book (softcover, per copy, including UK delivery)',
            price: PRINTED_BOOK_FROM_PRICE.toFixed(2),
            priceCurrency: 'GBP',
            availability: 'https://schema.org/InStock',
            url: 'https://tellmeyourstory.uk/pricing',
          },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: faqs.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
    ],
  },
})
</script>

<style scoped>
.check {
  color: #3B6D11;
  font-weight: 600;
  font-size: 14px;
}
.cross {
  color: #C4B8B0;
  font-size: 14px;
}
.eyebrow {
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: #8C847E;
}
.font-display {
  font-family: 'Playfair Display', Georgia, serif;
}
</style>