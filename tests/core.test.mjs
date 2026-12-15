// Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCSV } from '../js/csv.js';
import { buildContent } from '../js/content.js';
import { newCard, introduce, grade, isMastered, DAY } from '../js/srs.js';
import { buildSession, poolFor } from '../js/lesson.js';
import { checkTyped, checkSpoken, speakable, canType, norm } from '../js/text.js';

const words = readFileSync(new URL('../content/spanish-words.csv', import.meta.url), 'utf8');
const units = readFileSync(new URL('../content/spanish-units.csv', import.meta.url), 'utf8');
const stories = readFileSync(new URL('../content/spanish-stories.csv', import.meta.url), 'utf8');
const content = buildContent(words, units, stories);

// A repeatable random number generator, so tests give the same result every run.
function seeded(seed = 42) {
  return () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
}

test('CSV reader handles quotes, commas and line breaks', () => {
  const rows = parseCSV('a,b\n"x, y","say ""hi""\nthere"\n');
  assert.deepEqual(rows, [['a', 'b'], ['x, y', 'say "hi"\nthere']]);
});

test('course loads all 489 words in 12 units', () => {
  assert.equal(content.words.length, 489);
  assert.equal(content.units.length, 12);
  assert.equal(content.units[0].theme, '¡Hola!');
  const ids = new Set(content.words.map(w => w.id));
  assert.equal(ids.size, content.words.length, 'IDs are unique');
});

test('every word has three example sentences with English', () => {
  for (const w of content.words) {
    assert.equal(w.examples.length, 3, w.target);
    assert.ok(w.examples.every(e => e.target && e.en), w.target);
  }
});

test('young pool has only words for both kids, each with a picture', () => {
  const pool = poolFor(content, 'young');
  assert.ok(pool.length > 350);
  assert.ok(pool.every(w => w.forYoung && w.pic));
});

test('every word in the younger course has its own picture', () => {
  const pics = poolFor(content, 'young').map(w => w.pic);
  const seen = new Set();
  const repeats = pics.filter(p => seen.has(p) || !seen.add(p));
  assert.deepEqual(repeats, []);
});

test('a word is mastered only after right answers spread over 11+ days', () => {
  const start = new Date(2027, 0, 4, 10).getTime();
  const c = introduce(newCard(), start);
  grade(c, true, start);                 // day 0: box 2
  grade(c, true, start + 60_000);        // same day: no extra move
  assert.equal(c.box, 2);
  grade(c, true, start + 1 * DAY);       // day 1: box 3
  grade(c, true, start + 4 * DAY);       // day 4: box 4
  assert.equal(isMastered(c), false);
  grade(c, true, start + 11 * DAY);      // day 11: box 5
  assert.equal(isMastered(c), true);
});

test('a wrong answer drops the word two boxes and brings it back tomorrow', () => {
  const now = new Date(2027, 0, 4, 10).getTime();
  const c = { ...newCard(), introduced: now - 10 * DAY, box: 4, due: now };
  grade(c, false, now);
  assert.equal(c.box, 2);
  assert.ok(c.due > now && c.due <= now + DAY);
  grade(c, true, now + 60_000); // right later the same day: no move up
  assert.equal(c.box, 2);
});

test('first session teaches before testing, with sensible options', () => {
  for (const mode of ['young', 'older']) {
    const steps = buildSession({ content, profile: { mode }, progress: {}, now: Date.now(), rng: seeded() });
    const intros = steps.filter(s => s.kind === 'intro');
    assert.equal(intros.length, mode === 'young' ? 3 : 5);
    const firstTest = steps.findIndex(s => s.kind !== 'intro');
    assert.equal(firstTest, intros.length, 'all new words are shown before any question');
    for (const s of steps.filter(s => s.options)) {
      assert.ok(s.options.includes(s.id), 'right answer is among the options');
      assert.equal(new Set(s.options).size, s.options.length);
      const field = s.kind === 'listenPick' ? 'pic' : s.kind === 'listenMeaning' ? 'en' : 'target';
      const shown = s.options.map(id => content.byId.get(id)[field]);
      assert.equal(new Set(shown).size, shown.length, `options look different (${shown.join(' | ')})`);
    }
    if (mode === 'young') assert.ok(steps.every(s => ['intro', 'listenPick', 'say'].includes(s.kind)));
  }
});

test('reviews come back when due, and no new words when far behind', () => {
  const now = Date.now();
  const pool = poolFor(content, 'older');
  const progress = {};
  for (const w of pool.slice(0, 30)) progress[w.id] = { ...newCard(), introduced: now - 5 * DAY, box: 2, due: now - DAY };
  const steps = buildSession({ content, profile: { mode: 'older' }, progress, now, rng: seeded(7) });
  assert.equal(steps.filter(s => s.kind === 'intro').length, 0, 'catches up first');
  assert.equal(steps.filter(s => s.graded).length, 10);
});

test('typed answers: accents and the little word are forgiven but pointed out', () => {
  assert.deepEqual(checkTyped('el niño', 'el niño'), { ok: true, note: '' });
  assert.equal(checkTyped('el nino', 'el niño').ok, true);
  assert.match(checkTyped('el nino', 'el niño').note, /accents/);
  assert.match(checkTyped('perro', 'el perro').note, /little word/);
  assert.equal(checkTyped('gato', 'el perro').ok, false);
  assert.equal(checkTyped('Buenos dias', 'buenos días').ok, true);
});

test('spoken answers are checked leniently', () => {
  assert.equal(checkSpoken(['El perro'], 'el perro'), true);
  assert.equal(checkSpoken(['perro'], 'el perro'), true);
  assert.equal(checkSpoken(['buenos dia'], 'buenos días'), true);
  assert.equal(checkSpoken(['me llamo'], 'me llamo…'), true);
  assert.equal(checkSpoken(['gato'], 'el perro'), false);
  assert.equal(checkSpoken([], 'hola'), false);
});

test('words are prepared for the voice and for typing', () => {
  assert.equal(speakable('es un… / es una…'), 'es un, es una');
  assert.equal(speakable('tengo … años'), 'tengo años');
  assert.equal(canType('el perro'), true);
  assert.equal(canType('un / una'), false);
  assert.equal(norm('¡Hola, mamá!'), 'hola mama');
});

test('the Unit 1 story has 10 pages and 5 questions with the answer among the options', () => {
  const st = content.stories.get(1);
  assert.equal(st.title, '¡Hola, Lola!');
  assert.equal(st.pages.length, 10);
  assert.deepEqual(st.pages.map(p => p.n), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(st.questions.length, 5);
  for (const q of st.questions) assert.ok(q.options.includes(q.answer));
});

test('the Unit 1 story only uses words the children met in Unit 1', () => {
  const tokens = s => norm(s).split(' ').filter(Boolean);
  const known = new Set(['lola', 'tito', 'mexico', 'pakistan', 'ninos', 'bienvenida']);
  for (const w of content.words.filter(w => w.unit === 1)) {
    for (const s of [w.target, ...w.examples.map(e => e.target)]) tokens(s).forEach(x => known.add(x));
  }
  const used = content.stories.get(1).pages.flatMap(p => p.lines.flatMap(l => tokens(l.target)));
  assert.deepEqual([...new Set(used.filter(x => !known.has(x)))], []);
});

test('a unit lesson covers only that unit, and any unit can be started first', () => {
  const steps = buildSession({ content, profile: { mode: 'older' }, progress: {}, now: Date.now(), rng: seeded(3), unit: 5 });
  assert.ok(steps.length > 0);
  assert.ok(steps.every(s => content.byId.get(s.id).unit === 5), 'only Unit 5 words');
  assert.equal(steps.filter(s => s.kind === 'intro').length, 5, 'new Unit 5 words are taught, out of order');
});

test('redoing a finished unit practises its words even when none are due', () => {
  const now = Date.now();
  const unit1 = poolFor(content, 'young').filter(w => w.unit === 1);
  const progress = {};
  for (const w of unit1) progress[w.id] = { ...newCard(), introduced: now - 20 * DAY, box: 4, due: now + 5 * DAY };
  const steps = buildSession({ content, profile: { mode: 'young' }, progress, now, rng: seeded(9), unit: 1 });
  assert.equal(steps.filter(s => s.kind === 'intro').length, 0);
  assert.equal(steps.filter(s => s.graded).length, 8, 'a full set of practice questions');
  assert.ok(steps.every(s => content.byId.get(s.id).unit === 1));
});

test('practising a word early counts the answer but keeps its review schedule', () => {
  const now = new Date(2027, 0, 4, 10).getTime();
  const c = { ...newCard(), introduced: now - 10 * DAY, box: 3, due: now + 2 * DAY };
  grade(c, true, now, { practice: true });
  assert.equal(c.box, 3);
  assert.equal(c.due, now + 2 * DAY);
  assert.equal(c.right, 1);
  grade(c, false, now, { practice: true });
  assert.equal(c.box, 1, 'a wrong answer still brings it back sooner');
});
