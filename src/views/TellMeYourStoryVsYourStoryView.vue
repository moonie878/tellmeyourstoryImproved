<template>
  <main class="bg-white">

    <!-- Hero -->
    <section class="bg-[#1C1917] px-5 py-16 sm:px-8 sm:py-20">
      <div class="mx-auto max-w-3xl text-center">
        <p class="text-xs font-medium uppercase tracking-[0.22em] text-[#9C7C5C]">Tell Me Your Story vs YourStory</p>
        <h1 class="mt-4 font-display text-3xl font-bold leading-tight text-white sm:text-4xl md:text-5xl">
          Tell Me Your Story vs YourStory<br>
          <em class="text-[#C4A882] italic">a fair comparison</em>
        </h1>
        <p class="mx-auto mt-5 max-w-xl text-sm leading-7 text-[#A8A29E]">
          Two UK life story services with similar names. There are two real differences. With Tell Me Your Story, every recorded answer has a QR code in the book that plays their voice. And a hardback costs £79 with us and £149 with YourStory. Otherwise they are close, and YourStory does several things well.
        </p>
      </div>
    </section>

    <!-- Answer first — the 30-second version -->
    <section class="border-b border-stone-200 px-5 py-12 sm:px-8 sm:py-14">
      <div class="mx-auto max-w-3xl">
        <p class="text-xs font-medium uppercase tracking-[0.22em] text-[#9C7C5C]">The 30-second answer</p>
        <div class="mt-5 space-y-4 text-sm leading-7 text-stone-600">
          <p>
            <strong class="text-stone-900">1. Their voice, in the book.</strong> With Tell Me Your Story, answers can be spoken as well as typed. The recording is kept, and every recorded answer gets a QR code beside it in the printed book that plays their voice. We couldn't find voice or audio recording mentioned anywhere on YourStory's site.
          </p>
          <p>
            <strong class="text-stone-900">2. £79 vs £149 for a hardback.</strong> Tell Me Your Story's Keepsake is £79 with a printed hardback and UK delivery included. YourStory is £149 with a colour hardback and free UK delivery. YourStory's book is larger, and its price covers two storytellers in one book.
          </p>
          <p>
            <strong class="text-stone-900">What YourStory does well:</strong> the storyteller can simply reply to an email, the book is printed and bound in the UK, there's a 30-day money-back guarantee until it goes to print, and you get hands-on support from the founders. Both services are one payment, let you write your own questions, and let you schedule the gift email for a date and time. Choose YourStory if replying to emails suits the storyteller best or you want both parents in one larger book. Choose <router-link to="/register" class="text-[#7C5C3B] underline hover:no-underline">Tell Me Your Story</router-link> if you want to keep their voice or spend less.
          </p>
        </div>
        <p class="mt-5 text-xs text-stone-500">
          We make Tell Me Your Story, so read this with that in mind. Every YourStory fact below comes from their own website, checked {{ CHECKED_ON }}.
        </p>
      </div>
    </section>

    <!-- Quick summary -->
    <section class="px-5 py-16 sm:px-8 sm:py-20">
      <div class="mx-auto max-w-3xl">
        <div class="text-center">
          <p class="text-xs font-medium uppercase tracking-[0.22em] text-[#9C7C5C]">Quick summary</p>
          <h2 class="mt-3 font-display text-2xl font-bold text-stone-900 sm:text-3xl">What are they?</h2>
        </div>
        <div class="mt-10 grid gap-5 sm:grid-cols-2">
          <div v-for="summary in summaries" :key="summary.name" class="rounded-2xl border p-6 text-center"
            :class="summary.featured ? 'border-[#7C5C3B] bg-[#FAF7F4]' : 'border-stone-200'">
            <p class="font-display text-lg font-bold text-stone-900">{{ summary.name }}</p>
            <p class="mt-2 text-xs leading-5 text-stone-500">{{ summary.desc }}</p>
            <p class="mt-3 text-xs font-semibold text-stone-700">{{ summary.price }}</p>
          </div>
        </div>
      </div>
    </section>

    <!-- Comparison table -->
    <section class="bg-[#F5F0E8] px-5 py-16 sm:px-8 sm:py-20">
      <div class="mx-auto max-w-4xl">
        <div class="text-center mb-10">
          <p class="text-xs font-medium uppercase tracking-[0.22em] text-[#9C7C5C]">Feature comparison</p>
          <h2 class="mt-3 font-display text-2xl font-bold text-stone-900 sm:text-3xl">YourStory vs Tell Me Your Story</h2>
        </div>
        <div class="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
          <div class="grid min-w-[560px] grid-cols-3 gap-2 bg-[#1C1917] px-4 py-3 text-xs font-semibold text-white">
            <div>Feature</div>
            <div class="text-center">YourStory</div>
            <div class="text-center text-[#C4A882]">Tell Me Your Story</div>
          </div>
          <div v-for="(row, i) in comparisonRows" :key="row.feature"
            class="grid min-w-[560px] grid-cols-3 gap-2 border-t border-stone-100 px-4 py-3 text-xs"
            :class="i % 2 === 0 ? 'bg-white' : 'bg-stone-50'">
            <div class="text-stone-700 font-medium">{{ row.feature }}</div>
            <div class="text-center" :class="row.ys === '✓' ? 'text-green-600' : 'text-stone-600'">{{ row.ys }}</div>
            <div class="text-center font-medium text-[#7C5C3B]">{{ row.tm }}</div>
          </div>
        </div>
        <p class="mt-4 text-center text-xs leading-5 text-stone-500">
          YourStory details checked {{ CHECKED_ON }} from their
          <a href="https://yourstory.co.uk/" target="_blank" rel="noopener noreferrer" class="underline hover:no-underline">home page</a>,
          <a href="https://yourstory.co.uk/faq/" target="_blank" rel="noopener noreferrer" class="underline hover:no-underline">FAQ</a>,
          <a href="https://yourstory.co.uk/product/create-a-story/" target="_blank" rel="noopener noreferrer" class="underline hover:no-underline">product page</a>
          and <a href="https://yourstory.co.uk/delivery-and-returns/" target="_blank" rel="noopener noreferrer" class="underline hover:no-underline">delivery and returns</a>.
          "Not mentioned" means we couldn't find it on their site, not that it can't be done. Prices and features change, so check their site before you buy.
        </p>
      </div>
    </section>

    <!-- Deep dive -->
    <section class="px-5 py-16 sm:px-8 sm:py-20">
      <div class="mx-auto max-w-3xl space-y-12">
        <div v-for="section in deepDive" :key="section.title">
          <div class="text-center">
            <p class="text-xs font-medium uppercase tracking-[0.22em] text-[#9C7C5C]">{{ section.label }}</p>
            <h2 class="mt-3 font-display text-2xl font-bold text-stone-900">{{ section.title }}</h2>
          </div>
          <div class="mt-6 text-sm leading-7 text-stone-600 space-y-4">
            <p v-for="para in section.paras" :key="para">{{ para }}</p>
          </div>
        </div>
      </div>
    </section>

    <!-- Verdict -->
    <section class="bg-[#F5F0E8] px-5 py-16 sm:px-8 sm:py-20">
      <div class="mx-auto max-w-4xl">
        <div class="text-center">
          <p class="text-xs font-medium uppercase tracking-[0.22em] text-[#9C7C5C]">Our verdict</p>
          <h2 class="mt-3 font-display text-2xl font-bold text-stone-900 sm:text-3xl">Which should you choose?</h2>
        </div>
        <div class="mt-10 grid gap-5 sm:grid-cols-2">
          <div v-for="verdict in verdicts" :key="verdict.name" class="rounded-2xl bg-white border border-stone-200 p-6">
            <p class="font-display text-lg font-bold text-stone-900">{{ verdict.name }}</p>
            <p class="mt-1 text-xs text-[#9C7C5C] font-medium">{{ verdict.price }}</p>
            <p class="mt-3 text-xs font-semibold text-stone-700 uppercase tracking-wide">Best if:</p>
            <ul class="mt-2 space-y-1">
              <li v-for="point in verdict.bestIf" :key="point" class="flex gap-2 text-xs leading-5 text-stone-600">
                <span class="text-green-600 flex-shrink-0">✓</span>{{ point }}
              </li>
            </ul>
            <p class="mt-3 text-xs font-semibold text-stone-700 uppercase tracking-wide">Consider the other if:</p>
            <ul class="mt-2 space-y-1">
              <li v-for="point in verdict.considerOthers" :key="point" class="flex gap-2 text-xs leading-5 text-stone-600">
                <span class="text-stone-400 flex-shrink-0">→</span>{{ point }}
              </li>
            </ul>
          </div>
        </div>
      </div>
    </section>

    <!-- FAQ -->
    <section class="px-5 py-16 sm:px-8 sm:py-20">
      <div class="mx-auto max-w-3xl">
        <div class="text-center">
          <p class="text-xs font-medium uppercase tracking-[0.22em] text-[#9C7C5C]">FAQ</p>
          <h2 class="mt-3 font-display text-2xl font-bold text-stone-900 sm:text-3xl">Common questions</h2>
        </div>
        <div class="mt-10 space-y-4">
          <div v-for="faq in faqs" :key="faq.q" class="rounded-2xl border border-stone-200 p-6">
            <p class="text-sm font-semibold text-stone-900">{{ faq.q }}</p>
            <p class="mt-2 text-xs leading-6 text-stone-500">{{ faq.a }}</p>
          </div>
        </div>
      </div>
    </section>

    <!-- CTA -->
    <section class="bg-[#1C1917] px-5 py-16 text-center sm:px-8 sm:py-20">
      <h2 class="font-display text-2xl font-bold text-white sm:text-3xl">Try Tell Me Your Story free</h2>
      <p class="mx-auto mt-4 max-w-lg text-sm leading-7 text-[#A8A29E]">Answer 5 questions free, no card needed. Record one answer and hear how it sounds.</p>
      <router-link to="/register" class="mt-8 inline-block rounded-full bg-[#C4A882] px-8 py-3 text-sm font-semibold text-[#1C1917] transition hover:opacity-90">Start free →</router-link>
      <p class="mt-4 text-xs text-[#9C7C5C]">5 questions free · One-time payment · The Keepsake with hardback £79 · Printed books from {{ printFrom }}, including UK delivery</p>
    </section>

    <!-- Related comparisons — links every comparison page to the others -->
    <ComparisonLinks />

  </main>
</template>

<script setup lang="ts">
import { useSeo, SITE_URL } from '../composables/useSeo'
import { PRINTED_BOOK_FROM_PRICE } from '../lib/printPricing'
import ComparisonLinks from '../components/seo/ComparisonLinks.vue'

/** Update whenever the YourStory facts below are re-checked against yourstory.co.uk. */
const CHECKED_ON = 'December 2026'

const printFrom = `£${PRINTED_BOOK_FROM_PRICE.toFixed(2)}`

const summaries = [
  { name: 'YourStory', desc: 'A UK family business (registered in Bristol). Questions by email, answered by reply or online, with your own questions and a scheduled gift email. One colour hardback, printed in the UK, free UK delivery.', price: '£149, one payment', featured: false },
  { name: 'Tell Me Your Story', desc: 'Built and run in Southampton. Type or speak each answer, with a QR code beside every recorded story. Add, reword or hide questions, and schedule the gift for the day. Print only if you want to.', price: '5 questions free · from £3.99 · Keepsake with hardback £79', featured: true },
]

const comparisonRows = [
  { feature: 'Voice recording',               ys: 'Not mentioned',                    tm: '✓ On every answer' },
  { feature: 'Voice in the printed book',     ys: 'Not mentioned',                    tm: 'QR code beside each recorded story' },
  { feature: 'Price with a hardback',         ys: '£149',                             tm: '£79 (the Keepsake)' },
  { feature: 'Based in',                      ys: 'UK (Bristol-registered)',          tm: 'UK (Southampton)' },
  { feature: 'How you pay',                   ys: 'One payment',                      tm: 'One payment' },
  { feature: 'Cheapest way in',               ys: '£149',                             tm: 'Free, then from £3.99 (PDF)' },
  { feature: 'Try before you pay',            ys: '3 questions',                      tm: '5 questions, no card' },
  { feature: 'Money back',                    ys: '30 days, until it goes to print',  tm: '14 days (see our terms)' },
  { feature: 'How they answer',               ys: 'Reply to an email, or online',     tm: 'Type or speak, online' },
  { feature: 'Two storytellers in one book',  ys: '✓ Same £149',                      tm: 'One story per person' },
  { feature: 'Write your own questions',      ys: '✓',                                tm: '✓' },
  { feature: 'Change upcoming questions',     ys: '✓',                                tm: '✓ Reword, hide, choose what\'s next' },
  { feature: 'Schedule the gift email',       ys: '✓ Date and time',                  tm: '✓ Date and time (UK)' },
  { feature: 'Printed book',                  ys: 'Colour hardback, 189×246mm, up to 200 pages', tm: '6×9in hardback (Keepsake) or softcover' },
  { feature: 'Extra copies',                  ys: '£50 each',                         tm: 'Same price as any printed book' },
  { feature: 'UK delivery',                   ys: 'Free',                             tm: 'Included in the price' },
  { feature: 'Digital PDF',                   ys: 'Not mentioned',                    tm: '✓ From £3.99' },
]

const deepDive = [
  {
    label: 'The two real differences',
    title: 'Their voice, and £79 vs £149',
    paras: [
      'First, the voice. On Tell Me Your Story, answers can be spoken, the recording is kept, and each recorded answer has a QR code beside it in the printed book that plays it back. We couldn\'t find voice or audio recording mentioned anywhere on YourStory\'s site. If hearing them tell the story matters to you, that decides it.',
      'Second, the price of a hardback: £79 with Tell Me Your Story\'s Keepsake and £149 with YourStory, both with UK delivery included. In fairness, YourStory\'s book is larger and its price covers two storytellers in one book. If you only want a digital copy, Tell Me Your Story starts at £3.99.',
      'On most other things the two are close. Both are one payment with no subscription, both let you write your own questions and change upcoming ones, and both let you schedule the gift email for a date and time.',
    ],
  },
  {
    label: 'What YourStory does well',
    title: 'YourStory: a larger hardback, built around email',
    paras: [
      'YourStory describes itself as a UK family-run business, run by a sister and brother, and is registered in Bristol. You choose questions from different areas of life, or write your own, and they are emailed to the storyteller as often as you like. Most people choose one or two a week. The storyteller replies to the email with their story, or answers online.',
      'It costs £149 in one payment. That covers the platform, support, and one colour hardback of up to 200 pages at 189×246mm, printed and bound in the UK, with free UK delivery. Extra copies are £50. They say it is the same £149 if the book covers two people, which is good value if you want both parents in one book.',
      'You can try 3 questions before upgrading, and there is a 30-day money-back guarantee as long as the book has not gone to print. Gift buyers can choose the date and time the gift email is sent, and can help choose questions, add photos and edit replies if the storyteller allows it. YourStory also offers hands-on support from its founders, and says it donates to the Alzheimer\'s Society for every book printed.',
    ],
  },
  {
    label: 'About Tell Me Your Story',
    title: 'Tell Me Your Story: their voice in the book',
    paras: [
      'Tell Me Your Story is built and run by Mark in Southampton. There are 100+ guided questions. Answers can be typed, or spoken and transcribed, and the recording is kept. In the printed book, every recorded answer has a QR code beside it, so someone can scan it and hear that story in their voice.',
      'The storyteller needs no account. The family sends a link and they answer at their own pace, with an optional weekly question by email. You can add your own questions, reword ones that haven\'t been answered, hide any that don\'t fit, and choose which question is sent next. Gift buyers can schedule the gift to be emailed to the recipient at a date and time they choose, in UK time.',
      `It is free to start with 5 questions and no card. After that it is one payment: from £3.99 for a digital keepsake, or £79 for the Keepsake, which includes a printed hardback and UK delivery. A printed softcover on its own starts at ${printFrom} including UK delivery. There is no phone or video recording, and our hardback is a smaller 6×9in format than YourStory's.`,
    ],
  },
]

const verdicts = [
  {
    name: 'YourStory',
    price: '£149, one payment',
    bestIf: [
      'The storyteller is happiest simply replying to emails',
      'You want both parents in one book for one price',
      'You want a larger-format hardback, printed in the UK',
    ],
    considerOthers: [
      'You want their voice recorded and in the book',
      'You want to spend less, or only want a digital copy',
    ],
  },
  {
    name: 'Tell Me Your Story',
    price: '5 questions free · from £3.99 · Keepsake £79',
    bestIf: [
      'You want to keep their voice, with a QR code beside each recorded story',
      'You want a hardback for £79, or a digital keepsake from £3.99',
      'You want to try 5 questions free with no card',
    ],
    considerOthers: [
      'The storyteller would rather reply to an email than open a link',
      'You want two storytellers in one book, or a larger book',
    ],
  },
]

// Shown on the page AND used for the FAQPage schema, so they always match.
const faqs = [
  { q: 'What is the difference between Tell Me Your Story and YourStory?', a: 'There are two main differences. Tell Me Your Story records voice, and every recorded answer has a QR code in the printed book that plays it; we couldn\'t find voice recording mentioned on YourStory\'s site. And a hardback costs £79 with Tell Me Your Story\'s Keepsake against £149 with YourStory, though YourStory\'s book is larger and can cover two people. Both are one payment, let you write your own questions, and let you schedule the gift email.' },
  { q: 'Are Tell Me Your Story and YourStory the same company?', a: 'No. They are separate UK businesses. YourStory is at yourstory.co.uk and Tell Me Your Story is at tellmeyourstory.uk.' },
  { q: 'Does YourStory record voice?', a: `We couldn't find voice or audio recording mentioned on YourStory's website when we checked in ${CHECKED_ON}. Tell Me Your Story records voice on every answer, including the free questions.` },
  { q: 'Can I schedule the gift for Christmas morning?', a: 'Yes, with either. YourStory lets you choose the date and time the gift email is sent. Tell Me Your Story lets you choose a date and time in UK time, for example 7am on Christmas Day, and sends you a confirmation straight away.' },
  { q: 'Can I write my own questions?', a: 'Yes, with either. Tell Me Your Story also lets you reword questions that haven\'t been answered, hide any that don\'t fit, and choose which question is sent next.' },
  { q: 'Which is cheaper?', a: `For one hardback, Tell Me Your Story's Keepsake is £79 and YourStory is £149, both with UK delivery included. YourStory's book is larger and its price covers two storytellers in one book. Tell Me Your Story also has a digital keepsake from £3.99 and printed softcovers from ${printFrom}.` },
]

useSeo({
  title: 'Tell Me Your Story vs YourStory (UK): Voice and Price, 2026',
  description: 'Tell Me Your Story vs YourStory: their voice in the book, and £79 vs £149 for a hardback. Questions, gifts and books compared. Checked December 2026.',
  schema: {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'FAQPage',
        '@id': `${SITE_URL}/tell-me-your-story-vs-yourstory#faq`,
        mainEntity: faqs.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${SITE_URL}/tell-me-your-story-vs-yourstory#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: 'Tell Me Your Story vs YourStory', item: `${SITE_URL}/tell-me-your-story-vs-yourstory` },
        ],
      },
    ],
  },
})
</script>

<style scoped>
.font-display { font-family: 'Playfair Display', Georgia, serif; }
</style>
