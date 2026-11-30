// Drawing the 7-day hourly grid, plus the geometry helpers that map the pointer onto it.
import { state } from './state.js';
import {
  $, $$, DAY_MIN, DEFAULT_MIN, HOUR_PX, ICON, LOCALE, PXM,
  clock, dayKey, days, endOf, esc, fmtDur, hue, pad, startOf,
} from './util.js';
import { imageUrl } from './store.js';

let firstRender = true;

/** Overlapping tasks sit side by side: each group of overlapping tasks splits the column into lanes. */
function overlapLayout() {
  const list = [...state.tasks].sort((a, b) => startOf(a) - startOf(b) || a.id - b.id);
  const info = {};
  let group = [], groupEnd = 0;
  const close = () => { const lanes = Math.max(0, ...group.map((t) => info[t.id].level)) + 1; group.forEach((t) => { info[t.id].lanes = lanes; }); };
  for (const t of list) {
    const s = startOf(t);
    if (group.length && s >= groupEnd) { close(); group = []; }
    const used = new Set(group.filter((o) => endOf(o) > s).map((o) => info[o.id].level));
    let level = 0;
    while (used.has(level)) level++;
    info[t.id] = { level };
    group.push(t);
    groupEnd = Math.max(groupEnd, endOf(t));
  }
  if (group.length) close();
  return info;
}

/** The part of a task that falls on one day (overnight prints have two). */
function segmentHtml(t, dayStart, lay) {
  const s = startOf(t), e = endOf(t);
  const dayEnd = new Date(dayStart.getFullYear(), dayStart.getMonth(), dayStart.getDate() + 1);
  if (e <= dayStart || s >= dayEnd) return '';
  const segS = s < dayStart ? dayStart : s;
  const segE = e > dayEnd ? dayEnd : e;
  const top = ((segS - dayStart) / 60000) * PXM;
  const height = Math.max(14, ((segE - segS) / 60000) * PXM - 2);
  const cont = s < dayStart, cut = e > dayEnd, last = !cut;
  const { level = 0, lanes = 1 } = lay[t.id] || {};
  const startMin = t.start_min, endMin = startMin + t.minutes;
  const material = t.material || t.color
    ? `<span>${t.color ? `<i class="dot" style="background:${esc(t.color)}"></i>` : ''}${esc(t.material || '')}</span>` : '';
  const title = `${cont ? '↳ ' : ''}${esc(t.title)}`;
  const img = imageUrl(t);
  return `
  <div class="task ${cont ? 'cont' : ''} ${cut ? 'cut' : ''} ${lanes > 1 ? 'lane' : ''} ${t.done ? 'done' : ''} ${height < 34 ? 'short' : ''}"
    data-id="${t.id}" data-seg="${(segS - s) / 60000}"
    style="--h:${hue(t)};top:${top}px;height:${height}px;left:calc(3px + (100% - 6px) * ${level / lanes});width:calc((100% - 6px) / ${lanes} - 2px)">
    <div class="t-main">
      ${t.url
        ? `<a class="t-title t-link" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer" draggable="false" title="Open ${esc(t.url)}">${title}</a>`
        : `<div class="t-title">${title}</div>`}
      <div class="t-meta tnum">${clock(startMin)}–${clock(endMin)} · ${fmtDur(t.minutes)}</div>
      ${material ? `<div class="t-meta tnum">${material}</div>` : ''}
    </div>
    ${img && height >= 52 && lanes < 3 ? `<img class="t-img ${t.material || t.color ? 'contain' : ''}" src="${img}" alt="" draggable="false" />` : ''}
    ${last ? `<button class="t-check" title="${t.done ? 'Mark as not done' : 'Mark as done'}">${t.done ? ICON.checked : ICON.circle}</button>
    <div class="t-resize" title="Drag to resize"></div>` : ''}
  </div>`;
}

export function render() {
  if (state.op?.active) return; // never rebuild the DOM under a drag
  const list = days();
  const todayKey = dayKey(list[0]);
  const fmtShort = (d) => d.toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });
  $('#range').textContent = `${fmtShort(list[0])} – ${fmtShort(list[6])}`;

  $('#snap-select').value = String(state.snap);
  $$('#snap button').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.snap) === state.snap)));
  const lineStep = state.snap >= 10 ? state.snap : 30;
  $('#cal').style.setProperty('--step-px', `${lineStep * PXM}px`);
  $('#theme').innerHTML = document.documentElement.dataset.theme === 'dark' ? ICON.sun : ICON.moon;

  const lay = overlapLayout();
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const heads = list.map((d, i) => {
    const key = dayKey(d);
    const de = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    const m = state.tasks.filter((t) => !t.done && startOf(t) >= d && startOf(t) < de).reduce((a, t) => a + t.minutes, 0);
    const name = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString(LOCALE, { weekday: 'short' });
    return `<div class="cal-head day-head ${key === todayKey ? 'today' : ''}">
      <div class="day-name">${esc(name)}</div><div class="day-num tnum">${d.getDate()}</div>
      <div class="day-meta tnum">${fmtDur(m)}</div></div>`;
  }).join('');
  const cols = list.map((d) => {
    const key = dayKey(d);
    const isToday = key === todayKey;
    return `<div class="col ${isToday ? 'today' : ''}" data-day="${key}">
      ${isToday ? `<div class="past" style="height:${nowMin * PXM}px"></div><div class="now" style="top:${nowMin * PXM}px"></div>` : ''}
      ${state.tasks.map((t) => segmentHtml(t, d, lay)).join('')}
    </div>`;
  }).join('');
  const axis = Array.from({ length: 24 }, (_, h) => `<span class="tnum" style="top:${h * HOUR_PX}px">${h ? `${pad(h)}:00` : ''}</span>`).join('');

  const cal = $('#cal');
  const { scrollTop, scrollLeft } = cal;
  cal.innerHTML = `<div class="cal-grid"><div class="cal-head corner"></div>${heads}<div class="axis">${axis}</div>${cols}</div>`;
  if (firstRender) { cal.scrollTop = Math.max(0, (now.getHours() - 1.5) * HOUR_PX); firstRender = false; }
  else { cal.scrollTop = scrollTop; cal.scrollLeft = scrollLeft; }
}

/** Day column + snapped start minute under the pointer; `grab` = minutes between task start and pointer. */
export function slotAt(x, y, grab = 0, length = DEFAULT_MIN) {
  const col = $$('.col').find((c) => { const r = c.getBoundingClientRect(); return x >= r.left && x < r.right; });
  if (!col) return null;
  const r = col.getBoundingClientRect();
  if (y < r.top - 20 || y > r.bottom + 20) return null;
  const { snap } = state;
  let min = Math.round(((y - r.top) / PXM - grab) / snap) * snap;
  min = Math.max(0, Math.min(DAY_MIN - Math.min(snap, length), min));
  return { col, day: col.dataset.day, start_min: min };
}

/** Dashed preview of where a drop / move will land (null hides it). */
export function showGhost(slot, minutes, label) {
  let g = $('.ghost');
  if (!slot) { g?.remove(); return; }
  if (!g || g.parentElement !== slot.col) { g?.remove(); g = document.createElement('div'); g.className = 'ghost'; g.innerHTML = '<span></span>'; slot.col.appendChild(g); }
  g.style.top = `${slot.start_min * PXM}px`;
  g.style.height = `${Math.max(14, Math.min(minutes, DAY_MIN - slot.start_min) * PXM - 2)}px`;
  $('span', g).textContent = label;
}
