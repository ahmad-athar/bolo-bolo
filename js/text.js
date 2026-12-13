// Text helpers: escaping, comparing answers, and preparing words for the voice.
// Spanish compares without accents; Arabic compares without vowel marks (see arabic.js).
import { normAr } from './arabic.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Lower case, no accents, no punctuation. "¡Hola, mamá!" -> "hola mama"
export function norm(s) {
  return String(s ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[¿?¡!.,;:"“”«»…—–\-()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Same, but keeps accents and ñ, for spotting accent slips.
function normKeepAccents(s) {
  return String(s ?? '').toLowerCase().replace(/[¿?¡!.,;:"“”«»…—–\-()]/g, ' ').replace(/\s+/g, ' ').trim();
}

const ARTICLE = /^(el|la|los|las) /;

const AR_ARTICLE = /^ال/;

// Checks a typed answer. Returns { ok, note }.
export function checkTyped(typed, target, lang = 'es') {
  if (lang === 'ar') return checkTypedArabic(typed, target);
  const t = norm(typed);
  const g = norm(target);
  if (!t) return { ok: false, note: '' };
  if (t === g) {
    if (normKeepAccents(typed) === normKeepAccents(target)) return { ok: true, note: '' };
    return { ok: true, note: `Watch the accents: ${target}` };
  }
  if (ARTICLE.test(g) && t === g.replace(ARTICLE, '')) {
    return { ok: true, note: `Don't forget the little word: ${target}` };
  }
  return { ok: false, note: '' };
}

// Arabic: vowel marks are never needed. Hamza and ة slips still count, with a note.
function checkTypedArabic(typed, target) {
  const t = normAr(typed);
  const g = normAr(target);
  if (!t) return { ok: false, note: '' };
  if (t === g) {
    if (normAr(typed, { strict: true }) === normAr(target, { strict: true })) return { ok: true, note: '' };
    return { ok: true, note: `Watch the spelling: ${target}` };
  }
  if (AR_ARTICLE.test(g) && t === g.replace(AR_ARTICLE, '')) return { ok: true, note: `Don't forget ال: ${target}` };
  return { ok: false, note: '' };
}

// How alike two strings are, from 0 to 1.
export function similarity(a, b) {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return 1 - prev[n] / Math.max(m, n);
}

// Checks what the speech recogniser heard against the target. Lenient, because
// recognisers are trained mostly on adult voices.
export function checkSpoken(alternatives, target, lang = 'es') {
  const n = lang === 'ar' ? normAr : norm;
  const article = lang === 'ar' ? /^ال/ : ARTICLE;
  const parts = speakable(target).split(/[,،]/).map(n).filter(Boolean);
  const targets = [n(speakable(target)), ...parts];
  for (const alt of alternatives) {
    const a = n(alt);
    if (!a) continue;
    for (const g of targets) {
      const gNoArt = g.replace(article, '');
      if (a === g || a.includes(gNoArt) || similarity(a, g) >= 0.6 || similarity(a, gNoArt) >= 0.6) return true;
    }
  }
  return false;
}

// What the voice should read out: "es un… / es una…" -> "es un, es una"
export function speakable(es) {
  return String(es ?? '').replace(/\s*\/\s*/g, ', ').replace(/…/g, '').replace(/—/g, '').replace(/\s+/g, ' ').trim();
}

// Words that can sensibly be typed as an answer.
export function canType(word, lang = 'es') {
  if (word.includes('/') || word.includes('…')) return false;
  if (lang === 'ar') return normAr(word).length <= 14;
  return word.length <= 24;
}
