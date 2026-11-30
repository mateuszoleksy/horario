// "jutro 15:00 dentysta", "fri 10-11:30 standup", "1.12 o 9 przegląd 2h" -> day, start, length and the rest as the title.
// Polish and English; deliberately small and predictable rather than clever.
import { DAY_MIN, dayKey, parseDay } from './util.js';

const word = (src, flags = 'iu') => new RegExp(`(?<![\\p{L}\\d])(?:${src})(?![\\p{L}\\d])`, flags);
const AT = '(?:(?:o|at|godz\\.?|godzina|od|from)\\s+|@\\s*)';
const AMPM = '\\s*([ap]\\.?m\\.?)';

const RELATIVE = [['dziś|dzis|dzisiaj|today', 0], ['jutro|tomorrow|tmrw', 1], ['pojutrze', 2]];
// [full names, short forms (only trusted next to a time), weekday]
const WEEKDAYS = [
  ['niedziel[aęie]|sunday', 'nd|ndz|niedz|sun', 0],
  ['poniedzia[łl]ek|poniedzia[łl]ku|monday', 'pon|pn|mon', 1],
  ['wtor(?:ek|ku)|tuesday', 'wt|tue|tues', 2],
  ['[śs]rod[aęey]|wednesday', '[śs]r|wed', 3],
  ['czwart(?:ek|ku)|thursday', 'czw|thu|thur|thurs', 4],
  ['pi[ąa]t(?:ek|ku)|friday', 'pt|pi[ąa]|fri', 5],
  ['sobot[aęey]|saturday', 'sob|sb|sat', 6],
];
const MONTHS = ['sty\\p{L}*|jan\\p{L}*', 'lut\\p{L}*|feb\\p{L}*', 'mar\\p{L}*', 'kwi\\p{L}*|apr\\p{L}*', 'maj\\p{L}*|may',
  'cze\\p{L}*|jun\\p{L}*', 'lip\\p{L}*|jul\\p{L}*', 'sie\\p{L}*|aug\\p{L}*', 'wrz\\p{L}*|sep\\p{L}*', 'pa[źz]\\p{L}*|oct\\p{L}*',
  'lis\\p{L}*|nov\\p{L}*', 'gru\\p{L}*|dec\\p{L}*'];
const DAY_PREFIX = '(?:(?:w|we|on|this|next|in)\\s+)?';

function to24(h, ap) {
  if (!ap) return h;
  const pm = /^p/i.test(ap);
  if (h === 12) return pm ? 12 : 0;
  return pm ? h + 12 : h;
}
const validTime = (h, m) => h >= 0 && h <= 24 && m >= 0 && m <= 59 && !(h === 24 && m);

/**
 * Finds a day, a time (or time range) and a duration in `text`.
 * `base` = { day, start_min } used for whatever the text doesn't say. With `roll`, a time that has already
 * passed today (and no day given) moves to tomorrow. Returns null when the text has no date or time in it.
 */
export function parseWhen(text, base, { roll = false } = {}) {
  let s = ` ${String(text || '')} `;
  const take = (re) => {
    const m = s.match(re);
    if (m) s = s.slice(0, m.index) + ' '.repeat(m[0].length) + s.slice(m.index + m[0].length);
    return m;
  };
  let start = null, end = null, minutes = null, date = null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const addDays = (n) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + n);

  // ISO dates first, so "2026-12-02" is never read as the time range 12–02
  let m = take(word('(\\d{4})-(\\d{2})-(\\d{2})'));
  if (m) date = new Date(+m[1], m[2] - 1, +m[3]);

  // time range: 10-11:30, 10:00–11:30, od 9 do 12, 3-5pm
  const range = word(`${AT}?(\\d{1,2})(?:[:.](\\d{2}))?(?:${AMPM})?\\s*(?:-|–|—|do|to|until|till)\\s*(\\d{1,2})(?:[:.](\\d{2}))?(?:${AMPM})?`);
  m = s.match(range);
  if (m) {
    let [h1, m1, ap1, h2, m2, ap2] = [+m[1], +(m[2] || 0), m[3], +m[4], +(m[5] || 0), m[6]];
    if (!ap1 && ap2 && /^p/i.test(ap2) && h1 < 12 && h1 + 12 <= to24(h2, ap2)) ap1 = ap2;
    h1 = to24(h1, ap1); h2 = to24(h2, ap2);
    if (validTime(h1, m1) && validTime(h2, m2)) { take(range); start = h1 * 60 + m1; end = h2 * 60 + m2; }
  }
  // single time: 15:30, o 15, at 9.30, 3pm
  if (start === null) {
    for (const re of [word(`${AT}?(\\d{1,2}):(\\d{2})(?:${AMPM})?`), word(`${AT}(\\d{1,2})(?:\\.(\\d{2}))?(?:${AMPM})?`), word(`(\\d{1,2})()${AMPM}`)]) {
      const mm = s.match(re);
      if (!mm) continue;
      const h = to24(+mm[1], mm[3]), mi = +(mm[2] || 0);
      if (validTime(h, mi)) { take(re); start = h * 60 + mi; break; }
    }
  }
  // date: 2026-12-01, 1.12(.2026), 1/12, 1 grudnia, dec 1
  if (date) { /* ISO date above */ } else if ((m = take(word('(\\d{1,2})[./](\\d{1,2})(?:[./](\\d{2}|\\d{4}))?')))) {
    if (+m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) date = [+m[3] || null, m[2] - 1, +m[1]];
  } else {
    for (let i = 0; i < 12 && !date; i++) {
      if ((m = take(word(`(\\d{1,2})\\s+(?:${MONTHS[i]})`)))) date = [null, i, +m[1]];
      else if ((m = take(word(`(?:${MONTHS[i]})\\s+(\\d{1,2})`)))) date = [null, i, +m[1]];
    }
  }
  if (Array.isArray(date)) {
    const [y, mo, d] = date;
    date = new Date(y ? (y < 100 ? 2000 + y : y) : today.getFullYear(), mo, d);
    if (!y && date < addDays(-7)) date.setFullYear(date.getFullYear() + 1); // "3.01" in December = next January
  }
  // today / tomorrow / weekday names
  for (const [src, n] of RELATIVE) if (!date && (m = take(word(src)))) date = addDays(n);
  for (const [full, short, wd] of WEEKDAYS) {
    if (date) break;
    if ((m = take(word(`${DAY_PREFIX}(?:${full}${start !== null ? `|${short}` : ''})\\.?`)))) date = addDays((wd - today.getDay() + 7) % 7);
  }
  // duration: 2h, 1,5 h, 1h30, 45 min, przez 2 godziny
  m = take(word('(?:(?:przez|for|na)\\s+)?(\\d+(?:[.,]\\d+)?)\\s*(?:h|hr?s?|hours?|godz\\.?|godzin[aęy]?)(?:\\s*(\\d{1,2})\\s*(?:m|min|mins|minut[ay]?|minutes?)?)?'));
  if (m) minutes = Math.round(parseFloat(m[1].replace(',', '.')) * 60) + (+m[2] || 0);
  else if ((m = take(word('(?:(?:przez|for|na)\\s+)?(\\d+)\\s*(?:min|mins|minut[ay]?|minutes?|m)')))) minutes = +m[1];

  if (start === null && !date && !minutes) return null;
  if (end !== null) minutes = end > start ? end - start : end + DAY_MIN - start;
  if (minutes !== null) minutes = Math.min(14 * DAY_MIN, Math.max(1, minutes));

  const explicitDay = !!date;
  date ||= parseDay(base.day);
  const start_min = start ?? base.start_min;
  if (roll && !explicitDay && start !== null && dayKey(date) === dayKey(today)) {
    const now = new Date();
    if (start_min < now.getHours() * 60 + now.getMinutes()) date = addDays(1);
  }
  const title = s.replace(/\s+/g, ' ').trim().replace(/^[\s,;:·–—-]+|[\s,;:·–—-]+$/g, '').trim();
  return { title, day: dayKey(date), start_min: Math.min(DAY_MIN - 1, start_min), minutes, hasTime: start !== null, hasDay: explicitDay };
}
