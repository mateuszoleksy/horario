// Voice input: the microphone button in the top bar. Uses the browser's own speech recognition (Web Speech API):
// Chrome / Edge send the audio to Google, Safari to Apple. Firefox has none – the button stays hidden there.
import { $, DEFAULT_MIN, nextSlot, snack, storageGet, storageSet } from './util.js';
import { describeWhen, parseWhen } from './when.js';
import { createFromVoice } from './files.js';

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const LANGS = { 'pl-PL': 'PL', 'en-US': 'EN' };
const ERRORS = {
  'not-allowed': 'Microphone access is blocked – allow it in the browser’s site settings',
  'service-not-allowed': 'Speech recognition is turned off in this browser',
  'audio-capture': 'No microphone found',
  'no-speech': 'Didn’t hear anything – try again',
  network: 'The speech service can’t be reached – are you offline?',
  'language-not-supported': 'This browser can’t recognise that language',
};

let rec = null, heard = '', failed = false;

function lang() {
  const saved = storageGet('voiceLang');
  if (saved in LANGS) return saved;
  return (navigator.languages || [navigator.language]).some((l) => /^pl/i.test(l)) ? 'pl-PL' : 'en-US';
}

function showPill(text, idle) {
  const pill = $('#voice-pill');
  pill.style.top = `${$('.topbar').getBoundingClientRect().bottom + 8}px`;
  pill.hidden = false;
  $('.vp-text', pill).textContent = text;
  $('.vp-text', pill).classList.toggle('idle', idle);
  const w = idle ? null : parseWhen(text, nextSlot(), { roll: true });
  $('.vp-when', pill).textContent = w ? `→ ${describeWhen(w, DEFAULT_MIN)}` : '';
  $('.vp-lang', pill).textContent = LANGS[lang()];
}
const hidePill = () => { $('#voice-pill').hidden = true; };

function start() {
  if (!storageGet('voiceOk')) {
    const ok = confirm('Voice input uses your browser’s speech service: Chrome and Edge send the audio to Google, Safari to Apple. Your plan itself never leaves this device.\n\nUse the microphone?');
    if (!ok) return;
    storageSet('voiceOk', '1');
  }
  heard = ''; failed = false;
  const r = rec = new Recognition();
  rec.lang = lang();
  rec.interimResults = true;
  rec.continuous = false; // one sentence = one task; it stops by itself after a pause
  rec.onresult = (e) => {
    if (rec !== r) return; // a recogniser that was replaced (language switch) may still report
    heard = [...e.results].map((r) => r[0].transcript).join('');
    showPill(heard, false);
  };
  rec.onerror = (e) => {
    if (rec !== r) return;
    failed = true;
    if (e.error !== 'aborted') snack(ERRORS[e.error] || `Voice input failed (${e.error})`);
  };
  rec.onend = () => {
    if (rec !== r) return;
    $('#voice').classList.remove('on');
    $('#voice').setAttribute('aria-pressed', 'false');
    hidePill();
    if (!failed && heard.trim()) createFromVoice(heard);
    rec = null;
  };
  try { rec.start(); } catch { rec = null; return snack('Voice input is busy – try again'); }
  $('#voice').classList.add('on');
  $('#voice').setAttribute('aria-pressed', 'true');
  showPill(rec.lang.startsWith('pl') ? 'Mów… np. „jutro o piętnastej dentysta”' : 'Speak… e.g. “tomorrow at 3pm dentist”', true);
}

/** Stop listening; `keep` = still turn what was heard into a task. */
function stop(keep) {
  if (!rec) return;
  if (!keep) { failed = true; rec.abort(); } else rec.stop();
}

export function bindVoice() {
  if (!Recognition) return; // button stays hidden
  const btn = $('#voice');
  btn.hidden = false;
  btn.addEventListener('click', () => (rec ? stop(true) : start()));
  // PL / EN switch inside the pill; restarts listening in the other language
  $('#voice-pill .vp-lang').addEventListener('click', () => {
    storageSet('voiceLang', lang() === 'pl-PL' ? 'en-US' : 'pl-PL');
    if (rec) { const old = rec; rec = null; old.abort(); start(); }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && rec) stop(false); });
}
