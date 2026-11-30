// The "Manage" panel: add files with a picker, subscribe to calendars by their private iCal link, sync to another device.
// Subscribed calendars are re-read on start and every 15 minutes; their events in the visible week follow the source
// (new ones appear, changed ones move, deleted ones go away).
import { state } from './state.js';
import { $, DAY_MIN, DEFAULT_MIN, cleanUrl, days, endOf, esc, fromDate, nextSlot, snack } from './util.js';
import { commit } from './store.js';
import { parseIcs } from './ics.js';
import { createFromTransfer } from './files.js';
import { openSync } from './sync.js';

const REFRESH_MS = 15 * 60000;
const HUES = [212, 142, 28, 282, 340, 186, 52, 0];
async function fetchIcs(url) {
  let res;
  try { res = await fetch(url.trim().replace(/^webcal:\/\//i, 'https://'), { cache: 'no-store' }); }
  catch {
    throw new Error(navigator.onLine === false ? 'you’re offline'
      : 'this calendar service doesn’t let web pages read its links (it would need a proxy)');
  }
  if (!res.ok) throw new Error(`the calendar service answered ${res.status}`);
  const text = await res.text();
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('that link is not a calendar (.ics)');
  return text;
}

/** Make the plan's copy of one calendar match the source (only the visible week; past days stay as they were). */
function apply(cal, events) {
  const [first] = days();
  const mine = new Map(state.tasks.filter((t) => t.cal === cal.id).map((t) => [t.uid, t]));
  const seen = new Set();
  for (const e of events) {
    const uid = e.uid || `${e.title}|${e.start.getTime()}`;
    seen.add(uid);
    const fields = { title: e.title.slice(0, 300), url: cleanUrl(e.url), minutes: Math.min(14 * DAY_MIN, Math.max(1, e.minutes || DEFAULT_MIN)), hue: cal.hue, ...fromDate(e.start) };
    const t = mine.get(uid);
    if (t) Object.assign(t, fields); // keeps id and "done"
    else state.tasks.push({ id: ++state.seq, material: null, color: null, done: false, image: null, uid, cal: cal.id, ...fields });
  }
  state.tasks = state.tasks.filter((t) => t.cal !== cal.id || seen.has(t.uid) || endOf(t) <= first);
}

async function refresh(cal, { quiet = false } = {}) {
  cal.busy = true; paintList();
  try {
    const text = await fetchIcs(cal.url);
    const res = parseIcs(text);
    apply(cal, res ? res.events : []);
    cal.updated = Date.now(); cal.error = null;
  } catch (e) {
    cal.error = e.message;
    if (!quiet) snack(`${cal.name}: ${e.message}`);
  }
  cal.busy = false;
  commit(); paintList();
}

export const refreshAll = (opts) => Promise.all(state.calendars.map((c) => refresh(c, opts)));

async function subscribe(url, name) {
  url = url.trim();
  if (!/^(https?|webcal):\/\/\S+$/i.test(url)) return snack('Paste the calendar’s iCal link (https://… or webcal://…)');
  if (state.calendars.some((c) => c.url === url)) return snack('This calendar is already in the list');
  let text;
  try { text = await fetchIcs(url); } catch (e) { return snack(`Couldn’t add it: ${e.message}`); }
  const own = (text.match(/^X-WR-CALNAME:(.+)$/m) || [])[1]?.trim().replace(/\\([,;\\])/g, '$1');
  const cal = { id: `c${Date.now().toString(36)}`, name: (name || own || new URL(url.replace(/^webcal/i, 'https')).hostname).slice(0, 60), url,
    hue: HUES[state.calendars.length % HUES.length], updated: null, error: null };
  state.calendars.push(cal);
  const res = parseIcs(text);
  apply(cal, res ? res.events : []);
  cal.updated = Date.now();
  commit();
  paintList();
  const n = state.tasks.filter((t) => t.cal === cal.id).length;
  snack(`Added “${cal.name}” – ${n} ${n === 1 ? 'event' : 'events'} this week`);
}

function unsubscribe(cal) {
  const before = { calendars: state.calendars.slice(), tasks: state.tasks.slice() };
  state.calendars = state.calendars.filter((c) => c !== cal);
  state.tasks = state.tasks.filter((t) => t.cal !== cal.id);
  commit(); paintList();
  snack(`Removed “${cal.name}” and its events`, () => { Object.assign(state, before); commit(); paintList(); });
}

const ago = (ms) => {
  const m = Math.round((Date.now() - ms) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

const ICON = {
  refresh: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/></svg>',
  remove: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

/** The calendar list inside the open panel (no-op when the panel is closed). */
function paintList() {
  const list = $('#cal-list');
  if (!list) return;
  list.innerHTML = state.calendars.map((c, i) => {
    const n = state.tasks.filter((t) => t.cal === c.id).length;
    const status = c.busy ? 'Updating…' : c.error ? `⚠ ${c.error}` : `${n} ${n === 1 ? 'event' : 'events'} this week · updated ${c.updated ? ago(c.updated) : 'never'}`;
    return `<li><i class="cal-dot" style="--h:${c.hue}"></i>
      <div class="cal-info"><b>${esc(c.name)}</b><span class="${c.error ? 'err' : ''}">${esc(status)}</span></div>
      <button type="button" class="icon-btn state" data-refresh="${i}" title="Update now" ${c.busy ? 'disabled' : ''}>${ICON.refresh}</button>
      <button type="button" class="icon-btn state" data-remove="${i}" title="Remove this calendar">${ICON.remove}</button></li>`;
  }).join('') || '<li class="empty">No calendars yet.</li>';
}

export function openManage() {
  const form = $('#form');
  form.innerHTML = `
    <h2>Manage</h2>
    <section class="m-sec">
      <h3>Add from a file</h3>
      <p class="muted">Calendar export (.ics, Google .ical.zip), e-mail invitation (.eml), .3mf or a picture – same as dropping it on the grid.</p>
      <div><button type="button" class="btn-outlined state" id="m-file">Choose files…</button></div>
      <input type="file" id="m-file-input" multiple hidden />
    </section>
    <section class="m-sec">
      <h3>Calendars</h3>
      <p class="muted">Paste a calendar’s iCal link to keep its events of the week in your plan, updated every 15 minutes.
        Works when the service lets web pages read the link (e.g. USOS); others (e.g. Google) would need a proxy.</p>
      <ul class="cal-list" id="cal-list"></ul>
      <label class="field"><span>iCal link</span><input id="m-url" inputmode="url" autocomplete="off" placeholder="https://…  or  webcal://…" /></label>
      <div class="m-row"><label class="field"><span>Name (optional)</span><input id="m-name" maxlength="60" /></label>
        <button type="button" class="btn-filled state" id="m-add">Add</button></div>
    </section>
    <section class="m-sec">
      <h3>Other devices</h3>
      <div><button type="button" class="btn-outlined state" id="m-sync">Sync to another device…</button></div>
    </section>
    <div class="actions"><button value="cancel" class="btn-text state">Close</button></div>`;
  form.onsubmit = null;
  form.onkeydown = (e) => { if (e.key === 'Enter' && (e.target.id === 'm-url' || e.target.id === 'm-name')) { e.preventDefault(); $('#m-add').click(); } };
  paintList();

  const input = $('#m-file-input', form);
  $('#m-file', form).onclick = () => input.click();
  input.onchange = () => {
    if (!input.files.length) return;
    $('#dialog').close();
    createFromTransfer({ files: input.files, getData: () => '' }, nextSlot());
  };
  $('#m-add', form).onclick = async () => {
    const btn = $('#m-add', form);
    btn.disabled = true; btn.textContent = 'Adding…';
    await subscribe($('#m-url', form).value, $('#m-name', form).value.trim());
    btn.disabled = false; btn.textContent = 'Add';
    if (state.calendars.some((c) => c.url === $('#m-url', form).value.trim())) { $('#m-url', form).value = ''; $('#m-name', form).value = ''; }
  };
  $('#cal-list', form).onclick = (e) => {
    const r = e.target.closest('[data-refresh]'), d = e.target.closest('[data-remove]');
    if (r) refresh(state.calendars[Number(r.dataset.refresh)]);
    if (d) unsubscribe(state.calendars[Number(d.dataset.remove)]);
  };
  $('#m-sync', form).onclick = () => { $('#dialog').close(); openSync(); };
  if (!$('#dialog').open) $('#dialog').showModal();
}

/** Keep subscribed calendars fresh: now, every 15 minutes, and when the device comes back online. */
export function bindCalendars() {
  if (state.calendars.length) refreshAll({ quiet: true });
  setInterval(() => refreshAll({ quiet: true }), REFRESH_MS);
  window.addEventListener('online', () => refreshAll({ quiet: true }));
}
