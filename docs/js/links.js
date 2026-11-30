// Links without fetching anything: a readable title, the site's icon and, for YouTube, the video thumbnail.

const MEETINGS = [
  [/(^|\.)zoom\.us$/, /^\/(j|my|w)\//, 'Zoom meeting'],
  [/^meet\.google\.com$/, /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}/, 'Google Meet'],
  [/^teams\.(microsoft|live)\.com$/, /meet/i, 'Teams meeting'],
  [/(^|\.)webex\.com$/, /./, 'Webex meeting'],
  [/^whereby\.com$/, /^\/./, 'Whereby meeting'],
];

export function youtubeId(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    if (host === 'youtu.be') return u.pathname.slice(1, 12) || null;
    if (host === 'youtube.com') return u.searchParams.get('v') || (u.pathname.match(/^\/(shorts|live|embed)\/([\w-]{6,})/) || [])[2] || null;
  } catch { /* not a URL */ }
  return null;
}

/** Thumbnail straight from YouTube's image host (a plain <img>, no API call). */
export const youtubeThumb = (url) => { const id = youtubeId(url); return id ? `https://i.ytimg.com/vi/${encodeURIComponent(id)}/mqdefault.jpg` : null; };

/** The site's own /favicon.ico (no third-party icon service). */
export function faviconUrl(url) {
  try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? `${u.origin}/favicon.ico` : null; } catch { return null; }
}

/** "NUt1fcnO9aQAELBgXq3Kr", "e2dd81ea 4b1c", "123456": IDs, not words. */
export function looksRandom(text) {
  const tokens = String(text || '').trim().split(/[\s_\-+.]+/).filter(Boolean);
  if (!tokens.length) return true;
  const random = (w) => /^\d{3,}$/.test(w)                       // numbers
    || (/\d/.test(w) && /\p{L}/u.test(w) && w.length >= 5)      // letters mixed with digits
    || /^[0-9a-f]{8,}$/i.test(w)                                // hex
    || (w.length >= 12 && !/[aeiouy]{1}[^aeiouy]{0,4}[aeiouy]/i.test(w)) // long, no word-like vowel rhythm
    || (w.length >= 8 && (w.match(/[a-z][A-Z]|[A-Z][a-z]/g) || []).length >= 4); // case soup
  return tokens.filter(random).length * 2 > tokens.length;
}

/** "www.docs.google.com" -> "docs.google.com" */
export const hostLabel = (url) => { try { return new URL(url).hostname.replace(/^(www|m)\./i, ''); } catch { return url; } };

function titleFromPath(u) {
  const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
  const slug = last.replace(/\.(html?|php|aspx?)$/i, '').replace(/^\d+-?/, '').replace(/[-_+]+/g, ' ').trim();
  const generic = /^(edit|view|preview|open|share|index|home|main|default|show|details?|download|watch|read|status|post|item|page|p|d|s|u)$/i;
  return slug && !generic.test(slug) && !looksRandom(slug) ? slug[0].toUpperCase() + slug.slice(1) : hostLabel(u.href);
}

/** Older tasks were titled with the raw end of their URL; give those the domain instead (hand-written titles stay). */
export function tidyLinkTitle(t) {
  if (!t.url || !looksRandom(t.title)) return t.title;
  const path = (() => { try { return decodeURIComponent(new URL(t.url).pathname + new URL(t.url).search); } catch { return ''; } })();
  const bare = (x) => x.toLowerCase().replace(/[^\p{L}\d]/gu, '');
  return bare(t.title) && bare(path).includes(bare(t.title).replace(/^\d+/, '')) ? hostLabel(t.url) : t.title;
}

/** Best title for a link: the link text the page gave us, a known service name, or the URL's last path part. */
export function linkTitle(url, label) {
  label = String(label || '').replace(/\s+/g, ' ').trim();
  const useful = label.length > 1 && label !== url && !/^https?:\/\//i.test(label);
  let u;
  try { u = new URL(url); } catch { return useful ? label : url; }
  const host = u.hostname.toLowerCase();
  const meeting = MEETINGS.find(([h, p]) => h.test(host) && p.test(u.pathname));
  if (useful && !looksRandom(label) && !(meeting && /^(join|click|here|link|dołącz)/i.test(label))) return label.slice(0, 300);
  if (meeting) return meeting[2];
  if (youtubeId(url)) return 'YouTube video';
  return titleFromPath(u);
}
