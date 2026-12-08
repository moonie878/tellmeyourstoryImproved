/**
 * UK-time helpers for the "email it to them on a date I choose" gift option.
 *
 * For instant feedback in the gift modal only. server/giftSchedule.js does the
 * same sums and is the one that decides; scripts/test-gift-schedule.mjs checks
 * the two agree.
 */

const TZ = 'Europe/London'
export const GIFT_MESSAGE_MAX = 500
export const GIFT_NAME_MAX = 60

const pad = (n: number) => String(n).padStart(2, '0')

function londonParts(date: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date)
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]))
  return {
    year: Number(p.year), month: Number(p.month), day: Number(p.day),
    hour: Number(p.hour), minute: Number(p.minute),
  }
}

/** Today in the UK, "YYYY-MM-DD" (the date picker's min). */
export function londonToday(now = new Date()): string {
  const p = londonParts(now)
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`
}

/** Same day next year (the date picker's max). */
export function latestDate(now = new Date()): string {
  const p = londonParts(now)
  const day = p.month === 2 && p.day === 29 ? 28 : p.day
  return `${p.year + 1}-${pad(p.month)}-${pad(day)}`
}

/** Current UK time as "HH:MM". */
export function londonNowTime(now = new Date()): string {
  const p = londonParts(now)
  return `${pad(p.hour)}:${pad(p.minute)}`
}

/**
 * True if date + time (UK) is later than now. Compares UK wall-clock strings,
 * so it doesn't depend on the buyer's own time zone.
 */
export function isFutureLondon(date: string, time: string, now = new Date()): boolean {
  return `${date}T${time}` > `${londonToday(now)}T${londonNowTime(now)}`
}

/** 6am to 9pm, on the hour. 7am first in the list order is the default. */
export const DELIVERY_TIMES: { value: string; label: string }[] = Array.from({ length: 16 }, (_, i) => {
  const h = i + 6
  const label = `${h % 12 === 0 ? 12 : h % 12}:00${h < 12 ? 'am' : 'pm'}`
  return { value: `${pad(h)}:00`, label }
})

/** "7:00am on Friday 25 December" from the picker's values (year added if not this year). */
export function describeDelivery(date: string, time: string, now = new Date()): string {
  const [y, m, d] = date.split('-').map(Number)
  const day = new Date(Date.UTC(y, m - 1, d, 12))
  const weekday = day.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })
  const month = day.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })
  const label = DELIVERY_TIMES.find((t) => t.value === time)?.label || time
  const year = y === londonParts(now).year ? '' : ` ${y}`
  return `${label} on ${weekday} ${d} ${month}${year}`
}

export function isEmail(value: string): boolean {
  const s = value.trim()
  return s.length <= 254 && /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:".]{2,}$/.test(s)
}
