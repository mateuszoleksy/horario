// Entry point: header controls, wiring and start-up.
import { state } from './state.js';
import { $, SNAPS, snack, storageGet, storageSet } from './util.js';
import { load, onChange } from './store.js';
import { render } from './calendar.js';
import { openDialog } from './dialog.js';
import { bindExternalDrop, bindPointer } from './interactions.js';
import { importFromHash } from './sync.js';
import { bindCalendars, openManage } from './calendars.js';
import { bindVoice } from './voice.js';
import { createFromShared } from './files.js';

/** Colour of the phone's status bar / app title bar follows the theme. */
function syncThemeColor() {
  $('meta[name="theme-color"]').content = document.documentElement.dataset.theme === 'dark' ? '#121212' : '#FFFFFF';
}

/** Shared to the installed app from another app (Android share sheet): ?share_title=…&share_text=…&share_url=… */
function importShared() {
  const q = new URLSearchParams(location.search);
  if (![...q.keys()].some((k) => k.startsWith('share_'))) return;
  history.replaceState(null, '', location.pathname + location.hash);
  createFromShared({ title: q.get('share_title'), text: q.get('share_text'), url: q.get('share_url') });
}

/** Installable app: offline support, keep the data, offer installing once. */
function bindApp() {
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('./sw.js').catch(() => {});
  // installed: ask the browser never to evict the plan (in a normal tab Firefox would show a prompt for this, so only here)
  if (matchMedia('(display-mode: standalone)').matches) navigator.storage?.persist?.().catch(() => {});
  window.addEventListener('beforeinstallprompt', (e) => {
    if (storageGet('installOffered')) return; // the browser's own install button stays available
    e.preventDefault();
    storageSet('installOffered', '1');
    setTimeout(() => snack('Install Horario as an app on this device?', () => e.prompt(), 'Install'), 3000);
  });
}

function bindHeader() {
  $('#snap').insertAdjacentHTML('beforeend', SNAPS.map((s) => `<button type="button" data-snap="${s}" title="Snap to ${s} min">${s}</button>`).join(''));
  const setSnap = (v) => { state.snap = Number(v); storageSet('snap', state.snap); render(); };
  $('#snap').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-snap]');
    if (b) setSnap(b.dataset.snap);
  });
  // phones: the same choice as one compact dropdown
  $('#snap-select').innerHTML = SNAPS.map((s) => `<option value="${s}">${s} min</option>`).join('');
  $('#snap-select').addEventListener('change', (e) => setSnap(e.target.value));
  $('#theme').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    storageSet('theme', next);
    syncThemeColor();
    render();
  });
  $('#manage').addEventListener('click', openManage);
  $('#fab').addEventListener('click', () => openDialog(null));
  $('#dialog').addEventListener('click', (e) => { if (e.target.id === 'dialog') e.target.close(); });
  $('#dialog').addEventListener('close', () => document.body.appendChild($('#snackbar'))); // see snack()
}

const saved = Number(storageGet('snap'));
state.snap = SNAPS.includes(saved) ? saved : 30;
onChange(render);
bindHeader();
bindPointer();
bindExternalDrop();
bindVoice();
bindApp();
syncThemeColor();
render();
await load();
render();
importFromHash();
importShared();
bindCalendars();
window.addEventListener('hashchange', importFromHash);
setInterval(render, 60000); // move the "now" line, roll over at midnight
