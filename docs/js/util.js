import { state } from './state.js';

export const SNAPS = [1, 5, 10, 15, 30, 60];
export const LOCALE = 'en-GB';          // English, 24h clock, Monday-first
export const HOUR_PX = 48;              // keep in sync with --hour in style.css
export const PXM = HOUR_PX / 60;        // pixels per minute
export const DAY_MIN = 24 * 60;
export const DEFAULT_MIN = 60;          // length of tasks with no known print time
export const UNDO_MS = 5000;

const svg = (d, fill = false) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'}>${d}</svg>`;
export const ICON = {
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  moon: svg('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>'),
  circle: svg('<circle cx="12" cy="12" r="8.5"/>'),
  checked: svg('<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.2 14.2L6.6 12l1.4-1.4 2.8 2.8 5.2-5.2 1.4 1.4z"/>', true),
};

export function storageGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
export function storageSet(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } }

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDay = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
export const clock = (min) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;
export const hue = (t) => t.hue ?? Math.round((t.id * 137.508) % 360); // calendar colour, else golden angle: neighbours get distant hues

export function fmtDur(min) {
  if (!min) return '';
  const h = Math.floor(min / 60), m = min % 60;
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}

export const startOf = (t) => new Date(parseDay(t.day).getTime() + t.start_min * 60000);
export const endOf = (t) => new Date(startOf(t).getTime() + t.minutes * 60000);
export const fromDate = (d) => ({ day: dayKey(d), start_min: d.getHours() * 60 + d.getMinutes() });

/** The 7 days shown: today and the next six, at midnight. */
export function days() {
  const out = [];
  const d = new Date(); d.setHours(0, 0, 0, 0);
  for (let i = 0; i < 7; i++) out.push(new Date(d.getFullYear(), d.getMonth(), d.getDate() + i));
  return out;
}

/** Round a moment up to the snap step. */
export function snapUp(d) {
  const min = Math.ceil((d.getHours() * 60 + d.getMinutes()) / state.snap) * state.snap;
  return fromDate(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, min));
}
export const nextSlot = () => snapUp(new Date());

/** Only http(s) links, so nothing like `javascript:` ends up in an href. */
export function cleanUrl(v) {
  v = String(v || '').trim();
  if (!v) return null;
  return /^https?:\/\//i.test(v) ? v : `https://${v}`;
}
export function cleanColor(v) {
  const m = String(v || '').trim().match(/^#?([0-9a-f]{6})/i);
  return m ? `#${m[1].toUpperCase()}` : null;
}

let snackTimer;
/** Bottom message; with `action` it gets a button ("Undo" unless `label` says otherwise). */
export function snack(msg, action, label = 'Undo') {
  const bar = $('#snackbar');
  // an open modal dialog makes the rest of the page inert: show the message inside it so its button still works
  const host = document.querySelector('dialog[open]') || document.body;
  if (bar.parentElement !== host) host.appendChild(bar);
  const btn = $('button', bar);
  $('.msg', bar).textContent = msg;
  btn.hidden = !action;
  btn.textContent = label;
  btn.onclick = action ? () => { action(); bar.classList.remove('show'); } : null;
  bar.classList.add('show');
  clearTimeout(snackTimer);
  snackTimer = setTimeout(() => bar.classList.remove('show'), action ? UNDO_MS : 3000);
}
