// Calendar data: .ics files, e-mails carrying an invitation (.eml) and "add to calendar" links.
// Everything returns plain events { title, start: Date, minutes, allDay, url, uid } — no tasks are created here.
import { days } from './util.js';

const DAY_MS = 864e5;

/* Dates ------------------------------------------------------------------- */

// Outlook / Exchange write Windows zone names; map the common ones to IANA so Intl understands them.
const WINDOWS_TZ = {
  'Central European Standard Time': 'Europe/Warsaw', 'Central Europe Standard Time': 'Europe/Budapest',
  'W. Europe Standard Time': 'Europe/Berlin', 'Romance Standard Time': 'Europe/Paris', 'GMT Standard Time': 'Europe/London',
  'E. Europe Standard Time': 'Europe/Bucharest', 'FLE Standard Time': 'Europe/Kiev', 'UTC': 'UTC',
  'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago',
  'Mountain Standard Time': 'America/Denver', 'Pacific Standard Time': 'America/Los_Angeles',
};

/** How far the zone's wall clock is ahead of UTC at that moment, in ms. */
function tzOffset(utcMs, tz) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
  const p = Object.fromEntries(f.formatToParts(new Date(utcMs)).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - utcMs;
}

/** Wall-clock time in zone `tz` -> Date. */
function zoned(parts, tz) {
  const guess = Date.UTC(...parts);
  let t = guess - tzOffset(guess, tz);
  t = guess - tzOffset(t, tz); // second pass settles DST edges
  return new Date(t);
}

/** An iCalendar DATE / DATE-TIME (`20261201`, `20261201T100000Z`, or local with TZID). */
export function icsDate(value, tzid) {
  const v = String(value || '').trim();
  let m = v.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return { date: new Date(+m[1], m[2] - 1, +m[3]), allDay: true };
  m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/i);
  if (!m) return null;
  const parts = [+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)];
  if (m[7]) return { date: new Date(Date.UTC(...parts)), allDay: false };
  const tz = tzid && (WINDOWS_TZ[tzid] || tzid.replace(/^\//, ''));
  if (tz) { try { return { date: zoned(parts, tz), allDay: false }; } catch { /* unknown zone: treat as local */ } }
  return { date: new Date(...parts), allDay: false };
}

function durationMs(v) {
  const m = String(v || '').match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i);
  if (!m) return null;
  const s = ((+m[2] || 0) * 7 + (+m[3] || 0)) * 86400 + (+m[4] || 0) * 3600 + (+m[5] || 0) * 60 + (+m[6] || 0);
  return (m[1] === '-' ? -1 : 1) * s * 1000;
}

/* Parsing ----------------------------------------------------------------- */

const unescapeText = (v) => v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();
export const firstUrl = (s) => (String(s || '').match(/https?:\/\/[^\s<>"'\\)]+/i) || [null])[0];

function parseLine(line) {
  let i = 0;
  for (let q = false; i < line.length; i++) {
    if (line[i] === '"') q = !q;
    else if (line[i] === ':' && !q) break;
  }
  const [name, ...ps] = line.slice(0, i).split(';');
  const params = {};
  for (const p of ps) { const k = p.indexOf('='); if (k > 0) params[p.slice(0, k).toUpperCase()] = p.slice(k + 1).replace(/^"|"$/g, ''); }
  return { name: name.toUpperCase(), params, value: line.slice(i + 1) };
}

function parseEvents(text) {
  const events = [];
  let cur = null, depth = 0;
  const lines = String(text).replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n'); // unfold continuation lines
  for (const line of lines) {
    if (!line.trim()) continue;
    const { name, params, value } = parseLine(line);
    const v = value.trim().toUpperCase();
    if (name === 'BEGIN' && v === 'VEVENT') { cur = {}; depth = 0; continue; }
    if (name === 'END' && v === 'VEVENT') { if (cur) events.push(cur); cur = null; continue; }
    if (!cur) continue;
    if (name === 'BEGIN') { depth++; continue; } // e.g. VALARM inside the event
    if (name === 'END') { depth--; continue; }
    if (depth) continue;
    if (name === 'EXDATE') (cur.EXDATE ||= []).push({ params, value });
    else cur[name] = { params, value };
  }
  return events;
}

const propDate = (p) => p && icsDate(p.value, p.params.TZID);

/* Recurrence (the common RRULE subset: DAILY / WEEKLY / MONTHLY / YEARLY, INTERVAL, COUNT, UNTIL, BYDAY, BYMONTHDAY) */

const WEEKDAY = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
const mondayOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));

function occurrences(start, rrule, excluded, winStart, winEnd, len) {
  const r = Object.fromEntries(rrule.split(';').map((p) => p.split('=')).map(([k, v]) => [k.toUpperCase(), (v || '').toUpperCase()]));
  const interval = Math.max(1, Number(r.INTERVAL) || 1);
  const count = Number(r.COUNT) || Infinity;
  const until = r.UNTIL ? icsDate(r.UNTIL)?.date : null;
  const byday = r.BYDAY ? r.BYDAY.split(',').map((x) => x.match(/^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/)).filter(Boolean)
    .map((m) => ({ n: m[1] ? Number(m[1]) : 0, wd: WEEKDAY[m[2]] })) : null;
  const bymonthday = r.BYMONTHDAY ? r.BYMONTHDAY.split(',').map(Number) : [start.getDate()];
  const day0 = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const week0 = mondayOf(day0);
  const out = [];
  let n = 0;
  // without COUNT, nothing before the visible week matters: start the walk just before it (exports hold years of history)
  const skip = count === Infinity ? Math.max(0, Math.floor((winStart - len - day0) / DAY_MS) - 1) : 0;
  for (let i = skip; i < skip + 366 * 30; i++) {
    const d = new Date(day0.getFullYear(), day0.getMonth(), day0.getDate() + i, start.getHours(), start.getMinutes(), start.getSeconds());
    if (d >= winEnd || (until && d > until) || n >= count) break;
    const months = (d.getFullYear() - start.getFullYear()) * 12 + d.getMonth() - start.getMonth();
    const inMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const nth = Math.ceil(d.getDate() / 7), nthLast = Math.ceil((inMonth - d.getDate() + 1) / 7);
    const dayMatch = (b) => b.wd === d.getDay() && (!b.n || b.n === nth || b.n === -nthLast);
    let ok;
    switch (r.FREQ) {
      case 'DAILY': ok = i % interval === 0 && (!byday || byday.some(dayMatch)); break;
      case 'WEEKLY': ok = Math.round((mondayOf(d) - week0) / (7 * DAY_MS)) % interval === 0
        && (byday ? byday.some((b) => b.wd === d.getDay()) : d.getDay() === start.getDay()); break;
      case 'MONTHLY': ok = months % interval === 0 && (byday ? byday.some(dayMatch) : bymonthday.includes(d.getDate())); break;
      case 'YEARLY': ok = months % (12 * interval) === 0 && d.getDate() === start.getDate(); break;
      default: ok = i === 0;
    }
    if (!ok) continue;
    n++; // COUNT includes excluded dates (RFC 5545)
    if (excluded.has(d.getTime())) continue;
    if (d.getTime() + len > winStart) out.push(d);
  }
  return out;
}

/** Events of an .ics text that touch the visible week. Null when the text holds no events at all. */
export function parseIcs(text) {
  const events = parseEvents(text);
  if (!events.length) return null;
  const [first] = days();
  const winStart = first.getTime();
  const winEnd = new Date(first.getFullYear(), first.getMonth(), first.getDate() + 7);
  // single occurrences that were moved or edited replace the generated ones
  const moved = new Set(events.filter((e) => e['RECURRENCE-ID']).map((e) => `${e.UID?.value}|${propDate(e['RECURRENCE-ID'])?.date.getTime()}`));
  const out = { events: [], allDay: 0, later: null };
  for (const e of events) {
    if (e.STATUS?.value.trim().toUpperCase() === 'CANCELLED') continue;
    const st = propDate(e.DTSTART);
    if (!st) continue;
    const end = propDate(e.DTEND);
    let len = end ? end.date - st.date : durationMs(e.DURATION?.value);
    if (!(len > 0)) len = st.allDay ? DAY_MS : 60 * 60000;
    const excluded = new Set((e.EXDATE || []).flatMap((x) => x.value.split(',').map((v) => icsDate(v, x.params.TZID)?.date.getTime())));
    const uid = e.UID?.value.trim() || null;
    const starts = e.RRULE && !e['RECURRENCE-ID']
      ? occurrences(st.date, e.RRULE.value, excluded, winStart, winEnd, len).filter((d) => !moved.has(`${uid}|${d.getTime()}`))
      : [st.date];
    for (const start of starts) {
      if (start >= winEnd) { if (!out.later || start < out.later) out.later = start; continue; }
      if (start.getTime() + len <= winStart) continue;
      if (st.allDay) { out.allDay++; continue; } // the grid is hourly: all-day events are not placed
      out.events.push({
        title: unescapeText(e.SUMMARY?.value || '') || 'Event', start, minutes: Math.round(len / 60000),
        url: e.URL?.value.trim() || firstUrl(e.LOCATION?.value) || firstUrl(unescapeText(e.DESCRIPTION?.value || '')),
        uid: uid && `${uid}|${start.getTime()}`,
      });
    }
  }
  out.events.sort((a, b) => a.start - b.start);
  return out;
}

/* E-mail (.eml) ----------------------------------------------------------- */

function bytesToText(bytes, charset) {
  try { return new TextDecoder(charset || 'utf-8').decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}
const latin1Bytes = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
const qpDecode = (s) => s.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));

/** RFC 2047 encoded words in headers, e.g. =?UTF-8?B?...?= */
function decodeHeader(s) {
  return String(s || '').replace(/\?=\s+=\?/g, '?==?').replace(/=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi, (_, cs, enc, txt) => {
    try {
      const raw = enc.toUpperCase() === 'B' ? atob(txt) : qpDecode(txt.replace(/_/g, ' '));
      return bytesToText(latin1Bytes(raw), cs);
    } catch { return txt; }
  });
}

function splitPart(raw) {
  const i = raw.search(/\r?\n\r?\n/);
  const head = i < 0 ? raw : raw.slice(0, i);
  const body = i < 0 ? '' : raw.slice(i).replace(/^\r?\n\r?\n/, '');
  const headers = {};
  for (const l of head.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const k = l.indexOf(':');
    if (k > 0) headers[l.slice(0, k).trim().toLowerCase()] = l.slice(k + 1).trim();
  }
  return { headers, body };
}

function* mimeParts(raw, level = 0) {
  const { headers, body } = splitPart(raw);
  const type = headers['content-type'] || 'text/plain';
  const boundary = type.match(/boundary="?([^";]+)"?/i);
  if (/^multipart\//i.test(type) && boundary && level < 10) {
    for (const chunk of body.split(`--${boundary[1]}`).slice(1)) {
      if (chunk.startsWith('--')) break;
      yield* mimeParts(chunk.replace(/^\r?\n/, ''), level + 1);
    }
  } else yield { headers, type, body };
}

function partText({ headers, type, body }) {
  const enc = (headers['content-transfer-encoding'] || '').toLowerCase();
  const charset = (type.match(/charset="?([^";]+)"?/i) || [])[1];
  if (enc === 'base64') { try { return bytesToText(latin1Bytes(atob(body.replace(/\s+/g, ''))), charset); } catch { return ''; } }
  if (enc === 'quoted-printable') return bytesToText(latin1Bytes(qpDecode(body)), charset);
  return body;
}

/** Subject, the invitation inside (if any) and the first link of the text part. */
export function parseEml(raw) {
  const { headers } = splitPart(raw);
  let ics = null, text = '';
  for (const part of mimeParts(raw)) {
    const name = `${part.headers['content-disposition'] || ''} ${part.type}`;
    if (!ics && (/text\/calendar|application\/ics/i.test(part.type) || /\.ics\b/i.test(name))) ics = partText(part);
    else if (!text && /^text\/plain/i.test(part.type)) text = partText(part);
  }
  return { subject: decodeHeader(headers.subject).trim(), ics, url: firstUrl(text) };
}

/* "Add to calendar" links -------------------------------------------------- */

/** Google Calendar / Outlook template links carry title and time in the URL itself. */
export function calendarLink(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const q = u.searchParams;
  const host = u.hostname.toLowerCase();
  if (/(^|\.)google\.com$/.test(host) && /calendar/.test(u.pathname + q.get('action')) && q.get('dates')) {
    const [a, b] = q.get('dates').split('/');
    const tz = q.get('ctz') || undefined;
    const s = icsDate(a, tz), e = b ? icsDate(b, tz) : null;
    if (!s) return null;
    return {
      title: q.get('text') || 'Event', start: s.date, allDay: s.allDay,
      minutes: e && e.date > s.date ? Math.round((e.date - s.date) / 60000) : 60,
      url: firstUrl(q.get('location')) || firstUrl(q.get('details')),
    };
  }
  if (/(^|\.)outlook\.(live|office|office365)\.com$/.test(host) && q.get('startdt')) {
    const s = new Date(q.get('startdt')), e = new Date(q.get('enddt') || NaN);
    if (Number.isNaN(s.getTime())) return null;
    return {
      title: q.get('subject') || 'Event', start: s, allDay: q.get('allday') === 'true',
      minutes: e > s ? Math.round((e - s) / 60000) : 60,
      url: firstUrl(q.get('location')) || firstUrl(q.get('body')),
    };
  }
  return null;
}
