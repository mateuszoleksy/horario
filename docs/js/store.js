// Tasks in IndexedDB (this browser only) and the operations that change them.
import { state } from './state.js';
import { DEFAULT_MIN, cleanUrl, snack } from './util.js';
import { tidyLinkTitle } from './links.js';

const DB_KEY = 'horario'; // record: { seq, tasks, calendars }

let listener = () => {};
/** Called after every change (main.js passes render). */
export const onChange = (fn) => { listener = fn; };

let saving = Promise.resolve();
/** Persist and redraw. */
export function commit() {
  const record = { seq: state.seq, tasks: state.tasks.slice(), calendars: state.calendars.slice() };
  saving = saving.then(() => idbKeyval.set(DB_KEY, record)).catch(() => snack('Could not save – is browser storage blocked?'));
  listener();
}

export async function load() {
  try {
    const rec = await idbKeyval.get(DB_KEY);
    state.tasks = (rec?.tasks || []).map((t) => ({ ...t, title: tidyLinkTitle(t) }));
    state.calendars = rec?.calendars || [];
    state.seq = Math.max(rec?.seq || 0, ...state.tasks.map((t) => t.id));
  } catch {
    snack('This browser blocks storage – changes will be lost on reload');
  }
}

export const findTask = (id) => state.tasks.find((t) => t.id === id);

export function addTask(fields) {
  const t = {
    id: ++state.seq, title: 'Untitled', minutes: DEFAULT_MIN, url: null, material: null, color: null, done: false, image: null,
    ...fields,
  };
  t.title = String(t.title).trim().slice(0, 300) || 'Untitled';
  t.url = cleanUrl(t.url);
  state.tasks.push(t);
  commit();
  return t;
}

export function patch(id, body) {
  if ('url' in body) body = { ...body, url: cleanUrl(body.url) };
  state.tasks = state.tasks.map((t) => (t.id === id ? { ...t, ...body } : t));
  commit();
}

export function removeTask(id) {
  const task = findTask(id);
  if (!task) return;
  state.tasks = state.tasks.filter((t) => t.id !== id);
  commit();
  snack(`Deleted “${task.title}”`, () => {
    if (!findTask(id)) { state.tasks.push(task); commit(); }
  });
}

const imageUrls = new WeakMap(); // Blob -> object URL
export function imageUrl(t) {
  if (!(t.image instanceof Blob)) return null;
  if (!imageUrls.has(t.image)) imageUrls.set(t.image, URL.createObjectURL(t.image));
  return imageUrls.get(t.image);
}
