// Mouse / touch on the grid: move and resize blocks, throw them out to delete, drop & paste new things.
import { state } from './state.js';
import { $, $$, DAY_MIN, DEFAULT_MIN, LOCALE, PXM, clock, fmtDur, nextSlot, parseDay, snack, startOf } from './util.js';
import { findTask, patch, removeTask } from './store.js';
import { render, showGhost, slotAt } from './calendar.js';
import { openDialog } from './dialog.js';
import { createFromTransfer } from './files.js';

const outsideWindow = (e) => e.clientX <= 0 || e.clientY <= 0 || e.clientX >= innerWidth - 1 || e.clientY >= innerHeight - 1;
const overTrash = (e) => { const r = $('#trash').getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };

function autoScroll(e) {
  const cal = $('#cal'), r = cal.getBoundingClientRect(), edge = 48;
  if (e.clientY < r.top + edge + 60) cal.scrollTop -= 14;           // +60: sticky day header
  else if (e.clientY > r.bottom - edge) cal.scrollTop += 14;
}

/** Move / resize with pointer events, so the preview can snap to the grid while dragging. */
export function bindPointer() {
  const cal = $('#cal');

  cal.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const el = e.target.closest('.task');
    if (!el || e.target.closest('.t-check')) return;
    const t = findTask(Number(el.dataset.id));
    const r = el.getBoundingClientRect();
    const onLink = !!e.target.closest('.t-link');
    if (!onLink) e.preventDefault(); // no text selection while dragging; the link needs its default
    // Pointer capture is taken only once a drag really starts (see pointermove): capturing here would
    // retarget the click to the block and the title link would never open.
    state.op = {
      t, el, onLink, pointerId: e.pointerId,
      resize: !!e.target.closest('.t-resize'),
      grab: Number(el.dataset.seg) + (e.clientY - r.top) / PXM, // minutes from task start to the pointer
      x0: e.clientX, y0: e.clientY, active: false, slot: null, minutes: t.minutes,
    };
  });

  cal.addEventListener('pointermove', (e) => {
    const op = state.op;
    if (!op) return;
    if (!op.active) {
      if (Math.hypot(e.clientX - op.x0, e.clientY - op.y0) < 4) return;
      op.active = true;
      try { op.el.setPointerCapture(op.pointerId); } catch { /* pointer already gone */ }
      document.body.classList.add(op.resize ? 'resizing' : 'dragging');
      // a drag that started on the title must not end up opening the link; the block is re-rendered afterwards anyway
      $$(`.task[data-id="${op.t.id}"] .t-link`).forEach((a) => a.removeAttribute('href'));
      if (!op.resize) $$(`.task[data-id="${op.t.id}"]`).forEach((s) => s.classList.add('moving'));
    }
    autoScroll(e);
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
  });

  const finish = (e, cancelled) => {
    if (!state.op) return;
    const { t, active, resize, slot, minutes, onLink } = state.op;
    state.op = null;
    document.body.classList.remove('dragging', 'resizing');
    $('#trash').classList.remove('over');
    showGhost(null);
    if (cancelled) return render();
    if (!active) return onLink ? undefined : openDialog(t); // a plain click on the title follows the link
    if (resize) return minutes !== t.minutes ? patch(t.id, { minutes }) : render();
    if (outsideWindow(e) || overTrash(e)) return removeTask(t.id);
    if (slot && (slot.day !== t.day || slot.start_min !== t.start_min)) return patch(t.id, { day: slot.day, start_min: slot.start_min });
    render();
  };
  cal.addEventListener('pointerup', (e) => finish(e, false));
  cal.addEventListener('pointercancel', (e) => finish(e, true));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.op) { state.op.el.releasePointerCapture?.(e.pointerId); finish(e, true); } });

  cal.addEventListener('click', (e) => {
    const check = e.target.closest('.t-check');
    if (check) {
      const t = findTask(Number(check.closest('.task').dataset.id));
      patch(t.id, { done: !t.done });
    }
  });
  // double-click on an empty spot = new task there
  cal.addEventListener('dblclick', (e) => {
    if (e.target.closest('.task')) return;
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
    createFromTransfer(e.clipboardData, nextSlot());
  });
}
