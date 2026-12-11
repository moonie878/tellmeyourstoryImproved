/**
 * src/data/guides.ts
 *
 * The one list of every guide on the site. Used by:
 *   - GuidesView.vue      the /guides hub
 *   - GuideFooter.vue     "About this guide" + related guides under each guide
 *   - useSeo.ts           Article schema (author, dates) for each guide
 *
 * Rules:
 *   - Every `to` must be a real, indexable route. Never a redirect: a link
 *     through a redirect wastes crawl and tells Google the old URL still matters.
 *   - Every public content page belongs here, or it ends up with no internal
 *     links (that is how /fathers-day went unlinked and unindexed).
 *   - ownByline: the view already prints "By Mark" and its own Article schema,
 *     so GuideFooter skips the byline and useSeo skips the schema.
 */

export interface Guide {
  to: string
  title: string
  summary: string
  ownByline?: boolean
}

export interface GuideGroup {
  id: string
  title: string
  intro: string
  guides: Guide[]
}

export const GUIDE_GROUPS: GuideGroup[] = [
  {
    id: 'questions',
    title: 'Questions to ask',
    intro: 'The right question unlocks the story. Start with these.',
    guides: [
      { to: '/blog/questions-to-ask-your-parents', title: 'Questions to ask your parents', summary: 'The questions that get past "it was fine" — childhood, love, work and what they learned.', ownByline: true },
      { to: '/questions-to-ask-your-mum', title: 'Questions to ask your mum', summary: 'Prompts about her childhood, becoming a mum, and the things she has never said out loud.' },
      { to: '/questions-to-ask-your-dad', title: 'Questions to ask your dad', summary: 'Easy ways into the stories dads rarely tell unless someone asks.' },
      { to: '/questions-to-ask-your-grandma', title: 'Questions to ask your grandma', summary: 'Growing up, family life and the world she remembers.' },
      { to: '/questions-to-ask-your-grandad', title: 'Questions to ask your grandad', summary: 'Work, service, first loves and the lessons he would pass on.' },
      { to: '/questions-to-ask-your-grandparents', title: 'Questions to ask your grandparents', summary: 'A set that works for either grandparent — or both together.', ownByline: true },
      { to: '/questions-to-ask-elderly-parents', title: 'Questions for elderly parents', summary: 'Gentle questions for later life, when there is more to look back on.' },
      { to: '/questions-about-childhood', title: 'Questions about childhood', summary: 'Homes, schools, games and the smells and sounds of growing up.' },
      { to: '/questions-about-family-history', title: 'Questions about family history', summary: 'Where the family came from, and the people before them.' },
      { to: '/life-story-questions', title: 'Life story questions', summary: 'A full set covering every chapter of a life.' },
      { to: '/life-story-interview-questions', title: 'Life story interview questions', summary: 'For sitting down together and recording a longer conversation.' },
      { to: '/oral-history-questions', title: 'Oral history questions', summary: 'Questions shaped for recording a spoken history.' },
      { to: '/questions-to-ask-dying-parent', title: 'Questions to ask a dying parent', summary: 'Tender questions for the time that is left, and how to ask them.' },
      { to: '/end-of-life-questions-to-ask-parents', title: 'End of life questions', summary: 'What matters most, what they want remembered, and what they wish for you.' },
      { to: '/resources/50-questions-printable', title: 'Free 50-question printable', summary: 'Our favourite questions on one page — print it or keep it on your phone.' },
    ],
  },
  {
    id: 'how-to',
    title: 'How to capture their story',
    intro: 'Practical guides for getting the stories down — in words or in their own voice.',
    guides: [
      { to: '/blog/how-to-record-your-parents-life-story', title: "How to record your parents' life story", summary: 'A step-by-step approach, from the first question to a finished book.', ownByline: true },
      { to: '/how-to-record-grandparents-story', title: "How to record a grandparent's story", summary: 'Recording their voice so the family can hear them for years to come.' },
      { to: '/blog/what-to-do-when-a-parent-wont-open-up', title: "When a parent won't open up", summary: 'What to try when the answers are short, or the subject is hard.', ownByline: true },
      { to: '/how-to-write-a-life-story', title: 'How to write a life story', summary: 'Turning memories into chapters that read well.' },
      { to: '/write-your-own-life-story', title: 'Write your own life story', summary: 'For anyone who wants to leave their own story for the family.' },
      { to: '/legacy-letter-to-children', title: 'Writing a legacy letter', summary: 'How to write a letter your children will keep.' },
    ],
  },
  {
    id: 'books',
    title: 'Life story books and keepsakes',
    intro: 'What a life story book is, the different kinds, and how one comes together.',
    guides: [
      { to: '/what-is-a-life-story-book', title: 'What is a life story book?', summary: 'What goes in one, and the different ways to make one.' },
      { to: '/keepsake-book', title: 'Life story keepsake book', summary: 'A printed keepsake in their own words, with their voice a scan away.' },
      { to: '/life-story-journal', title: 'Life story journal', summary: 'A guided journal that turns into a finished keepsake book.' },
      { to: '/family-history-book', title: 'Family history book', summary: 'Going beyond the family tree — the stories, in their own words.' },
      { to: '/life-story-video', title: 'Life story video', summary: 'Turning their answers, photos and voice into a film to play or share.' },
    ],
  },
  {
    id: 'gifts',
    title: 'Gift ideas',
    intro: 'Meaningful gifts for the people who say they don\'t want anything.',
    guides: [
      { to: '/christmas', title: 'Christmas gift ideas', summary: 'Every Christmas idea in one place, with the printed-book ordering dates.' },
      { to: '/christmas-gifts-for-grandparents', title: 'Christmas gifts for grandparents', summary: 'Their life story in their own voice — and other gifts they will keep.' },
      { to: '/meaningful-christmas-gifts', title: 'Meaningful Christmas gifts', summary: 'Ideas that get kept long after the wrapping paper is gone.' },
      { to: '/christmas-gift-for-parents-who-have-everything', title: 'Christmas gifts for parents who have everything', summary: 'When they really don\'t need more things.' },
      { to: '/gifts-for-parents-who-have-everything', title: 'Gifts for parents who have everything', summary: 'Year-round ideas built around time and memories.' },
      { to: '/personalised-gift-for-grandparents', title: 'Personalised gifts for grandparents', summary: 'Gifts that could only be for them.' },
      { to: '/unique-gift-for-elderly-parents', title: 'Unique gifts for elderly parents', summary: 'Thoughtful ideas for parents in later life.' },
      { to: '/milestone-birthday-gift-ideas', title: '60th, 70th, 80th and 90th birthday gifts', summary: 'Marking a milestone birthday with something personal.' },
      { to: '/anniversary-gift-ideas', title: 'Anniversary gift ideas', summary: 'The story of a marriage, told by the people in it.' },
      { to: '/mothers-day-gift-ideas', title: "Mother's Day gift ideas", summary: 'For Mothering Sunday — something more lasting than flowers.' },
      { to: '/fathers-day', title: "Father's Day gift ideas", summary: 'Something for Dad that lasts longer than socks and aftershave.' },
      { to: '/fathers-day-gift-for-grandad', title: "Father's Day gifts for grandad", summary: 'Ideas for grandads who are hard to buy for.' },
    ],
  },
  {
    id: 'compare',
    title: 'Compare options',
    intro: 'Honest, fact-checked comparisons — including when another option suits you better.',
    guides: [
      { to: '/best-memory-book-apps-uk', title: 'Best memory book apps (UK)', summary: 'Five options compared on price, voice recording and printed books.', ownByline: true },
      { to: '/storyworth-alternative', title: 'Storyworth alternative (UK)', summary: 'How a one-time payment with voice compares with an annual plan.' },
      { to: '/storyworth-review', title: 'Storyworth review', summary: 'What Storyworth does well, where it falls short, and what it costs in pounds.' },
      { to: '/storyworth-vs-remento', title: 'Storyworth vs Remento', summary: 'Email-first versus voice-first, compared for UK families.' },
      { to: '/remento-review', title: 'Remento review', summary: 'How the voice recording and AI writing work, and the real costs from the UK.' },
      { to: '/storykeeper-review', title: 'StoryKeeper review', summary: 'What £79 or £99 gets you, and who it suits.' },
      { to: '/tell-me-your-story-vs-yourstory', title: 'Tell Me Your Story vs YourStory', summary: 'Two UK services compared on voice, price, questions and gifts.' },
      { to: '/storykeeper-vs-storyworth', title: 'StoryKeeper vs Storyworth', summary: 'One-time versus annual, side by side.' },
      { to: '/tell-me-your-story-journal-alternative', title: 'Tell Me Your Story book or journal?', summary: 'Paper guided journals compared with the book that plays their voice.' },
      { to: '/memory-book-vs-memory-box', title: 'Memory book vs memory box', summary: 'Which keeps the stories better — and when to have both.' },
    ],
  },
  {
    id: 'care',
    title: 'Care and later life',
    intro: 'For families, carers and professionals supporting someone in later life.',
    guides: [
      { to: '/life-story-work-in-care-homes', title: 'Life story work in care homes', summary: 'How life stories help staff know the person, not just the care plan.' },
      { to: '/dementia-life-story-book', title: 'Dementia life story book', summary: 'Making a book that supports memory, conversation and good care.' },
      { to: '/reminiscence-therapy-life-story', title: 'Reminiscence therapy', summary: 'Using life story work for connection and wellbeing.' },
      { to: '/end-of-life-gift', title: 'End of life gifts', summary: 'Gentle, meaningful ideas for the time that matters most.' },
    ],
  },
  {
    id: 'memorial',
    title: 'Remembering someone',
    intro: 'For celebrating a life, and keeping someone close after they have gone.',
    guides: [
      { to: '/blog/how-to-make-a-memorial-tribute-video', title: 'How to make a tribute video', summary: 'A step-by-step guide to a memorial video with photos and music.', ownByline: true },
      { to: '/blog/celebration-of-life-video', title: 'Celebration of life video', summary: 'Ideas for a video that celebrates who they were.', ownByline: true },
      { to: '/blog/free-memorial-slideshow-maker', title: 'Free memorial slideshow maker', summary: 'How to make a memorial slideshow without paying for software.', ownByline: true },
      { to: '/blog/funeral-slideshow-ideas', title: 'Funeral slideshow ideas', summary: 'Photo choices, music and structure for a funeral slideshow.', ownByline: true },
      { to: '/how-to-write-an-obituary', title: 'How to write an obituary', summary: 'What to include, and examples to help you start.' },
      { to: '/memorial-book', title: 'Memorial book', summary: 'Gathering stories and memories into a book to keep.' },
      { to: '/bereavement-gift-ideas', title: 'Bereavement gift ideas', summary: 'Thoughtful gifts for someone who is grieving.' },
    ],
  },
]

export interface GuideLookup {
  guide: Guide
  group: GuideGroup
  index: number
}

const BY_PATH = new Map<string, GuideLookup>()
for (const group of GUIDE_GROUPS) {
  group.guides.forEach((guide, index) => BY_PATH.set(guide.to, { guide, group, index }))
}

export function findGuide(path: string): GuideLookup | undefined {
  return BY_PATH.get(path)
}

/**
 * Up to `count` other guides from the same group, starting just after this one
 * and wrapping round. Each guide links to the next few, so every guide in a
 * group receives links from its neighbours — none is left without any.
 */
export function relatedGuides(path: string, count = 5): Guide[] {
  const hit = BY_PATH.get(path)
  if (!hit) return []
  const { guides } = hit.group
  const out: Guide[] = []
  for (let step = 1; step < guides.length && out.length < count; step++) {
    out.push(guides[(hit.index + step) % guides.length])
  }
  return out
}
