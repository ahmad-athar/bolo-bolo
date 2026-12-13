// The phone's own voices (Spanish, Arabic and English; they work offline once installed),
// and Chrome's speech recogniser for speaking practice (needs internet).
import { speakable } from './text.js';
import { Transcript } from './talk.js';

const ORDER = {
  es: ['es-MX', 'es-US', 'es-419', 'es-CO', 'es-AR', 'es-CL', 'es-PE'],
  ar: ['ar-SA', 'ar-XA', 'ar', 'ar-AE', 'ar-JO', 'ar-KW', 'ar-QA', 'ar-EG'],
  'en-GB': ['en-GB', 'en-IE', 'en-AU', 'en-NZ', 'en-US', 'en-CA', 'en-IN'],
  'en-US': ['en-US', 'en-CA', 'en-GB', 'en-AU', 'en-IE', 'en-NZ', 'en-IN'],
};
let english = 'en-GB'; // which English accent the app speaks with
let listenEnglish = 'en-IN'; // which English the recogniser expects
const voices = { es: null, ar: null, en: null };

function pickVoice(kind) {
  if (!('speechSynthesis' in window)) return null;
  const all = window.speechSynthesis.getVoices();
  const norm = l => (l || '').replace('_', '-');
  const order = kind === 'en' ? ORDER[english] : ORDER[kind];
  for (const lang of order) {
    const v = all.find(v => norm(v.lang) === lang);
    if (v) return v;
  }
  return all.find(v => norm(v.lang).startsWith(kind)) || null;
}

const refresh = () => { for (const k of Object.keys(voices)) voices[k] = pickVoice(k); };

export function initVoices() {
  if (!('speechSynthesis' in window)) return;
  refresh();
  window.speechSynthesis.addEventListener?.('voiceschanged', refresh);
}

export function setEnglish({ voice, listen } = {}) {
  if (ORDER[voice]) english = voice;
  if (listen) listenEnglish = listen;
  if ('speechSynthesis' in window) voices.en = pickVoice('en');
}
export const englishListenLang = () => listenEnglish;

export function voiceInfo(kind = 'es') {
  const name = { es: 'Spanish', ar: 'Arabic', en: 'English' }[kind];
  if (!('speechSynthesis' in window)) return { ok: false, label: 'This browser cannot read words aloud.' };
  voices[kind] ||= pickVoice(kind);
  const v = voices[kind];
  if (!v) return { ok: false, label: `No ${name} voice found on this device yet.` };
  return { ok: true, label: `${v.name} (${v.lang})` };
}

// Speaks a line. lang 'es' (default), 'ar' or 'en'. Resolves when it has finished.
export function speak(text, { rate = 0.85, pitch = 1, lang = 'es' } = {}) {
  return new Promise(resolve => {
    if (!('speechSynthesis' in window)) return resolve(false);
    const kind = voices[lang] !== undefined ? lang : 'es';
    const synth = window.speechSynthesis;
    voices[kind] ||= pickVoice(kind);
    const voice = voices[kind];
    const line = speakable(text);
    const u = new SpeechSynthesisUtterance(line);
    u.lang = voice?.lang || ({ en: english, ar: 'ar-SA', es: 'es-MX' }[kind]);
    if (voice) u.voice = voice;
    u.rate = rate;
    u.pitch = pitch;
    let done = false;
    const finish = ok => { if (!done) { done = true; resolve(ok); } };
    u.onend = () => finish(true);
    u.onerror = () => finish(false);
    synth.cancel();
    synth.speak(u);
    // In case the browser never says it has finished: allow about 90 ms per letter.
    setTimeout(() => finish(true), Math.max(6000, (line.length * 90) / rate));
  });
}

export function stopSpeaking() {
  try { window.speechSynthesis?.cancel(); } catch { /* not supported */ }
}

const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
export const canListen = () => !!Recognition && navigator.onLine !== false;

// Listens once. Resolves to { ok, heard: [..], error }.
export function listen({ lang = 'es-MX', timeoutMs = 7000 } = {}) {
  return new Promise(resolve => {
    if (!Recognition) return resolve({ ok: false, heard: [], error: 'unsupported' });
    const rec = new Recognition();
    rec.lang = lang;
    rec.interimResults = false;
    rec.maxAlternatives = 5;
    let done = false;
    const finish = r => { if (!done) { done = true; try { rec.abort(); } catch {} resolve(r); } };
    rec.onresult = e => {
      const heard = [];
      for (const result of e.results) for (const alt of result) heard.push(alt.transcript);
      finish({ ok: true, heard, error: null });
    };
    rec.onerror = e => finish({ ok: false, heard: [], error: e.error || 'error' });
    rec.onend = () => finish({ ok: false, heard: [], error: 'no-speech' });
    try { rec.start(); } catch { finish({ ok: false, heard: [], error: 'start-failed' }); }
    setTimeout(() => finish({ ok: false, heard: [], error: 'timeout' }), timeoutMs);
  });
}

const FATAL = new Set(['not-allowed', 'service-not-allowed', 'network', 'audio-capture', 'language-not-supported', 'unsupported', 'start-failed']);

// Listens for longer, for whole sentences and talks. Keeps going through short pauses and stops
// after `silenceMs` of quiet once the child has spoken, after `waitMs` if they never start,
// after `maxMs` in all, or when stop() is called.
// Returns { stop, done } where done resolves to { text, error, spokeMs }.
export function listenLong({ lang = listenEnglish, maxMs = 20000, silenceMs = 2500, waitMs = 9000, onUpdate } = {}) {
  const t = new Transcript();
  let resolveDone;
  const done = new Promise(r => { resolveDone = r; });
  if (!Recognition) {
    resolveDone({ text: '', error: 'unsupported', spokeMs: 0 });
    return { stop() {}, done };
  }
  const started = Date.now();
  let firstHeard = 0, lastHeard = 0, error = null, stopping = false, finished = false, rec = null, ticker = null, endWait = null;

  const finish = () => {
    if (finished) return;
    finished = true;
    clearInterval(ticker);
    clearTimeout(endWait);
    try { rec?.abort(); } catch {}
    t.endSession();
    const spokeMs = firstHeard ? Math.min(Date.now(), lastHeard + 1000) - firstHeard : 0;
    resolveDone({ text: t.text(), error, spokeMs });
  };

  const stop = () => {
    if (stopping || finished) return;
    stopping = true;
    try { rec?.stop(); } catch { finish(); }
    endWait = setTimeout(finish, 1500); // the last words arrive just after stopping
  };

  const begin = () => {
    if (stopping || finished) return;
    rec = new Recognition();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = e => {
      t.update(e.results);
      const now = Date.now();
      firstHeard ||= now;
      lastHeard = now;
      onUpdate?.(t.text());
    };
    rec.onerror = e => {
      if (FATAL.has(e.error)) { error = e.error; stopping = true; clearTimeout(endWait); endWait = setTimeout(finish, 800); }
    };
    rec.onend = () => {
      t.endSession();
      if (stopping || error) return finish();
      setTimeout(begin, 120); // Chrome stops after a pause; start listening again
    };
    try { rec.start(); } catch { error = 'start-failed'; finish(); }
  };

  ticker = setInterval(() => {
    const now = Date.now();
    if (now - started >= maxMs) return stop();
    if (lastHeard && now - lastHeard >= silenceMs) return stop();
    if (!firstHeard && now - started >= waitMs) return stop();
  }, 200);
  begin();
  return { stop, done };
}
