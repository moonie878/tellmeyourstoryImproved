<template>
  <LegalPageLayout
    title="Privacy Policy"
    last-updated="29 December 2026"
  >
    <h2>1. Who we are</h2>
    <p>
      <strong>Tell Me Your Story</strong> is operated by Mark Griffiths, 38 Botley Gardens,
      Southampton SO19 0SW, United Kingdom. I am the data controller for the personal
      information described in this policy.
    </p>
    <p>
      For anything to do with your personal information, including the requests described in
      section 13, email
      <a href="mailto:hello@tellmeyourstory.uk">hello@tellmeyourstory.uk</a>
      or write to the address above.
    </p>

    <h2>2. What this policy covers</h2>
    <p>
      This policy explains what personal information we collect when you use
      tellmeyourstory.uk, why we collect it, who else sees it, how long we keep it, and what
      you can ask us to do about it.
    </p>
    <p>
      It is written in plain English on purpose. If anything here is unclear, ask and we will
      explain it.
    </p>

    <h2>3. The information we collect</h2>
    <p><strong>Account information.</strong> Your name, email address, password (stored only as a cryptographic hash, never in a readable form), and the date you signed up.</p>
    <p><strong>Story content.</strong> This is the heart of the service, and it includes:</p>
    <ul>
      <li><strong>Voice recordings</strong> of the person telling their stories</li>
      <li><strong>Written transcripts</strong> of those recordings</li>
      <li><strong>Written answers</strong> typed directly into the service</li>
      <li><strong>Photographs</strong> you upload</li>
      <li>The questions answered, and when each story was added</li>
    </ul>
    <p><strong>Purchase information.</strong> What you bought, when, how much you paid, and a reference to the payment. Card details are handled entirely by Stripe and never reach our systems. If you have agreed to analytics cookies, we also link your visit to what you buy, so we can see how buyers found the site: for this we store PostHog's random visit ID with your payment in Stripe, never your name or email address.</p>
    <p><strong>Delivery information.</strong> For printed books: the recipient's name and postal address.</p>
    <p><strong>Information about other people.</strong> Stories are usually told by someone other than the account holder — a parent, a grandparent, another relative. Their voice, their name, their photographs and the details of their life are personal information about them, not about you. Sections 6 and 7 explain how we treat that.</p>
    <p><strong>Gift recipients.</strong> If you ask us to email a gift to someone on a date you choose, we store their email address only to deliver the gift on that date.</p>
    <p><strong>Technical information.</strong> Our servers keep standard request logs, including IP addresses, for security and troubleshooting. We use IP addresses temporarily to block abuse and automated attacks.</p>

    <h2>4. Why we use it, and our legal basis</h2>
    <p>
      Under UK data protection law we have to have a specific lawful reason for each thing we do
      with your information. Here they are:
    </p>
    <ul>
      <li><strong>Creating and running your account</strong> — performance of a contract with you</li>
      <li><strong>Storing your stories, recordings and photographs, and showing them back to you</strong> — performance of a contract with you</li>
      <li><strong>Turning recordings into readable text</strong> — performance of a contract with you</li>
      <li><strong>Printing and delivering your book</strong> — performance of a contract with you</li>
      <li><strong>Taking payment</strong> — performance of a contract with you</li>
      <li><strong>Keeping accounting and tax records</strong> — legal obligation</li>
      <li><strong>Sending you service emails about your account, your order or your stories</strong> — performance of a contract with you</li>
      <li><strong>Sending you marketing emails about the product</strong> — your consent, which you can withdraw at any time</li>
      <li><strong>Keeping the service secure and preventing abuse</strong> — our legitimate interests in protecting the service and our users</li>
      <li><strong>Understanding how the site is used so we can improve it</strong> — your consent, given through the cookie banner</li>
    </ul>
    <p>Sensitive details inside stories are treated separately — see section 7.</p>
    <p>
      Where we rely on legitimate interests, we have considered whether it is fair to you. We use
      the minimum information needed, we do not use it to build profiles of you, and you can
      object — see section 13.
    </p>

    <h2>5. Voice recordings</h2>
    <p>
      Recordings deserve their own section, because they are the reason the service exists and
      because a voice is more personal than most data.
    </p>
    <ul>
      <li>Recordings are stored so that you can listen to them, so that they can be transcribed, and so that the QR codes printed in your book will play them.</li>
      <li>Each QR code links to a recording. Anyone who can scan that code in your book can hear that recording. That is the point of the book, but it means <strong>you should think about who you give the book to</strong>, in the same way you would with any family photograph album.</li>
      <li>Recordings are sent to <strong>Groq</strong>, in the United States, where they are transcribed using the Whisper speech recognition model. Groq also processes the resulting text to help prepare your stories for printing.</li>
      <li><strong>We do not use your recordings, transcripts, photographs or stories to train artificial intelligence models.</strong> Our data processing agreement with Groq allows them to process this material only in order to provide their service to us, which does not extend to training their own models.</li>
      <li>We do not use voice recordings to identify anyone. We do not carry out voice recognition, voice matching or any similar analysis.</li>
      <li>You can delete a recording from within the service at any time.</li>
    </ul>

    <h2>6. When the stories are someone else's</h2>
    <p>
      Most people use Tell Me Your Story to record a relative. If that is you, then that
      relative's personal information is in our systems because you put it there.
    </p>
    <ul>
      <li>You must have that person's agreement before you record them, upload their photographs or write down their stories. The terms of service say the same thing, and it is a condition of using the service.</li>
      <li>If the person telling the stories cannot give that agreement themselves, only proceed if you are legally entitled to act for them.</li>
      <li>That person has the same rights over their information as you have over yours. If they contact us directly, we will help them — including deleting their recordings — and we may need to contact you about it.</li>
      <li>If you are recording a child, you must be their parent or guardian, or have the agreement of their parent or guardian.</li>
    </ul>
    <p>
      If you are the person whose stories have been recorded and you want them removed, email
      <a href="mailto:hello@tellmeyourstory.uk">hello@tellmeyourstory.uk</a>
      and we will deal with it.
    </p>

    <h2>7. Sensitive details inside stories</h2>
    <p>
      A life story is not neutral data. People talk about illness and operations, about their
      faith, about where their family came from, about politics, about the union they joined,
      about losses that still hurt. Data protection law calls some of this
      <strong>special category data</strong> and holds it to a higher standard.
    </p>
    <p>
      We do not ask for any of it. We do not analyse stories to pull it out, we do not tag or
      categorise it, and we do not use it to make any decision about anybody. It is in our systems
      only because someone chose to tell that part of their story.
    </p>
    <p>
      Where stories contain this kind of detail, we rely on the
      <strong>explicit consent of the person telling them</strong>, given when they choose to
      record a story and keep it. That consent can be withdrawn by deleting the story, or by
      asking us to delete it.
    </p>
    <p>
      If you are recording someone else, this is the part to be thoughtful about. Make sure they
      understand that what they say is being kept, transcribed and potentially printed, and that
      they are happy for it to be. If at any point they would rather something was not kept,
      delete it, or ask us and we will.
    </p>

    <h2>8. Who else sees your information</h2>
    <p>
      We do not sell your information, and we never will. We share it only with the providers we
      need to run the service:
    </p>
    <ul>
      <li><strong>Supabase</strong> — database and file storage, including recordings and photographs. Ireland (EU).</li>
      <li><strong>Render</strong> — hosts our application server. Oregon, United States.</li>
      <li><strong>Vercel</strong> — hosts the website. Global edge network, including the United States.</li>
      <li><strong>Groq</strong> — transcribes recordings and processes the resulting text. United States.</li>
      <li><strong>Stripe</strong> — takes payment. United Kingdom, European Union and United States.</li>
      <li><strong>Lulu</strong> — prints and delivers your book. Receives the book contents and the delivery name and address. United States and European Union.</li>
      <li><strong>Resend</strong> — sends our emails. United States.</li>
      <li><strong>PostHog</strong> — counts visits and page views, if you have agreed to analytics cookies. European Union.</li>
    </ul>
    <p>
      Each of these acts on our instructions under a written contract and may only use your
      information to provide their service to us. Some of them use their own suppliers in turn,
      under the same restrictions.
    </p>
    <p>
      We may also share information where the law requires it, or to establish or defend legal
      claims.
    </p>

    <h2>9. Information leaving the UK</h2>
    <p>
      Your stories, recordings and photographs are stored in Ireland, and our analytics are
      processed in the European Union. Transfers from the UK to Ireland and the rest of the
      European Economic Area are covered by the UK's adequacy regulations, so no additional
      safeguard is needed.
    </p>
    <p>
      Some processing happens in the United States — our application server, transcription, email
      delivery and book printing. For those transfers we rely on the UK International Data
      Transfer Addendum to the European Commission's standard contractual clauses, together with
      the UK extension to the EU–US Data Privacy Framework where a provider is certified under it.
    </p>
    <p>
      You can ask us for a copy of the safeguards that apply to a particular provider by emailing
      us.
    </p>

    <h2>10. How long we keep it</h2>
    <ul>
      <li><strong>Account information and story content, including recordings</strong> — while your account is open. Deleted within 30 days of you deleting your account or asking us to close it.</li>
      <li><strong>Copies held in our encrypted backups</strong> — up to 90 days after deletion, then overwritten.</li>
      <li><strong>Printed book files</strong> — 12 months after the order, so we can reprint if something goes wrong.</li>
      <li><strong>Purchase and accounting records</strong> — 6 years from the end of the tax year, because HMRC requires it.</li>
      <li><strong>Delivery addresses</strong> — 12 months after delivery.</li>
      <li><strong>Support emails</strong> — 2 years from your last message.</li>
      <li><strong>Records of marketing consent</strong> — while you are subscribed, and 2 years afterwards, so we can show that you consented.</li>
      <li><strong>Server and security logs</strong> — 90 days.</li>
    </ul>
    <p>
      Deleting your account does not remove the accounting records we are legally required to
      keep. Those contain purchase details, not your stories.
    </p>

    <h2>11. Keeping it safe</h2>
    <p>
      We use encrypted connections throughout, store passwords only as hashes, keep recordings and
      photographs in access-controlled storage, take encrypted backups, and limit who can reach
      production systems.
    </p>
    <p>
      No service can promise it will never suffer a breach. If one happens and it puts your rights
      at risk, we will tell you and the Information Commissioner's Office within the timescales
      the law sets.
    </p>
    <p>
      <strong>Please keep your own copies of anything irreplaceable.</strong> The service lets you
      download your recordings and your book. We take backups and we take them seriously, but no
      online service should be the only place a family's recordings exist.
    </p>

    <h2>12. Cookies and similar technologies</h2>
    <p>We use a small number of cookies and similar storage:</p>
    <ul>
      <li><strong>Essential</strong>, to keep you signed in and to make the site work. These do not need your consent and cannot be turned off.</li>
      <li><strong>Analytics</strong>, through PostHog, to count visits and understand which pages are useful. These are only set if you agree through the cookie banner, and you can change your mind at any time.</li>
    </ul>
    <p>
      We do not use advertising cookies and we do not allow third parties to track you across
      other websites. See our
      <router-link to="/cookies">Cookies Policy</router-link>
      for more detail.
    </p>

    <h2>13. Your rights</h2>
    <p>You have the right to:</p>
    <ul>
      <li><strong>Be told</strong> what we do with your information — this policy</li>
      <li><strong>Get a copy</strong> of the information we hold about you</li>
      <li><strong>Have mistakes corrected</strong></li>
      <li><strong>Have your information deleted</strong>, where we do not have an overriding reason to keep it</li>
      <li><strong>Restrict</strong> what we do with it while a question about it is resolved</li>
      <li><strong>Receive it in a portable form</strong>, so you can take it elsewhere</li>
      <li><strong>Object</strong> to processing we carry out on the basis of legitimate interests</li>
      <li><strong>Withdraw consent</strong> at any time, where consent is our basis. Withdrawing it does not undo anything lawful we did beforehand</li>
    </ul>
    <p>
      To use any of these, email
      <a href="mailto:hello@tellmeyourstory.uk">hello@tellmeyourstory.uk</a>.
      We will reply within one month. If a request is particularly complicated we may need longer,
      and we will tell you if so and why. You will not be charged for making a request.
    </p>
    <p>
      <strong>You can also complain to the regulator.</strong> If you think we have handled your
      information badly, please tell us first so we can put it right. You are also entitled to
      complain directly to the Information Commissioner's Office, Wycliffe House, Water Lane,
      Wilmslow, Cheshire SK9 5AF, telephone 0303 123 1113,
      <a href="https://ico.org.uk" target="_blank" rel="noopener">ico.org.uk</a>.
    </p>
    <p>
      If you live or work outside the UK, you may complain to your own country's supervisory
      authority instead.
    </p>

    <h2>14. Automated decisions</h2>
    <p>
      We do not make any decision about you by automated means that has a legal effect on you or
      that significantly affects you in a similar way.
    </p>

    <h2>15. Children</h2>
    <p>
      You must be 18 or over to hold an account. Children's stories may of course appear in a
      book, but the account and the contract are with an adult.
    </p>

    <h2>16. Changes to this policy</h2>
    <p>
      If we change this policy we will update the date at the top. If the change materially
      affects your rights, we will email you about it rather than relying on you to notice.
    </p>

    <h2>17. Contact</h2>
    <p>
      Mark Griffiths, 38 Botley Gardens, Southampton SO19 0SW<br />
      <a href="mailto:hello@tellmeyourstory.uk">hello@tellmeyourstory.uk</a>
    </p>
  </LegalPageLayout>
</template>

<script setup lang="ts">
import LegalPageLayout from '../components/legal/LegalPageLayout.vue'
import { useSeo } from '../composables/useSeo'

useSeo({
  title: 'Privacy Policy | Tell Me Your Story',
  description:
    'How Tell Me Your Story collects, stores and protects your family’s voice recordings, stories and photographs, and the rights you have over them.',
})
</script>