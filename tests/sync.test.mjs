// Family account syncing: two or three "phones" and a pretend database that merges
// documents the way Firestore does (maps field by field, everything else replaced).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeAccount, mergeLog, mergeTalk, joinStreaks, cardToText, textToCard, hasPush, stable } from '../js/merge.js';
import { dayKey, DAY, newCard, grade, introduce } from '../js/srs.js';

const clone = v => JSON.parse(JSON.stringify(v));
const isMap = v => v && typeof v === 'object' && !Array.isArray(v);

function deepMerge(target, src) {
  for (const [k, v] of Object.entries(src)) {
    if (isMap(v)) target[k] = deepMerge(isMap(target[k]) ? target[k] : {}, v);
    else target[k] = v;
  }
  return target;
}

class FakeDB {
  constructor() { this.family = null; this.kids = {}; this.writes = 0; }
  pull() { return clone({ family: this.family, kids: this.kids }); }
  push({ family, kids, deletes }) {
    if (Object.keys(family).length) { this.family = deepMerge(this.family || {}, { kids: clone(family) }); this.writes++; }
    for (const [id, f] of Object.entries(kids)) { this.kids[id] = deepMerge(this.kids[id] || {}, clone(f)); this.writes++; }
    for (const id of deletes) { delete this.kids[id]; this.writes++; }
  }
}

function sync(phone, db) {
  const res = mergeAccount(phone, db.pull());
  db.push(res.push);
  return res;
}

const T0 = new Date(2026, 11, 14, 10).getTime();
const today = dayKey(T0);
const yesterday = dayKey(T0 - DAY);

function kid(id, name, extra = {}) {
  return { id, name, mode: 'older', avatar: '🦊', streak: 0, lastDay: null, createdAt: T0 - 5 * DAY, ...extra };
}

function practised(times, now = T0) {
  const c = introduce(newCard(), now - 3 * DAY);
  for (let i = 0; i < times; i++) grade(c, true, now - (times - i) * DAY);
  return c;
}

// What should match on every phone after syncing (the parts the account carries).
function shared(phone) {
  const out = {};
  for (const p of phone.profiles) {
    const words = {};
    for (const [w, c] of Object.entries(phone.progress[p.id] || {})) if (c.introduced || c.seen) words[w] = cardToText(c);
    out[p.id] = {
      name: p.name, mode: p.mode, avatar: p.avatar,
      es: [p.streak, p.lastDay, stable(p.stories || {})],
      ar: stable(p.courses?.ar || null), talk: p.talk ? stable(mergeTalk(p.talk, {})) : null, words,
      badges: stable(p.badges || null),
    };
  }
  return out;
}

test('a word saves as short text and reads back the same', () => {
  const c = practised(3);
  assert.deepEqual(textToCard(cardToText(c)), c);
  assert.deepEqual(textToCard(cardToText(newCard())), newCard());
});

test('signing in uploads the phone, and a second sync has nothing to send', () => {
  const db = new FakeDB();
  const a = { profiles: [kid('p1', 'Sara', { streak: 2, lastDay: today, stories: { 1: { readAt: T0, right: 4, total: 5 } } })],
    progress: { p1: { 'U01-01': practised(2), 'U01-02': newCard() } } };
  const r1 = sync(a, db);
  assert.equal(db.family.kids.p1.name, 'Sara');
  assert.deepEqual(Object.keys(db.kids.p1.words), ['U01-01'], 'untouched words are not uploaded');
  assert.equal(JSON.parse(db.kids.p1.logs).es.streak, 2);
  assert.equal(r1.changed, false);
  const r2 = sync(a, db);
  assert.equal(hasPush(r2.push), false);
});

test('a new phone downloads the children and their progress', () => {
  const db = new FakeDB();
  const a = { profiles: [kid('p1', 'Sara', { streak: 3, lastDay: today, courses: { ar: { streak: 1, lastDay: today, stories: {} } },
    talk: { streak: 1, lastDay: today, daySecs: { [today]: 40 }, chats: { c1: { times: 1, last: T0, words: 12 } }, topics: {}, sets: {}, speaks: [], level: 0, hits: 1 } })],
    progress: { p1: { 'U01-01': practised(2), 'AR-U01-01': practised(1) } } };
  sync(a, db);
  const b = { profiles: [], progress: {} };
  const r = sync(b, db);
  assert.deepEqual(r.added, ['Sara']);
  assert.deepEqual(shared(b), shared(a));
  assert.equal(hasPush(sync(b, db).push), false);
});

test('the same child added on two phones is matched by name, and recordings follow', () => {
  const db = new FakeDB();
  const a = { profiles: [kid('pA', 'Sara')], progress: { pA: { 'U01-01': practised(4) } } };
  sync(a, db);
  const b = { profiles: [kid('pB', ' sara '), kid('pB2', 'Ali')], progress: { pB: { 'U01-01': practised(1), 'U01-05': practised(2) }, pB2: {} } };
  const r = sync(b, db);
  assert.deepEqual(r.renames, [['pB', 'pA']]);
  assert.deepEqual(b.profiles.map(p => p.id).sort(), ['pA', 'pB2']);
  assert.equal(b.progress.pA['U01-01'].seen, 4, 'the copy practised more wins');
  assert.ok(b.progress.pA['U01-05'], "the second phone's other words are kept");
  sync(a, db);
  assert.deepEqual(shared(a), shared(b));
});

test('a word practised on both phones keeps the copy practised more, on both', () => {
  const db = new FakeDB();
  const a = { profiles: [kid('p1', 'Sara')], progress: { p1: { w: practised(1) } } };
  sync(a, db);
  const b = { profiles: [], progress: {} };
  sync(b, db);
  grade(a.progress.p1.w, true, T0 + DAY);
  grade(b.progress.p1.w, false, T0 + DAY);
  grade(b.progress.p1.w, true, T0 + DAY);
  grade(b.progress.p1.w, true, T0 + 2 * DAY);
  sync(a, db); sync(b, db); sync(a, db);
  assert.equal(a.progress.p1.w.seen, b.progress.p1.w.seen);
  assert.equal(a.progress.p1.w.seen, 4);
  assert.deepEqual(shared(a), shared(b));
});

test('streaks kept up on two phones join up', () => {
  assert.deepEqual(joinStreaks({ streak: 7, lastDay: yesterday }, { streak: 1, lastDay: today }), { streak: 8, lastDay: today });
  assert.deepEqual(joinStreaks({ streak: 1, lastDay: today }, { streak: 7, lastDay: yesterday }), { streak: 8, lastDay: today });
  assert.deepEqual(joinStreaks({ streak: 5, lastDay: today }, { streak: 1, lastDay: today }), { streak: 5, lastDay: today });
  // A gap of a day breaks the streak.
  assert.deepEqual(joinStreaks({ streak: 7, lastDay: dayKey(T0 - 2 * DAY) }, { streak: 1, lastDay: today }), { streak: 1, lastDay: today });
  // The same history seen from both phones isn't counted twice.
  assert.deepEqual(joinStreaks({ streak: 8, lastDay: today }, { streak: 7, lastDay: yesterday }), { streak: 8, lastDay: today });
  // Month ends count as next days.
  assert.deepEqual(joinStreaks({ streak: 3, lastDay: '2026-11-30' }, { streak: 1, lastDay: '2026-12-1' }), { streak: 4, lastDay: '2026-12-1' });
  assert.deepEqual(joinStreaks({ streak: 0, lastDay: null }, { streak: 0, lastDay: null }), { streak: 0, lastDay: null });
});

test('stories read on either phone are kept', () => {
  const m = mergeLog({ streak: 1, lastDay: today, stories: { 1: { readAt: 5, right: 3, total: 5 } } },
    { streak: 1, lastDay: today, stories: { 1: { readAt: 9, right: 5, total: 5 }, 2: { readAt: 7, right: 2, total: 4 } } });
  assert.deepEqual(m.stories, { 1: { readAt: 9, right: 5, total: 5 }, 2: { readAt: 7, right: 2, total: 4 } });
});

test('English talk from two phones is put together', () => {
  const a = { streak: 2, lastDay: today, daySecs: { [today]: 60, [yesterday]: 30 }, chats: { c1: { times: 2, last: 10, words: 8 } },
    topics: { t1: { times: 1, best: 20, last: 5 } }, sets: { s1: { done: [0, 1], last: 4 } },
    speaks: [{ at: 1, topic: 't1', seconds: 30, words: 20, text: 'one' }], level: 1, hits: 0 };
  const b = { streak: 1, lastDay: today, daySecs: { [today]: 90 }, chats: { c1: { times: 1, last: 12, words: 11 }, c2: { times: 1, last: 3, words: 2 } },
    topics: {}, sets: { s1: { done: [1, 3], last: 9 } },
    speaks: [{ at: 1, topic: 't1', seconds: 30, words: 20, text: 'one' }, { at: 2, topic: 't2', seconds: 45, words: 30, text: 'two' }], level: 0, hits: 2 };
  const m = mergeTalk(a, b);
  assert.equal(m.daySecs[today], 90);
  assert.deepEqual(m.chats.c1, { times: 2, last: 12, words: 11 });
  assert.ok(m.chats.c2);
  assert.deepEqual(m.sets.s1, { done: [0, 1, 3], last: 9 });
  assert.equal(m.speaks.length, 2);
  assert.deepEqual([m.level, m.hits], [1, 0]);
  assert.equal(stable(mergeTalk(a, b)), stable(mergeTalk(b, a)), 'same answer in either order');
  assert.equal(stable(mergeTalk(m, b)), stable(m), 'merging again changes nothing');
});

test('a child removed on one phone is removed everywhere, and stays removed', () => {
  const db = new FakeDB();
  const a = { profiles: [kid('p1', 'Sara'), kid('p2', 'Ali')], progress: { p1: { w: practised(1) }, p2: {} } };
  sync(a, db);
  const b = { profiles: [], progress: {} };
  sync(b, db);
  // Phone A removes Ali; phone B keeps practising with Ali before it hears about it.
  a.profiles = a.profiles.filter(p => p.id !== 'p2');
  delete a.progress.p2;
  a.removed = { p2: T0 + DAY };
  b.progress.p2.w = practised(3);
  sync(a, db);
  assert.equal(db.family.kids.p2.removed, T0 + DAY);
  assert.equal(db.kids.p2, undefined);
  const r = sync(b, db);
  assert.deepEqual(r.removed, ['p2']);
  assert.deepEqual(b.profiles.map(p => p.id), ['p1']);
  assert.equal(db.kids.p2, undefined, 'the removed child is not uploaded again');
  // A third phone that never had Ali doesn't get him back, even with a child of the same name.
  const c = { profiles: [kid('pC', 'Ali')], progress: { pC: {} } };
  const rc = sync(c, db);
  assert.deepEqual(rc.renames, []);
  assert.ok(db.family.kids.pC);
});

test('a new name or animal from one phone reaches the other', () => {
  const db = new FakeDB();
  const a = { profiles: [kid('p1', 'Sara')], progress: { p1: {} } };
  sync(a, db);
  const b = { profiles: [], progress: {} };
  sync(b, db);
  Object.assign(b.profiles[0], { name: 'Sarah', avatar: '🐼', mode: 'young', edited: T0 + 1000 });
  sync(b, db);
  sync(a, db);
  assert.deepEqual([a.profiles[0].name, a.profiles[0].avatar, a.profiles[0].mode], ['Sarah', '🐼', 'young']);
});

test('progress saved before the account existed (no edit times, Spanish log on the profile) syncs', () => {
  const db = new FakeDB();
  const old = { profiles: [{ id: 'old1', name: 'Zara', mode: 'young', avatar: '🐸', streak: 4, lastDay: today, stories: { 1: { readAt: T0, right: 5, total: 5 } }, createdAt: T0 - 30 * DAY }],
    progress: { old1: { 'U01-01': practised(5) } } };
  sync(old, db);
  const fresh = { profiles: [], progress: {} };
  sync(fresh, db);
  assert.equal(fresh.profiles[0].streak, 4);
  assert.deepEqual(fresh.profiles[0].stories, old.profiles[0].stories);
});

test('broken data in the account is ignored', () => {
  const a = { profiles: [kid('p1', 'Sara', { streak: 1, lastDay: today })], progress: { p1: { w: practised(1) } } };
  const res = mergeAccount(a, { family: { kids: { p1: { name: 'Sara' }, bad: null } }, kids: { p1: { words: { w: 5, x: 'garbage' }, logs: '{not json', talk: 7 } } });
  assert.equal(a.profiles[0].streak, 1);
  assert.equal(a.progress.p1.w.seen, 1);
  assert.ok(res.push.kids.p1.logs, 'the good copy is written back');
});

test('three phones syncing in any order end up the same', () => {
  let seed = 7;
  const rand = n => { seed = (seed * 16807) % 2147483647; return seed % n; };
  for (let round = 0; round < 25; round++) {
    const db = new FakeDB();
    const phones = [0, 1, 2].map(() => ({ profiles: [], progress: {} }));
    phones[0].profiles.push(kid('k1', 'Sara'));
    phones[0].progress.k1 = {};
    phones[1].profiles.push(kid('k2', 'Ali'));
    phones[1].progress.k2 = {};
    let now = T0;
    for (let step = 0; step < 40; step++) {
      const ph = phones[rand(3)];
      const action = rand(6);
      now += rand(3) * DAY / 2;
      if (action < 2) {
        sync(ph, db);
      } else if (ph.profiles.length) {
        const p = ph.profiles[rand(ph.profiles.length)];
        const prog = (ph.progress[p.id] ||= {});
        const w = 'U01-0' + rand(5);
        if (action === 2) { prog[w] ||= introduce(newCard(), now); grade(prog[w], rand(3) > 0, now); }
        if (action === 3) {
          const d = dayKey(now);
          if (p.lastDay !== d) { p.streak = p.lastDay === dayKey(now - DAY) ? p.streak + 1 : 1; p.lastDay = d; }
        }
        if (action === 4) { p.talk ||= {}; p.talk.speaks ||= []; p.talk.speaks.push({ at: now + step, topic: 't' + rand(3), seconds: 30, words: rand(40), text: 'x' }); }
        if (action === 5) Object.assign(p, { avatar: ['🦁', '🐼', '🐸'][rand(3)], edited: now + step });
        if (action === 5 || action === 2) { p.badges ||= {}; p.badges['es-words-' + (10 * (1 + rand(4)))] ||= now + step; }
      }
    }
    for (let i = 0; i < 2; i++) phones.forEach(ph => sync(ph, db));
    const last = phones.map(ph => sync(ph, db));
    last.forEach(r => assert.equal(hasPush(r.push), false, `round ${round}: nothing left to send`));
    assert.deepEqual(shared(phones[1]), shared(phones[0]), `round ${round}`);
    assert.deepEqual(shared(phones[2]), shared(phones[0]), `round ${round}`);
  }
});

test('milestones are kept from both phones, with the earliest date', () => {
  const db = new FakeDB();
  const a = { profiles: [kid('p1', 'Sara', { badges: { 'es-words-10': 5, 'es-streak-3': 9 } })], progress: { p1: {} } };
  sync(a, db);
  const b = { profiles: [], progress: {} };
  sync(b, db);
  assert.deepEqual(b.profiles[0].badges, { 'es-words-10': 5, 'es-streak-3': 9 });
  b.profiles[0].badges['es-words-25'] = 20;
  b.profiles[0].badges['es-streak-3'] = 7;
  a.profiles[0].badges['talk-chats-1'] = 15;
  sync(b, db); sync(a, db); sync(b, db);
  const want = { 'es-words-10': 5, 'es-streak-3': 7, 'es-words-25': 20, 'talk-chats-1': 15 };
  assert.deepEqual(a.profiles[0].badges, want);
  assert.deepEqual(b.profiles[0].badges, want);
  // A child from a phone that has no milestones yet stays without them, so this phone can fill them in quietly.
  const db2 = new FakeDB();
  sync({ profiles: [kid('q1', 'Ali')], progress: { q1: {} } }, db2);
  const c = { profiles: [], progress: {} };
  sync(c, db2);
  assert.equal(c.profiles[0].badges, undefined);
});

test("a child's own phone gets only that child, with the grown-ups' name and animal", async () => {
  const { mergeChild } = await import('../js/merge.js');
  const db = new FakeDB();
  const parent = { profiles: [kid('s1', 'Sara', { streak: 2, lastDay: today }), kid('a1', 'Ali')],
    progress: { s1: { w1: practised(3) }, a1: { w9: practised(1) } } };
  sync(parent, db);
  assert.equal(db.kids.s1.info.name, 'Sara', "the child's document carries the name");
  // The child's phone had Sara on it already, with some progress of its own.
  const phone = { profiles: [kid('old', 'sara', { avatar: '🐸' })], progress: { old: { w2: practised(2) } } };
  const res = mergeChild(phone, JSON.parse(JSON.stringify(db.kids.s1)), 's1');
  assert.deepEqual(res.renames, [['old', 's1']]);
  assert.deepEqual(phone.profiles.map(p => p.id), ['s1']);
  assert.equal(phone.profiles[0].name, 'Sara');
  assert.ok(phone.progress.s1.w1 && phone.progress.s1.w2, 'progress from both is kept');
  assert.equal(res.kidPush.info, undefined, "the child's phone never writes the name or animal");
  assert.ok(res.kidPush.words.w2, "the phone's own words go up");
  db.push({ family: {}, kids: { s1: res.kidPush }, deletes: [] });
  // A new name from the grown-ups reaches the child's phone.
  Object.assign(parent.profiles[0], { name: 'Sarah', edited: T0 + 5000 });
  sync(parent, db);
  const again = mergeChild(phone, JSON.parse(JSON.stringify(db.kids.s1)), 's1');
  assert.equal(phone.profiles[0].name, 'Sarah');
  assert.equal(again.kidPush.info, undefined);
  // And the grown-ups' phone gets the child's words.
  sync(parent, db);
  assert.ok(parent.progress.s1.w2);
  assert.equal(parent.progress.a1.w9.seen, 1, "the other child is untouched");
});
