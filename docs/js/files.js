// Turning dropped / pasted things into tasks: .3mf projects, calendars (.ics / .eml / "add to calendar" links),
// pictures, links and text with a date in it. All read in the browser, nothing is fetched.
import { DAY_MIN, DEFAULT_MIN, LOCALE, cleanColor, clock, days, endOf, fromDate, nextSlot, snack, snapUp, startOf } from './util.js';
import { state } from './state.js';
import { addTask, commit } from './store.js';
import { calendarLink, firstUrl, parseEml, parseIcs } from './ics.js';
import { linkTitle } from './links.js';
import { parseWhen } from './when.js';

const THUMB_PX = 320; // pictures are shrunk to this before they are stored

/** Shrink a picture so storage stays small (WebP where supported). */
async function shrink(blob) {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, THUMB_PX / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return new Promise((r) => c.toBlob((b) => r(b || blob), 'image/webp', 0.85));
}

const decodeEntities = (s) => new DOMParser().parseFromString(s, 'text/html').documentElement.textContent;

/** Essentials of a Bambu Studio / Orca .3mf: name, print time, main filament, plate thumbnail. */
async function parse3mf(file) {
  const wanted = ['Metadata/slice_info.config', 'Metadata/plate_1.png', 'Metadata/thumbnail.png'];
  let zip;
  try {
    zip = fflate.unzipSync(new Uint8Array(await file.arrayBuffer()), {
      // 3dmodel.model holds the mesh and can be huge; only its head (Title) is needed
      filter: (f) => wanted.includes(f.name) || (f.name === '3D/3dmodel.model' && f.originalSize < 30e6),
    });
  } catch { throw new Error('Not a valid .3mf file'); }
  const text = (u8) => new TextDecoder().decode(u8);

  let title = null;
  if (zip['3D/3dmodel.model']) {
    const m = text(zip['3D/3dmodel.model'].subarray(0, 256 * 1024)).match(/<metadata\s+name="Title"\s*>([^<]+)<\/metadata>/);
    if (m && m[1].trim()) title = decodeEntities(m[1].trim());
  }
  title ||= file.name.replace(/(\.gcode)?\.3mf$/i, '').replace(/_+/g, ' ').trim() || 'Model';

  let minutes = 0;
  const usage = new Map(); // "type|#color" -> grams, all plates together
  if (zip['Metadata/slice_info.config']) {
    const xml = new DOMParser().parseFromString(text(zip['Metadata/slice_info.config']), 'application/xml');
    if (xml.querySelector('parsererror')) throw new Error('Corrupt slice_info.config');
    for (const plate of xml.getElementsByTagName('plate')) {
      for (const el of plate.children) {
        if (el.tagName === 'metadata' && el.getAttribute('key') === 'prediction') minutes += Math.round(Number(el.getAttribute('value')) / 60 || 0);
        if (el.tagName === 'filament') {
          const key = `${(el.getAttribute('type') || '').trim()}|${cleanColor(el.getAttribute('color')) || ''}`;
          usage.set(key, (usage.get(key) || 0) + (Number(el.getAttribute('used_g')) || 0));
        }
      }
    }
  }
  const [main] = [...usage].sort((a, b) => b[1] - a[1]);
  const [material, color] = main ? main[0].split('|').map((v) => v || null) : [null, null];
  const png = ['Metadata/plate_1.png', 'Metadata/thumbnail.png'].map((n) => zip[n]).find((d) => d && d[0] === 0x89 && d[1] === 0x50);
  return { title, minutes, material, color, png };
}

const clampMin = (m) => Math.min(14 * DAY_MIN, Math.max(1, Math.round(m) || DEFAULT_MIN));
const fmtWhen = (t) => `${startOf(t).toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short' })} ${clock(t.start_min)}`;
const inView = (t) => { const [first] = days(); const end = new Date(first.getFullYear(), first.getMonth(), first.getDate() + 7); return endOf(t) > first && startOf(t) < end; };

/** A task at a time that came from the data itself (not from where it was dropped). */
function addTimed(fields, start) {
  const t = addTask({ ...fields, ...fromDate(start) });
  snack(inView(t) ? `Added “${t.title}” – ${fmtWhen(t)}` : `Added “${t.title}” on ${fmtWhen(t)} (outside this week)`);
  return t;
}

/** Calendar events -> tasks; `texts` = one or more .ics texts (e.g. every calendar of an export).
 *  Events imported before (same UID and start) are skipped. Undo removes the whole batch. */
function importEvents(texts, name) {
  const parsed = [].concat(texts).map(parseIcs).filter(Boolean);
  if (!parsed.length) return snack(`${name}: no events found`);
  const events = parsed.flatMap((r) => r.events).sort((a, b) => a.start - b.start);
  const allDay = parsed.reduce((n, r) => n + r.allDay, 0);
  const later = parsed.map((r) => r.later).filter(Boolean).sort((a, b) => a - b)[0];
  const known = new Set(state.tasks.map((t) => t.uid).filter(Boolean));
  const fresh = events.filter((e) => !e.uid || !known.has(e.uid) && known.add(e.uid)); // also dedupes across calendars
  const ids = fresh.map((e) => addTask({ title: e.title, url: e.url, uid: e.uid, minutes: clampMin(e.minutes), ...fromDate(e.start) }).id);
  const notes = [
    events.length > fresh.length && `${events.length - fresh.length} already in the plan`,
    allDay && `${allDay} all-day skipped`,
  ].filter(Boolean).join(', ');
  if (!ids.length) {
    const next = later ? `; next one: ${later.toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short' })}` : '';
    return snack(`No new events in the next 7 days${notes ? ` (${notes})` : ''}${next}`);
  }
  const msg = ids.length === 1 ? `Added “${fresh[0].title}” – ${fmtWhen(state.tasks.find((t) => t.id === ids[0]))}` : `Added ${ids.length} events`;
  snack(notes ? `${msg} (${notes})` : msg, () => { state.tasks = state.tasks.filter((t) => !ids.includes(t.id)); commit(); });
}

/** Calendar export archives (Google Calendar: "…ical.zip", one .ics per calendar). */
async function icsFromZip(file) {
  let zip;
  try {
    zip = fflate.unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => /\.ics$/i.test(f.name) && !/^__MACOSX\//.test(f.name) && f.originalSize < 50e6 });
  } catch { throw new Error('Not a readable .zip file'); }
  const texts = Object.values(zip).map((u8) => new TextDecoder().decode(u8));
  if (!texts.length) throw new Error('No .ics calendars inside this .zip');
  return texts;
}

/** Several dropped files are queued one after another from the drop slot (calendar files go to their own times). */
async function createFromFiles(files, slot) {
  let at = slot;
  const calendars = []; // all calendar files of one drop are imported together, with one summary
  for (const file of files) {
    try {
      const name = file.name.toLowerCase();
      if (/\.ics$/.test(name) || file.type === 'text/calendar') { calendars.push(await file.text()); continue; }
      if (!/\.3mf$/.test(name) && (/\.zip$/.test(name) || /zip/.test(file.type))) { calendars.push(...await icsFromZip(file)); continue; }
      if (/\.icbu$/.test(name)) throw new Error('Calendar archives can’t be read – in Calendar use File › Export › Export… (.ics)');
      if (/\.eml$/.test(name) || file.type === 'message/rfc822') {
        const mail = parseEml(await file.text());
        if (mail.ics) { calendars.push(mail.ics); continue; }
        const t = addTask({ title: mail.subject || file.name.replace(/\.eml$/i, ''), url: mail.url, day: at.day, start_min: at.start_min });
        snack(`Added “${t.title}”`);
        at = snapUp(endOf(t));
        continue;
      }
      let fields;
      if (/\.3mf$/.test(name)) {
        const info = await parse3mf(file);
        fields = {
          title: info.title, minutes: info.minutes || DEFAULT_MIN, material: info.material, color: info.color,
          image: info.png ? await shrink(new Blob([info.png], { type: 'image/png' })) : null,
        };
      } else {
        const image = await shrink(file).catch(() => { throw new Error('Supported files: .3mf, .ics, .ical.zip, .eml, PNG, JPG, GIF, WebP'); });
        fields = { title: file.name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_+/g, ' '), image };
      }
      const t = addTask({ ...fields, day: at.day, start_min: at.start_min });
      snack(`Added “${t.title}”`);
      at = snapUp(endOf(t));
    } catch (e) { snack(`${file.name}: ${e.message}`); }
  }
  if (calendars.length) importEvents(calendars, files.length === 1 ? files[0].name : `${files.length} files`);
}

function createFromLink(url, label, slot) {
  const ev = calendarLink(url);
  if (ev) {
    if (ev.allDay) return snack('All-day events don’t fit the hourly grid – add it with a time');
    return addTimed({ title: ev.title, url: ev.url, minutes: clampMin(ev.minutes) }, ev.start);
  }
  addTask({ day: slot.day, start_min: slot.start_min, title: linkTitle(url, label), url });
}

function createFromText(text, slot, paste) {
  text = (text || '').trim();
  if (!text) return;
  if (/^ical:\/\//i.test(text)) return snack('macOS Calendar only shares an internal ID – export the event as .ics (File › Export) and drop that file');
  if (/BEGIN:VCALENDAR/i.test(text)) return importEvents(text, 'Pasted text');
  const first = text.split(/\r?\n/)[0].trim();
  if (/^https?:\/\/\S+$/i.test(first)) return createFromLink(first, text.split(/\r?\n/)[1], slot);
  const one = text.replace(/\s+/g, ' ');
  const when = parseWhen(one, slot, { roll: paste });
  if (!when) return addTask({ day: slot.day, start_min: slot.start_min, title: one });
  const t = addTask({ title: when.title || one, day: when.day, start_min: when.start_min, minutes: when.minutes || DEFAULT_MIN });
  if (when.hasDay || when.hasTime) snack(inView(t) ? `Added “${t.title}” – ${fmtWhen(t)}` : `Added “${t.title}” on ${fmtWhen(t)} (outside this week)`);
}

/** Dictated text: parsed like typed text, and always announced with Undo (speech gets things wrong). */
export function createFromVoice(text) {
  const one = String(text || '').replace(/\s+/g, ' ').trim();
  if (!one) return null;
  const slot = nextSlot();
  const when = parseWhen(one, slot, { roll: true });
  let title = (when?.title || one).trim();
  title = title[0].toUpperCase() + title.slice(1);
  const t = addTask(when
    ? { title, day: when.day, start_min: when.start_min, minutes: when.minutes || DEFAULT_MIN }
    : { title, day: slot.day, start_min: slot.start_min });
  snack(`Added “${t.title}” – ${fmtWhen(t)}${inView(t) ? '' : ' (outside this week)'}`, () => { state.tasks = state.tasks.filter((x) => x.id !== t.id); commit(); });
  return t;
}

/** Something shared to the installed app from another app (Android share sheet): a link, or text that may hold one. */
export function createFromShared({ title, text, url }) {
  const link = url || firstUrl(text);
  if (link) {
    const label = [title, text].map((v) => String(v || '').replace(link, '').trim()).find(Boolean);
    createFromLink(link, label, nextSlot());
    if (!calendarLink(link)) snack(`Added “${state.tasks[state.tasks.length - 1].title}”`); // calendar links announce their own time
    return;
  }
  const body = [title, text].filter(Boolean).join(' ');
  if (body.trim()) createFromText(body, nextSlot(), true);
}

/** The visible text of a dragged link (Chrome/Safari: text/html, Firefox: text/x-moz-url). */
function dragLabel(dt) {
  const moz = dt.getData('text/x-moz-url');
  if (moz) return moz.split(/\r?\n/)[1] || '';
  const html = dt.getData('text/html');
  if (!html) return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const a = doc.querySelector('a[href]');
  return (a?.textContent || a?.querySelector('img')?.alt || '').trim();
}

/** A DataTransfer from a drop or a paste: files win, then a link (with its visible text), then plain text. */
export function createFromTransfer(dt, slot, { paste = false } = {}) {
  const files = [...(dt.files || [])];
  if (files.length) return createFromFiles(files, slot);
  const uri = (dt.getData('text/x-moz-url') || '').split(/\r?\n/)[0]
    || (dt.getData('text/uri-list') || '').split(/\r?\n/).find((l) => l && !l.startsWith('#'));
  if (uri && /^https?:\/\//i.test(uri)) return createFromLink(uri.trim(), dragLabel(dt), slot);
  return createFromText(uri || dt.getData('text/plain'), slot, paste);
}
