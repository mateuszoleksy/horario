// Mouse / touch on the grid: move and resize blocks, throw them out to delete, drop & paste new things.
import { state } from './state.js';
import { $, $$, DAY_MIN, DEFAULT_MIN, LOCALE, PXM, clock, fmtDur, nextSlot, parseDay, snack, startOf } from './util.js';
import { findTask, patch, removeTask } from './store.js';
import { render, showGhost, slotAt } from './calendar.js';
import { openDialog } from './dialog.js';
import { createFromTransfer } from './files.js';

const LONG_PRESS_MS = 350; // touch: hold this long on a block to pick it up (a plain swipe scrolls)
const outsideWindow = (e) => e.clientX <= 0 || e.clientY <= 0 || e.clientX >= innerWidth - 1 || e.clientY >= innerHeight - 1;
const overTrash = (e) => { const r = $('#trash').getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
let lastPointerType = 'mouse';

/** While dragging near an edge of the grid, keep scrolling (also when the pointer holds still). */
let edgeRaf = 0;
function edgeScroll() {
  edgeRaf = 0;
  const op = state.op;
  if (!op?.active) return;
  const cal = $('#cal'), r = cal.getBoundingClientRect(), edge = 48;
  const top = r.top + ($('.cal-head')?.offsetHeight || 0);       // below the sticky day header
  const left = $('.axis')?.getBoundingClientRect().right ?? r.left; // right of the sticky hour axis
  const speed = (d) => Math.ceil(Math.max(0, Math.min(1, (edge - d) / edge)) * 16);
  const { clientX: x, clientY: y } = op.last;
  if (overTrash(op.last)) { edgeRaf = requestAnimationFrame(edgeScroll); return; } // hovering the trash: hold still
  const dy = speed(y - top) ? -speed(y - top) : speed(r.bottom - y);
  const dx = op.resize ? 0 : (speed(x - left) ? -speed(x - left) : speed(r.right - x));
  if (dx || dy) {
    const { scrollTop, scrollLeft } = cal;
    cal.scrollBy(dx, dy);
    if (cal.scrollTop !== scrollTop || cal.scrollLeft !== scrollLeft) update(op.last);
  }
  edgeRaf = requestAnimationFrame(edgeScroll);
}

/** The drag really starts: capture the pointer, dim the original, show the trash. */
function activate(op) {
  op.active = true;
  try { op.el.setPointerCapture(op.pointerId); } catch { /* pointer already gone */ }
  document.body.classList.add(op.resize ? 'resizing' : 'dragging');
  // a drag that started on the title must not end up opening the link; the block is re-rendered afterwards anyway
  $$(`.task[data-id="${op.t.id}"] .t-link`).forEach((a) => a.removeAttribute('href'));
  if (!op.resize) $$(`.task[data-id="${op.t.id}"]`).forEach((s) => s.classList.add('moving'));
  if (op.touch) navigator.vibrate?.(12);
  update(op.last);
  if (!edgeRaf) edgeRaf = requestAnimationFrame(edgeScroll);
}

/** Preview of the move / resize for the pointer position `e` ({clientX, clientY}). */
function update(e) {
  const op = state.op;
  if (op.resize) {
    // snap the end time to the grid of the column under the task's last segment
    const col = op.el.closest('.col');
    const r = col.getBoundingClientRect();
    const startRel = (startOf(op.t) - parseDay(col.dataset.day)) / 60000; // may be < 0 for overnight prints
    const end = Math.round(((e.clientY - r.top) / PXM) / state.snap) * state.snap;
    op.minutes = Math.max(state.snap, Math.min(end, DAY_MIN) - startRel);
    const segStart = Math.max(0, startRel);
    op.el.style.height = `${Math.max(14, (startRel + op.minutes - segStart) * PXM - 2)}px`;
    const meta = $('.t-meta', op.el);
    if (meta) meta.textContent = `${clock(op.t.start_min)}–${clock((op.t.start_min + op.minutes) % DAY_MIN)} · ${fmtDur(op.minutes)}`;
    return;
  }
  const gone = outsideWindow(e) || overTrash(e);
  $('#trash').classList.toggle('over', overTrash(e));
  op.slot = gone ? null : slotAt(e.clientX, e.clientY, op.grab, op.t.minutes);
  if (op.slot) {
    const d = parseDay(op.slot.day);
    showGhost(op.slot, op.t.minutes, `${d.toLocaleDateString(LOCALE, { weekday: 'short' })} ${clock(op.slot.start_min)}–${clock((op.slot.start_min + op.t.minutes) % DAY_MIN)}`);
  } else showGhost(null);
}

/** Move / resize with pointer events, so the preview can snap to the grid while dragging.
 *  Mouse: drag right away. Touch: swipe scrolls, long-press picks the block up; the resize grip drags right away. */
export function bindPointer() {
  const cal = $('#cal');

  cal.addEventListener('pointerdown', (e) => {
    lastPointerType = e.pointerType;
    if (e.button !== 0) return;
    const el = e.target.closest('.task');
    if (!el || e.target.closest('.t-check')) return;
    const t = findTask(Number(el.dataset.id));
    const r = el.getBoundingClientRect();
    const onLink = !!e.target.closest('.t-link');
    const touch = e.pointerType !== 'mouse';
    if (!onLink && !touch) e.preventDefault(); // no text selection while dragging; the link needs its default
    // Pointer capture is taken only once a drag really starts (see activate): capturing here would
    // retarget the click to the block and the title link would never open.
    const op = state.op = {
      t, el, onLink, touch, pointerId: e.pointerId,
      resize: !!e.target.closest('.t-resize'),
      grab: Number(el.dataset.seg) + (e.clientY - r.top) / PXM, // minutes from task start to the pointer
      x0: e.clientX, y0: e.clientY, last: { clientX: e.clientX, clientY: e.clientY },
      active: false, slot: null, minutes: t.minutes, timer: 0,
    };
    if (touch && !op.resize) op.timer = setTimeout(() => { if (state.op === op) activate(op); }, LONG_PRESS_MS);
  });

  cal.addEventListener('pointermove', (e) => {
    const op = state.op;
    if (!op || e.pointerId !== op.pointerId) return;
    op.last = { clientX: e.clientX, clientY: e.clientY };
    if (!op.active) {
      const moved = Math.hypot(e.clientX - op.x0, e.clientY - op.y0);
      if (op.touch && !op.resize) {
        if (moved > 8) { clearTimeout(op.timer); state.op = null; } // a swipe: let the page scroll
        return;
      }
      if (moved < 4) return;
      return activate(op);
    }
    update(e);
  });
  // once a block is picked up, the finger moves it instead of scrolling the page
  cal.addEventListener('touchmove', (e) => { if (state.op?.active || state.op?.resize) e.preventDefault(); }, { passive: false });
  // no context menu / link preview after a long-press on a block
  cal.addEventListener('contextmenu', (e) => { if (e.target.closest('.task')) e.preventDefault(); });

  const finish = (e, cancelled) => {
    const op = state.op;
    if (!op || (e.pointerId !== undefined && e.pointerId !== op.pointerId)) return;
    const { t, active, resize, slot, minutes, onLink } = op;
    clearTimeout(op.timer);
    state.op = null;
    if (!active) return cancelled || onLink ? undefined : openDialog(t); // a plain tap on the title follows the link
    document.body.classList.remove('dragging', 'resizing');
    $('#trash').classList.remove('over');
    showGhost(null);
    if (cancelled) return render();
    if (resize) return minutes !== t.minutes ? patch(t.id, { minutes }) : render();
    if (outsideWindow(e) || overTrash(e)) return removeTask(t.id);
    if (slot && (slot.day !== t.day || slot.start_min !== t.start_min)) return patch(t.id, { day: slot.day, start_min: slot.start_min });
    render();
  };
  cal.addEventListener('pointerup', (e) => finish(e, false));
  cal.addEventListener('pointercancel', (e) => finish(e, true));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.op) { state.op.el.releasePointerCapture?.(state.op.pointerId); finish({}, true); } });

  cal.addEventListener('click', (e) => {
    const check = e.target.closest('.t-check');
    if (check) {
      const t = findTask(Number(check.closest('.task').dataset.id));
      return patch(t.id, { done: !t.done });
    }
    // touch: a tap on an empty spot = new task there (no double-tap needed)
    if (lastPointerType === 'touch' && !e.target.closest('.task')) {
      const slot = slotAt(e.clientX, e.clientY);
      if (slot) openDialog(null, { day: slot.day, start_min: slot.start_min });
    }
  });
  // double-click on an empty spot = new task there
  cal.addEventListener('dblclick', (e) => {
    if (lastPointerType === 'touch' || e.target.closest('.task')) return;
    const slot = slotAt(e.clientX, e.clientY);
    if (slot) openDialog(null, { day: slot.day, start_min: slot.start_min });
  });
}

/** Files, pictures and text dropped from outside, plus Ctrl+V. */
export function bindExternalDrop() {
  const cal = $('#cal');
  const accepts = (e) => [...e.dataTransfer.types].some((t) => t === 'Files' || t.startsWith('text/'));

  cal.addEventListener('dragover', (e) => {
    if (!accepts(e)) return;
    const slot = slotAt(e.clientX, e.clientY, 0);
    if (!slot) return showGhost(null);
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    showGhost(slot, DEFAULT_MIN, `Drop at ${clock(slot.start_min)}`);
  });
  cal.addEventListener('drop', (e) => {
    const slot = slotAt(e.clientX, e.clientY, 0);
    showGhost(null);
    if (!slot || !accepts(e)) return;
    e.preventDefault();
    e.stopPropagation();
    createFromTransfer(e.dataTransfer, { day: slot.day, start_min: slot.start_min });
  });
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) showGhost(null); });
  // never let the browser navigate away to a dropped file
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => { e.preventDefault(); showGhost(null); if (accepts(e)) snack('Drop it on the calendar, at the time you want'); });

  // Ctrl+V: pasted files / text land at the next free step from now
  document.addEventListener('paste', (e) => {
    if (e.target.closest?.('input, textarea, select, dialog')) return;
    e.preventDefault();
    createFromTransfer(e.clipboardData, nextSlot(), { paste: true });
  });
}
