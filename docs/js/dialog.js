// The new / edit task dialog.
import { $, DAY_MIN, DEFAULT_MIN, LOCALE, clock, dayKey, days, esc, nextSlot, parseDay } from './util.js';
import { addTask, imageUrl, patch, removeTask } from './store.js';

export function openDialog(task, slot = nextSlot()) {
  const isNew = !task;
  const t = task || { title: '', minutes: DEFAULT_MIN, url: '', ...slot };
  const keys = days().map(dayKey);
  if (!keys.includes(t.day)) keys.unshift(t.day);
  const img = task && imageUrl(task);
  const form = $('#form');
  form.innerHTML = `
    <h2>${isNew ? 'New task' : 'Edit task'}</h2>
    ${img ? `<img src="${img}" alt="" />` : ''}
    <label class="field"><span>Title</span><input name="title" required maxlength="300" value="${esc(t.title)}" autofocus /></label>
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
    if (isNew) addTask(body); else patch(t.id, body);
    $('#dialog').close();
  };
  $('#del', form)?.addEventListener('click', () => { $('#dialog').close(); removeTask(t.id); });
  $('#dialog').showModal();
}
