// English talk: content, answer checks, joining what the recogniser hears, goals and progress.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildTalk, forLevel, normEn, countWords, captureAnswer, evaluate, fill, replyFor, coachLine, matchWords,
  Transcript, newTalk, speakTarget, recordSpeak, recordChat, recordSentence, weekSeconds, talkStreak, pickToday, per30, HITS_TO_GROW,
} from '../js/talk.js';
import { DAY } from '../js/srs.js';

const read = f => readFileSync(new URL(`../content/${f}`, import.meta.url), 'utf8');
const T = buildTalk(read('english-talk-chats.csv'), read('english-talk-topics.csv'), read('english-talk-sentences.csv'));

test('talk content loads for both levels', () => {
  for (const mode of ['young', 'older']) {
    assert.ok(forLevel(T.chats, mode).length >= 6, `${mode} chats`);
    assert.ok(forLevel(T.topics, mode).length >= 12, `${mode} topics`);
    assert.ok(forLevel(T.sets, mode).length >= 6, `${mode} sentence sets`);
  }
  for (const list of [T.chats, T.topics, T.sets]) {
    const ids = list.map(x => x.id);
    assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  }
});

test('every chat turn is sensible', () => {
  for (const c of T.chats) {
    assert.ok(c.turns >= 4, `${c.id} has at least 4 answers`);
    for (const st of c.steps.filter(s => s.turn)) {
      assert.ok(st.example, `${c.id}: example for "${st.says}"`);
      assert.ok(st.minWords >= 1 && st.minWords <= 6, `${c.id}: min words`);
      // The example answer itself must pass the check, with any name filled in.
      const ex = fill(st.example, { name: 'Sara' });
      const r = evaluate(ex, st);
      assert.ok(r.ok, `${c.id}: example "${ex}" fails (${r.reason})`);
      assert.ok(!/[{}]/.test(fill(st.reply, { name: 'Sara' })), `${c.id}: reply placeholders`);
      if (st.replyAnswer) {
        assert.ok(st.starter.includes('___'), `${c.id}: reply with answer needs a blank`);
        assert.ok(r.capture, `${c.id}: example "${ex}" gives no answer for "${st.replyAnswer}"`);
      }
    }
  }
});

test('words are compared without case, punctuation or contractions', () => {
  assert.equal(normEn("I'm FINE, thanks!"), 'i am fine thanks');
  assert.equal(normEn('Don’t worry'), 'do not worry');
  assert.equal(countWords("It's my turn!"), 4);
  assert.equal(countWords('   '), 0);
});

test('the answer in the blank is picked out', () => {
  assert.equal(captureAnswer('my favourite colour is green', 'My favourite colour is ___.'), 'green');
  assert.equal(captureAnswer("I'm 6 years old", 'I am ___ years old.'), '6');
  assert.equal(captureAnswer('Can I have some mango juice please', 'Can I have ___, please?'), 'some mango juice');
  assert.equal(captureAnswer('I want to see the Lions', 'I want to see ___.'), 'the Lions');
  assert.equal(captureAnswer('I like cricket', 'My favourite colour is ___.'), '');
  assert.equal(captureAnswer('I would like a cat because they are soft and very very cuddly', 'I would like ___.'), 'a cat');
  assert.equal(captureAnswer('my favourite snack is crisps and biscuits and samosas and chips', 'My favourite snack is ___.'), '');
});

test('answers: too short, missing word, or fine', () => {
  const turn = { minWords: 4, needs: ['please'], starter: 'Can I have ___, please?' };
  assert.equal(evaluate('', turn).reason, 'empty');
  assert.equal(evaluate('an apple', turn).reason, 'needs');
  assert.equal(evaluate('apple please', turn).reason, 'short');
  const ok = evaluate('Can I have an apple, please?', turn);
  assert.ok(ok.ok);
  assert.equal(ok.capture, 'an apple');
  assert.ok(evaluate('Thanks a lot Tito', { minWords: 2, needs: ['thank'] }).ok, 'needs matches the start of a word');
});

test('replies use the answer when it was caught, and the name', () => {
  const turn = { reply: 'Here you are!', replyAnswer: '{answer}? Here you are!', starter: 'Can I have ___, please?' };
  assert.equal(replyFor(turn, { capture: 'an apple' }, 'Sara'), 'An apple? Here you are!');
  assert.equal(replyFor(turn, { capture: '' }, 'Sara'), 'Here you are!');
  assert.equal(fill('By {answer}? Beep!', { answer: 'car' }), 'By car? Beep!');
  assert.equal(fill('Nice to meet you, {name}!', { name: 'Ali' }), 'Nice to meet you, Ali!');
  assert.match(coachLine({ example: 'I like red.', needs: [] }, 'short', 'Ali'), /whole sentence.*I like red\./);
  assert.match(coachLine({ example: 'Yes, please.', needs: ['please'], coach: 'Say please!' }, 'needs', 'Ali'), /^Say please! Like this: Yes, please\.$/);
});

test('joining what the recogniser hears, including repeated pieces on Android', () => {
  const res = (...pieces) => pieces.map(([t, fin]) => Object.assign([{ transcript: t }], { isFinal: fin }));
  const t = new Transcript();
  t.update(res(['I like', true], ['I like cricket', true], ['and', false]));
  assert.equal(t.text(), 'I like cricket and');
  t.update(res(['I like', true], ['I like cricket', true], ['and football', true]));
  t.endSession(); // Chrome stopped after a pause and listening started again
  t.update(res(['because it is fun', false]));
  assert.equal(t.text(), 'I like cricket and football because it is fun');
  t.endSession();
  assert.equal(countWords(t.text()), 9);
});

test('copying a sentence: which words were heard', () => {
  const m = matchWords('Can I play too?', 'can i play')
  assert.deepEqual(m.hits, [true, true, true, false]);
  assert.equal(m.share, 0.75);
});

test('speak for time: goals grow after three good talks', () => {
  const tk = newTalk();
  const now = new Date(2027, 0, 4, 17).getTime();
  assert.deepEqual([speakTarget(tk, 'young').seconds, speakTarget(tk, 'young').goalWords], [30, 15]);
  assert.deepEqual([speakTarget(tk, 'older').seconds, speakTarget(tk, 'older').goalWords], [30, 25]);
  const short = recordSpeak(tk, 'older', { topic: 'job', seconds: 12, words: 30 }, now);
  assert.equal(short.goalMet, false, 'stopping early does not count towards the goal');
  for (let i = 0; i < HITS_TO_GROW; i++) {
    const r = recordSpeak(tk, 'older', { topic: 'job', seconds: 30, words: 28 + i }, now + i * DAY);
    assert.ok(r.goalMet);
    assert.equal(r.grew, i === HITS_TO_GROW - 1);
  }
  assert.equal(speakTarget(tk, 'older').seconds, 60);
  assert.equal(speakTarget(tk, 'older').goalWords, 50);
  assert.equal(tk.topics.job.best, 30);
  assert.equal(per30(50, 60), 25);
  const nomic = recordSpeak(tk, 'older', { topic: 'power', seconds: 60, words: 0, counted: false }, now + 3 * DAY);
  assert.equal(nomic.goalMet, false);
  assert.equal(tk.speaks.at(-1).words, null);
});

test('minutes this week and talk days in a row', () => {
  const tk = newTalk();
  const d0 = new Date(2027, 0, 4, 17).getTime();
  recordChat(tk, 'hello', { words: 20, secs: 50 }, d0);
  recordSentence(tk, 'polite', 0, 10, d0 + DAY);
  recordSpeak(tk, 'young', { topic: 'food', seconds: 30, words: 16 }, d0 + 2 * DAY);
  assert.equal(weekSeconds(tk, d0 + 2 * DAY), 90);
  assert.equal(talkStreak(tk, d0 + 2 * DAY), 3);
  assert.equal(talkStreak(tk, d0 + 5 * DAY), 0, 'a missed day ends the run');
  assert.equal(weekSeconds(tk, d0 + 9 * DAY), 0, 'older days drop out of the week');
});

test("today's talk picks new things first, then the least recent", () => {
  const tk = newTalk();
  const first = pickToday(T, tk, 'young');
  assert.equal(first.chat.id, forLevel(T.chats, 'young')[0].id);
  assert.deepEqual(first.idx, [0, 1, 2]);
  recordChat(tk, first.chat.id, {}, 1000);
  first.idx.forEach(i => recordSentence(tk, first.set.id, i, 0, 1000));
  const second = pickToday(T, tk, 'young');
  assert.equal(second.chat.id, forLevel(T.chats, 'young')[1].id);
  assert.equal(second.set.id, first.set.id);
  assert.deepEqual(second.idx, [3, 4, 0], 'finishes the set, then tops up');
  const older = pickToday(T, newTalk(), 'older');
  assert.equal(older.idx.length, 4);
  assert.equal(older.chat.level, 'older');
});
