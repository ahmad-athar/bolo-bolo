// The phone's own Spanish voice (works offline once the voice is installed),
// and Chrome's speech recogniser for speaking practice (needs internet).
import { speakable } from './text.js';

const PREFERRED = ['es-MX', 'es-US', 'es-419', 'es-CO', 'es-AR', 'es-CL', 'es-PE'];
let voice = null;

function pickVoice() {
  if (!('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const norm = l => (l || '').replace('_', '-');
  for (const lang of PREFERRED) {
    const v = voices.find(v => norm(v.lang) === lang);
    if (v) return v;
  }
  return voices.find(v => norm(v.lang).startsWith('es')) || null;
}

export function initVoices() {
  if (!('speechSynthesis' in window)) return;
  voice = pickVoice();
  window.speechSynthesis.addEventListener?.('voiceschanged', () => { voice = pickVoice(); });
}

export function voiceInfo() {
  if (!('speechSynthesis' in window)) return { ok: false, label: 'This browser cannot read words aloud.' };
  voice ||= pickVoice();
  if (!voice) return { ok: false, label: 'No Spanish voice found on this device yet.' };
  return { ok: true, label: `${voice.name} (${voice.lang})` };
}

export function speak(text, { rate = 0.85, pitch = 1 } = {}) {
  return new Promise(resolve => {
    if (!('speechSynthesis' in window)) return resolve(false);
    const synth = window.speechSynthesis;
    voice ||= pickVoice();
    const u = new SpeechSynthesisUtterance(speakable(text));
    u.lang = voice?.lang || 'es-MX';
    if (voice) u.voice = voice;
    u.rate = rate;
    u.pitch = pitch;
    let done = false;
    const finish = ok => { if (!done) { done = true; resolve(ok); } };
    u.onend = () => finish(true);
    u.onerror = () => finish(false);
    synth.cancel();
    synth.speak(u);
    setTimeout(() => finish(true), 6000);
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
