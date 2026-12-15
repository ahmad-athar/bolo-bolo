// Arabic helpers: English letters from fully vowelled Arabic (كِتَاب -> kitaab), and comparing Arabic answers.
//
// The English letters follow how a Pakistani child would read Roman Urdu: long vowels are aa, ee, oo,
// ʿ marks the letter ع, and ' marks a hamza in the middle of a word. Words are read as said at a pause
// (no case ending on the last word), and "al-" joins the word before it when Arabic runs them together
// (فِي الْبَيْت -> fil-bayt).

const FATHA = 'َ', DAMMA = 'ُ', KASRA = 'ِ';
const VOWEL = { 'َ': 'a', 'ُ': 'u', 'ِ': 'i', 'ً': 'an', 'ٌ': 'un', 'ٍ': 'in' };
const SHADDA = 'ّ', SUKUN = 'ْ', DAGGER = 'ٰ';
const MARKS = /[ً-ٰٟ]/;

const SOUND = {
  'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'j', 'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'dh', 'ر': 'r', 'ز': 'z',
  'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': 'ʿ', 'غ': 'gh', 'ف': 'f', 'ق': 'q',
  'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'و': 'w', 'ي': 'y',
  'ء': "'", 'أ': "'", 'إ': "'", 'ؤ': "'", 'ئ': "'",
};
const SUN = new Set([...'تثدذرزسشصضطظلن']);
const ALIF = new Set(['ا', 'ٱ']);
const PREFIX = new Set([...'وفبك']);
const PUNCT = { '،': ',', '؟': '?', '؛': ';' };

// One word -> letters with their marks: [{ c, v, sh, suk, dag }]
function letters(word) {
  const out = [];
  for (const ch of word) {
    if (ch === 'ـ') continue; // tatweel
    if (MARKS.test(ch)) {
      const L = out[out.length - 1];
      if (!L) continue;
      if (VOWEL[ch]) L.v = VOWEL[ch];
      else if (ch === SHADDA) L.sh = true;
      else if (ch === SUKUN) L.suk = true;
      else if (ch === DAGGER) L.dag = true;
      continue;
    }
    out.push({ c: ch, v: null, sh: false, suk: false, dag: false });
  }
  return out;
}

const bare = L => L && !L.v && !L.sh && !L.dag;
const isArabicLetter = c => /[ء-يٱ]/.test(c);
const shorten = s => s.replace(/(aa|ee|oo)$/, m => m[0] === 'e' ? 'i' : m[0] === 'o' ? 'u' : 'a');

// The English letters for one word. `joined` is true when the word runs on from a word ending in a vowel.
function wordLetters(word, joined, problems) {
  const plain = word.replace(/[ً-ٰٟـ]/g, '');
  if (plain === 'الله' || plain === 'ٱلله') return { text: joined ? 'llah' : 'Allah', join: joined };
  if (plain === 'لله') return { text: 'lillah', join: false };
  const L = letters(word);
  let out = '';
  let i = 0;
  let join = false;
  const article = k => { // L[k] is the lam of "al-"
    if (L[k].v) return 'l-' + L[k].v; // الِاثْنَيْن -> al-ithnayn
    const sun = L[k + 1] && SUN.has(L[k + 1].c);
    const s = sun ? (SOUND[L[k + 1].c] + '-') : 'l-';
    if (sun) L[k + 1].sh = false; // the doubling is already in "ash-"
    return s;
  };
  // A lam with no vowel after the alif, or with one when another alif follows (الِاسْم).
  const isArticle = k => L[k]?.c === 'ل' && L.length > k + 1 && (!L[k].v || (L[k].v === 'i' && ALIF.has(L[k + 1].c)));

  let afterArticle = -1; // where the word starts after "al-"
  if (L.length > 2 && ALIF.has(L[0].c) && !L[0].v && isArticle(1)) {
    // al-: "al-bayt", or "l-bayt" joined to the word before
    const a = article(1);
    out = joined ? a : 'a' + a;
    join = joined;
    i = 2;
    afterArticle = 2;
  } else if (L.length > 1 && ALIF.has(L[0].c)) {
    // A word starting with a plain alif (اِسْم): its vowel is dropped after a word ending in a vowel.
    if (joined) { join = true; } else out = { a: 'a', u: 'u', i: 'i' }[L[0].v] || 'i';
    i = 1;
  } else if (L.length > 3 && L[0].c === 'ل' && L[0].v === 'i' && isArticle(1)) {
    // li + al- drops the alif: لِلسُّحُور -> "lis-suhoor", لِلْفُقَرَاء -> "lil-fuqaraa'"
    out = 'li' + article(1);
    i = 2;
    afterArticle = 2;
  } else if (L.length > 3 && PREFIX.has(L[0].c) && L[0].v && ALIF.has(L[1].c) && bare(L[1]) && isArticle(2)) {
    // wa + al- -> "wal-", bi + al- -> "bil-"
    out = SOUND[L[0].c] + L[0].v + article(2);
    i = 3;
    afterArticle = 3;
  }

  for (; i < L.length; i++) {
    const u = L[i];
    const nx = L[i + 1];
    const last = i === L.length - 1;
    if (!isArabicLetter(u.c)) { out += u.c; continue; }
    if (ALIF.has(u.c)) { if (u.v) out += u.v; continue; } // stray alif: silent
    if (u.c === 'آ') { out += (out && i !== afterArticle ? "'" : '') + 'aa'; continue; }
    if (u.c === 'ى') { out += 'a'; continue; }
    if (u.c === 'ة') {
      if (u.v) out += 't' + u.v;
      else if (/aa$/.test(out)) out += 'h';
      continue;
    }
    let s = SOUND[u.c] ?? '';
    if (/[أإ]/.test(u.c) && (i === 0 || i === afterArticle)) s = ''; // a hamza at the start is just its vowel: al-arbiʿaa'
    if (u.sh) s += s;
    out += s;
    const v = u.v;
    if (v === 'a') {
      if (nx && ALIF.has(nx.c) && bare(nx)) { out += 'aa'; i++; }
      else if (nx && nx.c === 'ى') { out += i + 1 === L.length - 1 ? 'a' : 'aa'; i++; }
      else if (nx && nx.c === 'ي' && bare(nx) && !nx.v) { out += 'ay'; i++; }
      else if (nx && nx.c === 'و' && bare(nx) && !nx.v) { out += 'aw'; i++; }
      else out += u.dag ? 'aa' : 'a';
    } else if (v === 'i') {
      if (nx && nx.c === 'ي' && bare(nx)) { out += 'ee'; i++; } else out += 'i';
    } else if (v === 'u') {
      if (nx && nx.c === 'و' && bare(nx)) {
        out += 'oo'; i++;
        if (L[i + 1] && ALIF.has(L[i + 1].c) && i + 1 === L.length - 1) i++; // كَتَبُوا: silent alif
      } else out += 'u';
    } else if (v) {
      out += v; // an, in, un
      if (v === 'an' && nx && (ALIF.has(nx.c) || nx.c === 'ى') && bare(nx)) i++;
    } else if (u.dag) {
      out += 'aa';
    } else if (!last && !u.suk && problems && !(nx && /[اوي]/.test(nx.c))) {
      problems.push(`no vowel mark on ${u.c} in ${word}`);
    }
  }
  // A long vowel written with alif at the end of a longer word is said short: أَنَا -> ana, هٰذَا -> haadha
  // (but لَا stays laa).
  if (/aa$/.test(out) && /[اى]$/.test(plain) && out.length > 3) out = out.slice(0, -1);
  return { text: out, join };
}

// English letters for an Arabic word or sentence. A sentence starts with a capital letter.
// Pass an array as `problems` to collect missing vowel marks.
export function transliterate(text, problems = null, { sentence = false } = {}) {
  const parts = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  const words = [];
  let prevVowel = false;
  for (const raw of parts) {
    const lead = raw.match(/^[^ء-يٱ]*/)[0];
    const trail = raw.match(/[^ء-ْٰٱ]*$/)[0];
    const core = raw.slice(lead.length, raw.length - trail.length);
    const tail = [...trail].map(c => PUNCT[c] ?? c).join('');
    if (!core) { words.push({ text: [...raw].map(c => PUNCT[c] ?? c).join(''), join: false }); prevVowel = false; continue; }
    const w = wordLetters(core, prevVowel && !lead, problems);
    if (w.join && words.length) {
      const prev = words[words.length - 1];
      prev.text = shorten(prev.text) + w.text + tail;
    } else {
      words.push({ text: [...lead].map(c => PUNCT[c] ?? c).join('') + w.text + tail });
    }
    prevVowel = !tail && /[aeiou]$/.test(w.text);
  }
  let s = words.map(w => w.text).join(' ');
  // Capital letters to start each sentence.
  if (sentence) s = s.replace(/(^|[.!?…]\s+)([^a-z]*)([a-z])/g, (_, a, b, c) => a + b + c.toUpperCase());
  return s;
}

// Plain Arabic letters for comparing answers: no vowel marks, one kind of alif, and Urdu keyboard letters
// turned into their Arabic twins. `strict` keeps hamza and ة so spelling slips can be pointed out.
export function normAr(s, { strict = false } = {}) {
  let t = String(s ?? '')
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/ک/g, 'ك').replace(/[یےى]/g, 'ي').replace(/[ہھ]/g, 'ه').replace(/ۃ/g, 'ة')
    .replace(/[،؟؛!?.,:;"“”«»…—–\-()]/g, ' ');
  if (!strict) t = t.replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');
  return t.replace(/\s+/g, ' ').trim();
}

export const hasArabic = s => /[؀-ۿ]/.test(String(s ?? ''));
