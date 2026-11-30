// Entry point: header controls, wiring and start-up.
import { state } from './state.js';
import { $, SNAPS, storageGet, storageSet } from './util.js';
import { load, onChange } from './store.js';
import { render } from './calendar.js';
import { openDialog } from './dialog.js';
import { bindExternalDrop, bindPointer } from './interactions.js';
import { importFromHash, openSync } from './sync.js';

function bindHeader() {
  $('#snap').insertAdjacentHTML('beforeend', SNAPS.map((s) => `<button type="button" data-snap="${s}" title="Snap to ${s} min">${s}</button>`).join(''));
  $('#snap').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-snap]');
    if (!b) return;
    state.snap = Number(b.dataset.snap);
    storageSet('snap', state.snap);
    render();
  });
  $('#theme').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    storageSet('theme', next);
    render();
  });
  $('#sync').addEventListener('click', openSync);
  $('#fab').addEventListener('click', () => openDialog(null));
  $('#dialog').addEventListener('click', (e) => { if (e.target.id === 'dialog') e.target.close(); });
}

const saved = Number(storageGet('snap'));
state.snap = SNAPS.includes(saved) ? saved : 30;
onChange(render);
bindHeader();
bindPointer();
bindExternalDrop();
render();
await load();
render();
importFromHash();
window.addEventListener('hashchange', importFromHash);
setInterval(render, 60000); // move the "now" line, roll over at midnight
