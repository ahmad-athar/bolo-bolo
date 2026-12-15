// The Arabic course: content, vowel marks, English letters, answer checks, the Unit 1 story and lessons.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildContent } from '../js/content.js';
import { COURSES } from '../js/courses.js';
import { transliterate, normAr } from '../js/arabic.js';
import { checkTyped, checkSpoken } from '../js/text.js';
import { buildSession, poolFor } from '../js/lesson.js';
import { courseLog, finishDay, currentStreak } from '../js/store.js';
import { dayKey } from '../js/srs.js';

const read = f => readFileSync(new URL(`../content/${f}`, import.meta.url), 'utf8');
const ar = buildContent(read('arabic-words.csv'), read('arabic-units.csv'), read('arabic-stories.csv'), COURSES.ar);
const es = buildContent(read('spanish-words.csv'), read('spanish-units.csv'), read('spanish-stories.csv'), COURSES.es);

test('the Arabic course loads: 18 units, words with three examples each', () => {
  assert.equal(ar.units.length, 18);
  assert.ok(ar.words.length >= 400, `${ar.words.length} words`);
  for (let n = 1; n <= 18; n++) assert.ok(ar.words.filter(w => w.unit === n).length >= 15, `unit ${n} has words`);
  assert.ok(ar.words.every(w => w.examples.every(e => !/\|\s*$/.test(e.en))), 'no stray | after an English example');
  for (const w of ar.words) {
    assert.equal(w.examples.length, 3, w.target);
    assert.ok(w.examples.every(e => e.target && e.en && e.tr), w.target);
    assert.ok(w.tr, `English letters for ${w.target}`);
  }
  for (const u of ar.units) assert.ok(u.theme && u.canDo, `unit ${u.n}`);
});

test('every Arabic word and example has its vowel marks', () => {
  const missing = [];
  for (const w of ar.words) for (const t of [w.target, ...w.examples.map(e => e.target)]) {
    const p = [];
    transliterate(t, p);
    if (p.length) missing.push(`${w.id}: ${p.join('; ')}`);
  }
  for (const st of ar.stories.values()) for (const l of st.pages.flatMap(p => p.lines)) {
    const p = [];
    transliterate(l.target, p);
    if (p.length) missing.push(`story: ${p.join('; ')}`);
  }
  assert.deepEqual(missing, []);
});

test('Arabic and Spanish word IDs never clash, so progress stays separate', () => {
  const esIds = new Set(es.words.map(w => w.id));
  assert.ok(ar.words.every(w => w.id.startsWith('AR-') && !esIds.has(w.id)));
  assert.equal(new Set(ar.words.map(w => w.id)).size, ar.words.length);
});

test("the 6-year-old's Arabic pictures are all different", () => {
  const young = poolFor(ar, 'young');
  assert.ok(young.length >= 200);
  const pics = young.map(w => w.pic);
  const dup = pics.filter((p, i) => pics.indexOf(p) !== i);
  assert.deepEqual(dup, []);
});

test('English letters read like Roman Urdu', () => {
  const cases = {
    'كِتَاب': 'kitaab', 'مَرْحَبًا': 'marhaban', 'شُكْرًا': 'shukran', 'السَّلَامُ عَلَيْكُم': 'as-salaamu ʿalaykum',
    'فِي الْبَيْت': 'fil-bayt', 'مَا اسْمُك؟': 'masmuk?', 'أَنَا': 'ana', 'لَا': 'laa', 'الْحَمْدُ لِلّٰه': 'al-hamdu lillah',
    'إِلَى اللِّقَاء': 'ilal-liqaa\'', 'الِاثْنَيْن': 'al-ithnayn', 'لِلسُّحُور': 'lis-suhoor', 'لِلْفُقَرَاء': 'lil-fuqaraa\'', 'أُمّ': 'umm', 'عِيدُ مِيلَاد': 'ʿeedu meelaad', 'هٰذَا': 'haadha',
  };
  for (const [a, want] of Object.entries(cases)) assert.equal(transliterate(a), want, a);
  assert.equal(transliterate('مَرْحَبًا! أَنَا تِيتُو.', null, { sentence: true }), 'Marhaban! Ana teetoo.');
});

test('typed Arabic answers: no vowel marks needed, Urdu keyboard letters accepted', () => {
  assert.ok(checkTyped('كتاب', 'كِتَاب', 'ar').ok);
  assert.ok(checkTyped('مدرسہ', 'مَدْرَسَة', 'ar').ok, 'Urdu ہ for ة');
  assert.ok(checkTyped('کرسی', 'كُرْسِي', 'ar').ok, 'Urdu ک and ی');
  const hamza = checkTyped('اسد', 'أَسَد', 'ar');
  assert.ok(hamza.ok);
  assert.match(hamza.note, /spelling/);
  const article = checkTyped('يوم', 'الْيَوْم', 'ar');
  assert.ok(article.ok);
  assert.match(article.note, /ال/);
  assert.equal(checkTyped('قلم', 'كِتَاب', 'ar').ok, false);
  assert.equal(normAr('أَهْلًا وَسَهْلًا!'), 'اهلا وسهلا');
});

test('spoken Arabic answers are checked without vowel marks', () => {
  assert.ok(checkSpoken(['كتاب'], 'كِتَاب', 'ar'));
  assert.ok(checkSpoken(['السلام عليكم'], 'السَّلَامُ عَلَيْكُم', 'ar'));
  assert.ok(checkSpoken(['صديقه'], 'صَدِيق / صَدِيقَة', 'ar'));
  assert.equal(checkSpoken(['قطة'], 'كِتَاب', 'ar'), false);
});

test('the Arabic Unit 1 story only uses words from Unit 1, plus names', () => {
  const tokens = s => normAr(s).split(' ').filter(Boolean).map(t => t.replace(/^و(?=.{2,})/, ''));
  const known = new Set(['يا', 'لولا', 'تيتو', 'اوه']);
  for (const w of ar.words.filter(w => w.unit === 1)) for (const s of [w.target, ...w.examples.map(e => e.target)]) tokens(s).forEach(t => known.add(t));
  const st = ar.stories.get(1);
  assert.ok(st.pages.length >= 8 && st.questions.length === 5);
  const unknown = st.pages.flatMap(p => p.lines.flatMap(l => tokens(l.target))).filter(t => !known.has(t));
  assert.deepEqual([...new Set(unknown)], []);
  for (const q of st.questions) assert.ok(q.options.includes(q.answer));
});

test('Arabic lessons work for both children', () => {
  for (const mode of ['young', 'older']) {
    const steps = buildSession({ content: ar, profile: { mode }, progress: {}, rng: () => 0.3 });
    assert.ok(steps.length > 5, mode);
    for (const s of steps.filter(s => s.options)) assert.ok(s.options.includes(s.id));
    if (mode === 'older') assert.ok(steps.some(s => s.kind === 'type'), 'older child types in Arabic');
  }
  assert.ok(ar.words.filter(w => w.typeable).length > 150);
});

test('each course keeps its own streak, and Spanish keeps its old place on the profile', () => {
  const p = { id: 'x', streak: 4, lastDay: null };
  assert.equal(courseLog(p, 'es'), p);
  courseLog(p, 'ar').streak = 2;
  const now = new Date(2027, 0, 4, 12).getTime();
  courseLog(p, 'ar').lastDay = dayKey(now);
  assert.equal(currentStreak(p, now, 'ar'), 2);
  assert.equal(currentStreak(p, now, 'es'), 0);
  assert.equal(typeof finishDay, 'function');
});
