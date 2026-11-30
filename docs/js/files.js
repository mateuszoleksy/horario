// Turning dropped / pasted things into tasks: .3mf projects, pictures, text and links. All read in the browser.
import { DEFAULT_MIN, cleanColor, endOf, snack, snapUp } from './util.js';
import { addTask } from './store.js';

const THUMB_PX = 320; // pictures are shrunk to this before they are stored

/** Shrink a picture so storage stays small (WebP where supported). */
async function shrink(blob) {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, THUMB_PX / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return new Promise((r) => c.toBlob((b) => r(b || blob), 'image/webp', 0.85));
}

const decodeEntities = (s) => new DOMParser().parseFromString(s, 'text/html').documentElement.textContent;

/** Essentials of a Bambu Studio / Orca .3mf: name, print time, main filament, plate thumbnail. */
async function parse3mf(file) {
  const wanted = ['Metadata/slice_info.config', 'Metadata/plate_1.png', 'Metadata/thumbnail.png'];
  let zip;
  try {
    zip = fflate.unzipSync(new Uint8Array(await file.arrayBuffer()), {
      // 3dmodel.model holds the mesh and can be huge; only its head (Title) is needed
      filter: (f) => wanted.includes(f.name) || (f.name === '3D/3dmodel.model' && f.originalSize < 30e6),
    });
  } catch { throw new Error('Not a valid .3mf file'); }
  const text = (u8) => new TextDecoder().decode(u8);

  let title = null;
  if (zip['3D/3dmodel.model']) {
    const m = text(zip['3D/3dmodel.model'].subarray(0, 256 * 1024)).match(/<metadata\s+name="Title"\s*>([^<]+)<\/metadata>/);
    if (m && m[1].trim()) title = decodeEntities(m[1].trim());
  }
  title ||= file.name.replace(/(\.gcode)?\.3mf$/i, '').replace(/_+/g, ' ').trim() || 'Model';

  let minutes = 0;
  const usage = new Map(); // "type|#color" -> grams, all plates together
  if (zip['Metadata/slice_info.config']) {
    const xml = new DOMParser().parseFromString(text(zip['Metadata/slice_info.config']), 'application/xml');
    if (xml.querySelector('parsererror')) throw new Error('Corrupt slice_info.config');
    for (const plate of xml.getElementsByTagName('plate')) {
      for (const el of plate.children) {
        if (el.tagName === 'metadata' && el.getAttribute('key') === 'prediction') minutes += Math.round(Number(el.getAttribute('value')) / 60 || 0);
        if (el.tagName === 'filament') {
          const key = `${(el.getAttribute('type') || '').trim()}|${cleanColor(el.getAttribute('color')) || ''}`;
          usage.set(key, (usage.get(key) || 0) + (Number(el.getAttribute('used_g')) || 0));
        }
      }
    }
  }
  const [main] = [...usage].sort((a, b) => b[1] - a[1]);
  const [material, color] = main ? main[0].split('|').map((v) => v || null) : [null, null];
  const png = ['Metadata/plate_1.png', 'Metadata/thumbnail.png'].map((n) => zip[n]).find((d) => d && d[0] === 0x89 && d[1] === 0x50);
  return { title, minutes, material, color, png };
}

/** Several dropped files are queued one after another from the drop slot. */
async function createFromFiles(files, slot) {
  let at = slot;
  for (const file of files) {
    try {
      let fields;
      if (/\.3mf$/i.test(file.name)) {
        const info = await parse3mf(file);
        fields = {
          title: info.title, minutes: info.minutes || DEFAULT_MIN, material: info.material, color: info.color,
          image: info.png ? await shrink(new Blob([info.png], { type: 'image/png' })) : null,
        };
      } else {
        const image = await shrink(file).catch(() => { throw new Error('Supported files: .3mf, PNG, JPG, GIF, WebP'); });
        fields = { title: file.name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_+/g, ' '), image };
      }
      const t = addTask({ ...fields, day: at.day, start_min: at.start_min });
      snack(`Added “${t.title}”`);
      at = snapUp(endOf(t));
    } catch (e) { snack(`${file.name}: ${e.message}`); }
  }
}

function titleFromUrl(url) {
  try {
    const u = new URL(url);
    const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
    const slug = last.replace(/^\d+-?/, '').replace(/[-_]+/g, ' ').trim();
    return slug ? slug[0].toUpperCase() + slug.slice(1) : u.hostname.replace(/^www\./, '');
  } catch { return url; }
}

function createFromText(text, slot) {
  text = (text || '').trim();
  if (!text) return;
  const first = text.split(/\r?\n/)[0].trim();
  const isUrl = /^https?:\/\/\S+$/i.test(first);
  addTask({ day: slot.day, start_min: slot.start_min, ...(isUrl ? { title: titleFromUrl(first), url: first } : { title: text.replace(/\s+/g, ' ') }) });
}

/** A DataTransfer from a drop or a paste: files win, otherwise the first link or the text. */
export function createFromTransfer(dt, slot) {
  const files = [...(dt.files || [])];
  if (files.length) return createFromFiles(files, slot);
  const uri = (dt.getData('text/uri-list') || '').split('\n').find((l) => l && !l.startsWith('#'));
  return createFromText(uri || dt.getData('text/plain'), slot);
}
