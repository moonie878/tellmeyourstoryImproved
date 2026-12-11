<template>
  <main class="bg-white">

    <!-- Hero -->
    <section class="bg-[#1C1917] px-5 py-16 sm:px-8 sm:py-20">
      <div class="mx-auto max-w-3xl text-center">
        <p class="text-xs font-medium uppercase tracking-[0.22em] text-[#9C7C5C]">Father's Day gift ideas · UK</p>
        <h1 class="mt-4 font-display text-3xl font-bold leading-tight text-white sm:text-4xl md:text-5xl">
          Give Dad the gift of<br><em class="text-[#C4A882] italic">being heard</em>
        </h1>
        <p class="mx-auto mt-5 max-w-xl text-base leading-7 text-[#D6D3D1]">
          Most Father's Day presents are used up, worn out or forgotten by August. His life story — in his own
          words and his own voice — is the one your family will still have in fifty years.
        </p>
        <div class="mt-8 flex flex-wrap justify-center gap-3">
          <router-link
            to="/gift?campaign=fathers-day"
            class="rounded-full bg-[#C4A882] px-7 py-3 text-sm font-semibold text-[#1C1917] transition hover:opacity-90"
          >
            Gift Dad's story →
          </router-link>
          <router-link
            to="/register?type=dad"
            class="rounded-full border border-white/20 px-7 py-3 text-sm font-medium text-white transition hover:bg-white/10"
          >
            Start free instead
          </router-link>
        </div>
        <div class="mt-5 flex flex-wrap justify-center gap-x-6 gap-y-2 text-xs text-[#9C7C5C]">
          <span>✦ 5 questions free</span>
          <span>✦ One-time payment, no subscription</span>
          <span>✦ He answers at his own pace</span>
        </div>
      </div>
    </section>

    <!-- Why this, not another gadget -->
    <section class="px-5 py-16 sm:px-8 sm:py-20">
      <div class="mx-auto max-w-3xl">
        <h2 class="font-display text-2xl font-bold text-stone-900 sm:text-3xl">Why a life story makes a better Father's Day gift</h2>
        <div class="mt-6 space-y-4 text-base leading-7 text-stone-700">
          <p>
            Dads are famously hard to buy for. Ask what he wants and the answer is "nothing" — and he usually means it.
            What most dads have never been given is someone sitting down and genuinely asking about their life:
            the house he grew up in, his first job, how he met Mum, the things he got wrong and what he learned.
          </p>
          <p>
            Tell Me Your Story turns that into something he can do on his own terms. He gets guided questions,
            one at a time, and answers by typing or simply by talking. Spoken answers are written up for him,
            and the recording is kept — so the finished book doesn't just tell his stories, it plays them, in his voice,
            from a QR code printed beside each one.
          </p>
          <p>
            It's also a gift that suits dads who don't like a fuss. There's no deadline and no performance:
            he can answer one question on a quiet Sunday and leave the next for a month.
          </p>
        </div>
      </div>
    </section>

    <!-- What Dad gets -->
    <section class="bg-[#FAF7F4] px-5 py-16 sm:px-8 sm:py-20">
      <div class="mx-auto max-w-4xl">
        <div class="text-center">
          <p class="text-xs font-medium uppercase tracking-[0.22em] text-[#9C7C5C]">What Dad gets</p>
          <h2 class="mt-3 font-display text-2xl font-bold text-stone-900 sm:text-3xl">A story worth keeping forever</h2>
        </div>

        <div class="mt-12 grid gap-6 sm:grid-cols-2 md:grid-cols-3">
          <div v-for="item in features" :key="item.title" class="rounded-2xl border border-stone-200 bg-white p-6">
            <p class="text-2xl" aria-hidden="true">{{ item.icon }}</p>
            <h3 class="mt-3 text-sm font-semibold text-stone-900">{{ item.title }}</h3>
            <p class="mt-2 text-sm leading-6 text-stone-600">{{ item.desc }}</p>
          </div>
        </div>
      </div>
    </section>

    <!-- How it works -->
    <section class="px-5 py-16 sm:px-8 sm:py-20">
      <div class="mx-auto max-w-3xl">
        <h2 class="font-display text-2xl font-bold text-stone-900 sm:text-3xl">How giving it works</h2>
        <ol class="mt-8 space-y-6">
          <li v-for="(step, i) in steps" :key="step.title" class="flex gap-4">
            <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#7C5C3B] text-sm font-semibold text-white">{{ i + 1 }}</span>
            <div>
              <h3 class="text-base font-semibold text-stone-900">{{ step.title }}</h3>
              <p class="mt-1 text-base leading-7 text-stone-600">{{ step.desc }}</p>
            </div>
          </li>
        </ol>
      </div>
    </section>

    <!-- Quote -->
    <section class="bg-[#F5F0E8] px-5 py-16 sm:px-8">
      <div class="mx-auto max-w-2xl text-center">
        <p class="font-display text-xl italic leading-relaxed text-stone-700 sm:text-2xl">
          "He told me about a motorbike he saved up for two years to buy. I never knew that about him."
        </p>
        <p class="mt-4 text-sm text-[#86664A]">— From a Tell Me Your Story keepsake</p>
      </div>
    </section>

    <!-- Questions teaser -->
    <section class="px-5 py-16 sm:px-8 sm:py-20">
      <div class="mx-auto max-w-3xl">
        <h2 class="font-display text-2xl font-bold text-stone-900 sm:text-3xl">The kind of questions he'll be asked</h2>
        <ul class="mt-6 space-y-3 text-base leading-7 text-stone-700">
          <li v-for="q in sampleQuestions" :key="q" class="flex gap-3"><span class="text-[#C4A882]" aria-hidden="true">✦</span>{{ q }}</li>
        </ul>
        <p class="mt-6 text-base text-stone-700">
          Want more? See our full list of
          <router-link to="/questions-to-ask-your-dad" class="font-medium text-[#7C5C3B] underline underline-offset-4 hover:no-underline">questions to ask your dad</router-link>,
          or if it's Grandad you're buying for, our
          <router-link to="/fathers-day-gift-for-grandad" class="font-medium text-[#7C5C3B] underline underline-offset-4 hover:no-underline">Father's Day gift ideas for grandad</router-link>.
        </p>
      </div>
    </section>

    <!-- Pricing -->
    <section class="bg-[#FAF7F4] px-5 py-16 sm:px-8 sm:py-20">
      <div class="mx-auto max-w-4xl">
        <div class="text-center">
          <h2 class="font-display text-2xl font-bold text-stone-900 sm:text-3xl">What it costs</h2>
          <p class="mx-auto mt-3 max-w-xl text-base text-stone-600">
            One payment, no subscription. Buy it as a gift and we'll email you a link to pass on to Dad.
          </p>
        </div>

        <div class="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <div v-for="tier in tiers" :key="tier.name" class="rounded-3xl border p-5 text-center" :class="tier.featured ? 'border-[#7C5C3B] bg-white' : 'border-stone-200 bg-white'">
            <p v-if="tier.featured" class="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#7C5C3B]">Recommended</p>
            <h3 class="text-sm font-medium text-stone-600">{{ tier.name }}</h3>
            <p class="mt-2 text-2xl font-bold text-stone-900">£{{ tier.price }}</p>
            <p class="mt-2 text-sm leading-6 text-stone-600">{{ tier.desc }}</p>
            <router-link
              to="/gift?campaign=fathers-day"
              class="mt-4 block rounded-full py-2 text-sm font-medium transition"
              :class="tier.featured ? 'bg-[#7C5C3B] text-white hover:opacity-90' : 'border border-stone-300 text-stone-700 hover:bg-stone-50'"
            >
              Gift this →
            </router-link>
          </div>
        </div>

        <p class="mt-8 text-center text-sm text-stone-600">
          Printed books from £{{ PRINTED_BOOK_FROM_PRICE }} per copy, UK delivery included.
          <router-link to="/pricing" class="text-[#7C5C3B] underline underline-offset-4 hover:no-underline">See full pricing</router-link>
        </p>
      </div>
    </section>

    <!-- FAQ -->
    <section class="px-5 py-16 sm:px-8 sm:py-20">
      <div class="mx-auto max-w-3xl">
        <h2 class="font-display text-2xl font-bold text-stone-900 sm:text-3xl">Father's Day questions</h2>
        <div class="mt-8 divide-y divide-stone-200 border-y border-stone-200">
          <details v-for="faq in faqs" :key="faq.q" class="group py-5">
            <summary class="cursor-pointer list-none text-base font-semibold text-stone-900">{{ faq.q }}</summary>
            <p class="mt-3 text-base leading-7 text-stone-600">{{ faq.a }}</p>
          </details>
        </div>
      </div>
    </section>

    <!-- CTA -->
    <section class="bg-[#1C1917] px-5 py-16 text-center sm:px-8 sm:py-20">
      <h2 class="font-display text-2xl font-bold text-white sm:text-3xl">His stories won't keep themselves</h2>
      <p class="mx-auto mt-4 max-w-lg text-base leading-7 text-[#D6D3D1]">
        Give him the chance to tell them — and give your family something to hear long after Father's Day is over.
      </p>
      <router-link to="/gift?campaign=fathers-day" class="mt-8 inline-block rounded-full bg-[#C4A882] px-8 py-3 text-sm font-semibold text-[#1C1917] transition hover:opacity-90">
        Gift Dad's story →
      </router-link>
    </section>

  </main>
</template>

<script setup lang="ts">
import { useSeo } from '../composables/useSeo'
import { PRINTED_BOOK_FROM_PRICE } from '../lib/printPricing'
import { faqPageSchema, type Faq } from '../lib/seoSchema'

// Evergreen page: no dated offer in the copy. A seasonal discount is applied by
// the server on /gift?campaign=fathers-day between the dates set there, and
// GiftView shows it — so this page never promises a saving that has expired.

const features = [
  { icon: '📖', title: '100+ guided questions', desc: "From his earliest memories to what he wants to be remembered for, written with a dad's life in mind." },
  { icon: '🎙️', title: 'His voice, kept', desc: 'He can answer by talking. A QR code in the printed book plays each recording, so the family can hear him any time.' },
  { icon: '📚', title: 'A keepsake book', desc: 'A professionally designed PDF, or a printed book delivered to the door.' },
  { icon: '✉️', title: 'No account needed', desc: 'You can send him a link to answer at his own pace, with an optional weekly question by email — nothing to download or log in to.' },
  { icon: '🤍', title: 'Family can read along', desc: 'Share a link so the family can read the story as it grows.' },
  { icon: '⏱️', title: 'His pace, no pressure', desc: "Everything saves automatically. One question a day or one a month — whenever he's ready." },
]

const steps = [
  { title: 'Choose a plan and buy it as a gift', desc: 'Pay once. We email you a gift link straight away — print it in a card or forward it on Father\'s Day morning.' },
  { title: 'Dad answers in his own time', desc: 'He types or speaks his answers. If he would rather not use an app at all, you can set the story up and we email him the questions instead.' },
  { title: 'You get a book that plays his voice', desc: 'When he is done, download the keepsake or order printed copies for the whole family, each with QR codes beside his recorded stories.' },
]

const sampleQuestions = [
  'What is the first thing you remember about the house you grew up in?',
  'What was your first job, and what did you spend your first pay packet on?',
  'How did you feel the day you became a dad?',
  'What did your own father teach you — on purpose or by accident?',
  'What do you hope your grandchildren know about you?',
]

const tiers = [
  { name: "Dad's Story", price: '3.99', desc: 'PDF keepsake for one story', featured: false },
  { name: "Dad's Story + Photos", price: '7.99', desc: 'PDF keepsake with photos', featured: true },
  { name: 'All Stories', price: '11.99', desc: 'Every story type unlocked', featured: false },
  { name: 'Premium Keepsake', price: '17.99', desc: 'Photos, premium layouts, all stories', featured: false },
]

const faqs: Faq[] = [
  {
    q: 'When is Father\'s Day in the UK?',
    a: 'Father\'s Day in the UK is the third Sunday in June. In 2027 it falls on Sunday 20 June.',
  },
  {
    q: 'Will a printed book arrive in time for Father\'s Day?',
    a: 'Printed books usually arrive in 10–14 days, and Dad needs time to answer first. Most people give the gift link on Father\'s Day itself and order the printed book once his story is finished.',
  },
  {
    q: 'Dad isn\'t good with technology. Can he still do it?',
    a: 'Yes. He doesn\'t need an account: you can send him a link to answer at his own pace, with an optional weekly question by email. He can reply by typing or simply by speaking his answer.',
  },
  {
    q: 'Is it a subscription?',
    a: 'No. Every plan is a one-time payment with nothing to renew. Printed books are paid for separately, from £21.99 per copy with UK delivery included.',
  },
  {
    q: 'Can I try it before buying?',
    a: 'Yes. The first 5 questions are free, voice recording included, and no card is needed.',
  },
]

useSeo({
  title: "Father's Day Gift Ideas — Give Dad His Life Story",
  description: "A Father's Day gift he'll actually keep: Dad answers guided questions by talking or typing, and you get a book that plays his voice. No subscription.",
  schema: faqPageSchema(faqs),
})
</script>

<style scoped>
.font-display { font-family: 'Playfair Display', Georgia, serif; }
</style>
