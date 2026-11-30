// Sync without a cloud: the plan travels inside the link (#data=…, lz-string) and as a QR code.
import { state } from './state.js';
import { $, DAY_MIN, cleanColor, cleanUrl, days, endOf, esc, snack } from './util.js';
import { commit } from './store.js';

/** Light copy of the current and upcoming tasks (no pictures), compressed into the link. */
function syncLink() {
  const today = days()[0];
  const list = state.tasks.filter((t) => endOf(t) > today);
  const rows = list.map((t) => [t.id, t.title, t.day, t.start_min, t.minutes, t.url || '', t.material || '', t.color || '', t.done ? 1 : 0]);
  const data = LZString.compressToEncodedURIComponent(JSON.stringify({ v: 1, t: rows }));
  return { url: `${location.origin}${location.pathname}#data=${data}`, count: list.length };
}

function parseRow(r) {
  if (!Array.isArray(r)) return null;
  const [id, title, day, start, minutes, url, material, color, done] = r;
  const ok = Number.isInteger(id) && id > 0 && typeof title === 'string' && title.trim()
    && /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isInteger(start) && start >= 0 && start < DAY_MIN
    && Number.isInteger(minutes) && minutes > 0 && minutes <= 14 * DAY_MIN;
  if (!ok) return null;
  return {
    id, title: title.trim().slice(0, 300), day, start_min: start, minutes, url: cleanUrl(url),
    material: typeof material === 'string' && material ? material.slice(0, 40) : null, color: cleanColor(color), done: !!done, image: null,
  };
}

/** Opening a link with #data=… replaces current & upcoming tasks with the ones from the link. */
export function importFromHash() {
  const m = location.hash.match(/^#data=(.+)$/);
  if (!m) return;
  history.replaceState(null, '', location.pathname + location.search);
  let rows = null;
  try {
    const payload = JSON.parse(LZString.decompressFromEncodedURIComponent(m[1]) || 'null');
    if (payload?.v === 1 && Array.isArray(payload.t)) rows = payload.t.map(parseRow);
  } catch { /* handled below */ }
  if (!rows || rows.some((r) => !r)) return snack('This sync link is damaged');

  const before = state.tasks;
  const today = days()[0];
  // keep this device's pictures when it's the same task coming back
  const pictures = new Map(before.filter((t) => t.image).map((t) => [`${t.id}|${t.title}`, t.image]));
  rows.forEach((r) => { r.image = pictures.get(`${r.id}|${r.title}`) || null; });
  // past tasks of this device stay, under fresh ids so they can't clash with the imported ones
  let next = Math.max(state.seq, ...rows.map((r) => r.id));
  const past = before.filter((t) => endOf(t) <= today).map((t) => ({ ...t, id: ++next }));
  state.tasks = [...past, ...rows];
  state.seq = next;
  commit();
  snack(`Loaded ${rows.length} ${rows.length === 1 ? 'task' : 'tasks'} from the link`, () => { state.tasks = before; commit(); });
}

export function openSync() {
  const { url, count } = syncLink();
  let qr = '';
  try {
    const code = qrcode(0, 'L');
    code.addData(url);
    code.make();
    qr = code.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  } catch { /* too long for a QR code */ }
  const form = $('#form');
  form.innerHTML = `
    <h2>Sync to another device</h2>
    <p class="muted">Scan it with your phone’s camera. Horario opens there with a copy of your plan
      (${count} current and upcoming ${count === 1 ? 'task' : 'tasks'}). Pictures stay on this device.</p>
    ${qr ? `<div class="qr">${qr}</div>` : '<p class="muted"><b>Too many tasks for a QR code</b> – copy the link instead.</p>'}
    <div class="url-row">
      <label class="field"><span>Link</span><input id="sync-url" readonly value="${esc(url)}" /></label>
      <button type="button" class="btn-filled state" id="copy">Copy</button>
    </div>
    <div class="actions"><button value="cancel" class="btn-text state">Close</button></div>`;
  form.onsubmit = null;
  form.onkeydown = null;
  $('#copy', form).addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(url); }
    catch { $('#sync-url', form).select(); document.execCommand('copy'); }
    snack('Link copied');
  });
  $('#dialog').showModal();
}
