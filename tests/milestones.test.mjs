// Milestones: what counts, what's new, what's next, and the words for each.
import test from 'node:test';
import assert from 'node:assert/strict';
import { reached, upcoming, award, describe, parseId, togoText, byRank } from '../js/milestones.js';

const es = { course: 'es', learned: 27, mastered: 10, streak: 7, stories: 1,
  units: [{ n: 1, theme: 'Hello', total: 20, learned: 20, done: true }, { n: 2, theme: 'Family', total: 22, learned: 7, done: false }] };

test('reached lists every step passed, and finished units', () => {
  const ids = reached(es).map(m => m.id);
  assert.deepEqual(ids.sort(), ['es-mastered-10', 'es-stories-1', 'es-streak-3', 'es-streak-7', 'es-unit-1', 'es-words-10', 'es-words-25'].sort());
  assert.deepEqual(reached({ course: 'talk', streak: 0, chats: 5, minutes: 31 }).map(m => m.id), ['talk-chats-1', 'talk-chats-5', 'talk-minutes-10', 'talk-minutes-30']);
});

test('a profile from before milestones gets what it has quietly; after that, new ones are announced', () => {
  const p = {};
  assert.deepEqual(award(p, reached(es), 100), []);
  assert.equal(Object.keys(p.badges).length, 7);
  const more = reached({ ...es, learned: 52, streak: 8 });
  const fresh = award(p, more, 200);
  assert.deepEqual(fresh.map(m => m.id), ['es-words-50']);
  assert.equal(p.badges['es-words-50'], 200);
  assert.deepEqual(award(p, more, 300), [], 'nothing twice');
  const kid = { badges: {} };
  assert.deepEqual(award(kid, reached(es)).map(m => m.kind), ['unit', 'streak', 'streak', 'words', 'words', 'mastered', 'stories'], 'a new child celebrates, biggest first');
});

test('the biggest news comes first', () => {
  const list = ['es-words-100', 'es-streak-7', 'es-unit-3', 'talk-minutes-10'].map(parseId).sort(byRank);
  assert.deepEqual(list.map(m => m.id), ['es-unit-3', 'es-streak-7', 'es-words-100', 'talk-minutes-10']);
});

test('coming up: the nearest goals, skipping ones already earned', () => {
  const next = upcoming(es, {});
  assert.equal(next[0].id, 'es-words-50', 'about half way to 50 words... or nearer ones first');
  const ids = next.map(m => m.id);
  assert.ok(ids.includes('es-unit-2') && ids.includes('es-streak-14') && ids.includes('es-mastered-25'));
  assert.equal(togoText(next.find(m => m.id === 'es-unit-2')), '15 words to go');
  assert.equal(togoText(next.find(m => m.id === 'es-streak-14')), '7 more days');
});

test('the words read naturally', () => {
  const d = (id, extra) => describe(parseId(id), extra);
  assert.equal(d('es-words-100', { subject: 'Spanish' }).did, 'learned 100 Spanish words!');
  assert.equal(d('ar-unit-3', { subject: 'Arabic', theme: 'Food' }).title, 'Finished Arabic Unit 3: Food');
  assert.equal(d('es-stories-1', { subject: 'Spanish' }).title, 'First Spanish story read');
  assert.equal(d('talk-streak-7').did, 'talked in English 7 days in a row!');
  assert.equal(d('talk-chats-1').title, 'First English chat');
  assert.equal(d('es-streak-3', { subject: 'Spanish' }).did, 'practised Spanish 3 days in a row!');
});
