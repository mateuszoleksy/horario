// The new / edit task dialog.
import { $, DAY_MIN, DEFAULT_MIN, LOCALE, clock, dayKey, days, esc, nextSlot, parseDay } from './util.js';
import { addTask, imageUrl, patch, removeTask } from './store.js';
import { parseWhen } from './when.js';

export function openDialog(task, slot) {
  const slotGiven = !!slot;
  slot ||= nextSlot();
  const isNew = !task;
  const t = task || { title: '', minutes: DEFAULT_MIN, url: '', ...slot };
  const keys = days().map(dayKey);
  if (!keys.includes(t.day)) keys.unshift(t.day);
  const img = task && imageUrl(task);
  const form = $('#form');
  form.innerHTML = `
    <h2>${isNew ? 'New task' : 'Edit task'}</h2>
    ${img ? `<img src="${img}" alt="" />` : ''}
    <label class="field"><span>Title</span><input name="title" required maxlength="300" value="${esc(t.title)}" autofocus ${isNew ? 'placeholder="e.g. tomorrow 15:00 dentist 1h"' : ''} /></label>
    ${isNew ? '<p class="muted when-hint" id="when-hint" aria-live="polite"></p>' : ''}
    <div class="row two">
      <label class="field"><span>Day</span><select name="day">${keys.map((k) => `<option value="${k}" ${k === t.day ? 'selected' : ''}>${
        parseDay(k).toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short' })}</option>`).join('')}</select></label>
      <label class="field"><span>Start</span><input name="start" type="time" required value="${clock(t.start_min)}" /></label>
    </div>
    <div class="row two-eq">
      <label class="field"><span>Hours</span><input name="h" type="number" min="0" value="${Math.floor(t.minutes / 60)}" /></label>
      <label class="field"><span>Minutes</span><input name="m" type="number" min="0" max="59" value="${t.minutes % 60}" /></label>
    </div>
    <label class="field"><span>Link</span><input name="url" value="${esc(t.url || '')}" placeholder="https://…" /></label>
    <div class="actions">
      ${isNew ? '' : '<button type="button" class="btn-text danger state" id="del">Delete</button>'}
      <button value="cancel" formnovalidate class="btn-text state">Cancel</button>
      <button value="save" class="btn-filled state">Save</button>
    </div>`;

  // new task: "jutro 15:00 dentysta 1h" in the title fills day / start / length, unless those were set by hand
  const fields = () => { const f = new FormData(form); return [f.get('day'), f.get('start'), f.get('h'), f.get('m')].join('|'); };
  const untouched = fields();
  const when = () => (isNew ? parseWhen(form.elements.title.value, { day: t.day, start_min: t.start_min }, { roll: !slotGiven }) : null);
  const hint = $('#when-hint', form);
  if (hint) {
    form.addEventListener('input', () => {
      const w = when();
      if (!w || fields() !== untouched) { hint.textContent = ''; return; }
      const d = parseDay(w.day).toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short' });
      const len = w.minutes || Number(form.elements.h.value) * 60 + Number(form.elements.m.value) || DEFAULT_MIN;
      hint.textContent = `→ ${d}, ${clock(w.start_min)}–${clock((w.start_min + len) % DAY_MIN)}${w.title ? ` · “${w.title}”` : ''}`;
    });
  }

  form.onsubmit = (e) => {
    if (e.submitter?.value !== 'save') return;
    e.preventDefault();
    const f = new FormData(form);
    const [hh, mm] = String(f.get('start')).split(':').map(Number);
    const body = {
      title: String(f.get('title')).trim(),
      day: f.get('day'),
      start_min: hh * 60 + mm,
      minutes: Math.min(14 * DAY_MIN, Math.max(1, (Number(f.get('h')) || 0) * 60 + (Number(f.get('m')) || 0))),
      url: String(f.get('url') || ''),
    };
    const w = fields() === untouched ? when() : null;
    if (w) Object.assign(body, { title: w.title || body.title, day: w.day, start_min: w.start_min }, w.minutes ? { minutes: w.minutes } : {});
    if (isNew) addTask(body); else patch(t.id, body);
    $('#dialog').close();
  };
  // Enter in a field saves (the browser's default button would be the first one in the form: Cancel)
  form.onkeydown = (e) => {
    if (e.key !== 'Enter' || e.isComposing || !e.target.matches('input')) return;
    e.preventDefault();
    if (form.reportValidity()) form.requestSubmit($('button[value=save]', form));
  };
  $('#del', form)?.addEventListener('click', () => { $('#dialog').close(); removeTask(t.id); });
  $('#dialog').showModal();
}
