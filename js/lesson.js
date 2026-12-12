// Builds one session: new words first (taught before tested), then practice that mixes
// the new words with reviews, then a recall round for the new words.
// Without a unit it's the daily lesson across the course. With a unit it covers only that
// unit, so any unit can be started, or redone, at any time and in any order.
import { isDue, isLearned } from './srs.js';
import { canType } from './text.js';

export const SETTINGS = {
  young: { newPerDay: 3, maxReviews: 8, choices: 3 },
  older: { newPerDay: 5, maxReviews: 10, choices: 4 },
};

// The 6-year-old's course: only words marked for both kids, and only ones with a picture.
export function poolFor(content, mode) {
  return content.words.filter(w => (mode === 'young' ? w.forYoung && !!w.pic : true));
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Wrong options: different on the field being tested, preferring the same unit.
function distractors(word, pool, field, count, rng) {
  const used = new Set([word[field]]);
  const near = shuffle(pool.filter(w => w.unit === word.unit), rng);
  const far = shuffle(pool.filter(w => w.unit < word.unit), rng);
  const other = shuffle(pool.filter(w => w.unit > word.unit), rng);
  const out = [];
  for (const w of [...near, ...far, ...other]) {
    if (out.length >= count) break;
    if (w.id === word.id || !w[field] || used.has(w[field])) continue;
    used.add(w[field]);
    out.push(w.id);
  }
  return out;
}

export function buildSession({ content, profile, progress, now = Date.now(), rng = Math.random, unit = null }) {
  const mode = profile.mode === 'young' ? 'young' : 'older';
  const cfg = SETTINGS[mode];
  const pool = poolFor(content, mode);
  const card = id => progress[id];
  const unitNo = Number(unit) || null;
  const scope = unitNo ? pool.filter(w => w.unit === unitNo) : pool;

  const dueAll = scope.filter(w => isDue(card(w.id), now)).sort((a, b) => card(a.id).due - card(b.id).due);
  const due = dueAll.slice(0, cfg.maxReviews);
  // If a lot of reviews have piled up (after a break), catch up before adding new words.
  const nNew = dueAll.length > cfg.maxReviews * 1.5 ? 0 : cfg.newPerDay;
  const fresh = scope.filter(w => !card(w.id)?.introduced).slice(0, nNew);
  // Redoing a unit: top up with words already learned there, weakest first, even if not due yet.
  const extra = unitNo
    ? scope
        .filter(w => isLearned(card(w.id)) && !isDue(card(w.id), now))
        .sort((a, b) => card(a.id).box - card(b.id).box || card(a.id).due - card(b.id).due)
        .slice(0, Math.max(0, cfg.maxReviews - due.length))
    : [];

  const make = (kind, w, extra = {}) => {
    const s = { kind, id: w.id, graded: kind !== 'intro' && kind !== 'say', retry: false, ...extra };
    const n = extra.choices || cfg.choices;
    if (kind === 'listenPick') s.options = shuffle([w.id, ...distractors(w, pool, 'pic', n - 1, rng)], rng);
    if (kind === 'listenMeaning') s.options = shuffle([w.id, ...distractors(w, pool, 'en', n - 1, rng)], rng);
    if (kind === 'chooseSpanish') s.options = shuffle([w.id, ...distractors(w, pool, 'es', n - 1, rng)], rng);
    return s;
  };

  const recognise = w => (mode === 'young' ? make('listenPick', w) : make(rng() < 0.5 ? 'listenMeaning' : 'chooseSpanish', w));
  const recall = w => {
    if (mode === 'young') return make('listenPick', w, { choices: 4 });
    return canType(w.es) ? make('type', w) : make('chooseSpanish', w);
  };

  const steps = fresh.map(w => make('intro', w));
  const practice = [
    ...fresh.map(recognise),
    ...[...due, ...extra].map(w => ((card(w.id).box || 1) <= 2 ? recognise(w) : recall(w))),
  ];
  steps.push(...shuffle(practice, rng));
  for (const w of fresh) {
    if (mode === 'older') steps.push(recall(w));
    steps.push(make('say', w));
  }
  return steps;
}
