// English speaking practice: the content, checking answers, speaking goals and progress.
// Nothing here touches the screen, so it can be tested on its own.
import { csvToObjects } from './csv.js';
import { dayKey, DAY } from './srs.js';

// ---------- Content ----------

const DEFAULT_MIN_WORDS = { young: 2, older: 4 };
const levelOf = v => (String(v || '').toLowerCase().startsWith('y') ? 'young' : String(v || '').toLowerCase().startsWith('b') ? 'both' : 'older');
const alternatives = s => String(s || '').split('|').map(x => x.trim()).filter(Boolean);

export function buildTalk(chatsText = '', topicsText = '', sentencesText = '') {
  const chats = [];
  for (const r of csvToObjects(chatsText)) {
    const id = r['Chat'];
    if (!id || !r['Says']) continue;
    let chat = chats.find(c => c.id === id);
    if (!chat) {
      chat = { id, level: levelOf(r['Level']), title: r['Title'] || id, pic: r['Picture'] || '💬', steps: [] };
      chats.push(chat);
    }
    if (r['Title'] && chat.title === id) chat.title = r['Title'];
    const turn = !!(r['Starter'] || r['Example']);
    chat.steps.push({
      who: r['Who'] || 'Tito',
      says: r['Says'],
      turn,
      starter: r['Starter'] || '',
      example: r['Example'] || r['Starter'] || '',
      minWords: Number(r['Min words']) || DEFAULT_MIN_WORDS[chat.level === 'young' ? 'young' : 'older'],
      needs: alternatives(r['Needs']),
      coach: r['Coach'] || '',
      reply: r['Reply'] || '',
      replyAnswer: r['Reply with answer'] || '',
    });
  }
  for (const c of chats) c.turns = c.steps.filter(s => s.turn).length;

  const topics = csvToObjects(topicsText)
    .filter(r => r['Topic'] && r['Title'])
    .map(r => ({
      id: r['Topic'], level: levelOf(r['Level']), title: r['Title'], pic: r['Picture'] || '🗣️',
      questions: alternatives(r['Questions']), example: r['Example'] || '',
    }));

  const sets = [];
  for (const r of csvToObjects(sentencesText)) {
    if (!r['Set'] || !r['Sentence']) continue;
    let set = sets.find(s => s.id === r['Set']);
    if (!set) {
      set = { id: r['Set'], level: levelOf(r['Level']), title: r['Title'] || r['Set'], pic: r['Picture'] || '🔁', sentences: [] };
      sets.push(set);
    }
    set.sentences.push(r['Sentence']);
  }
  return { chats, topics, sets };
}

export const forLevel = (list, mode) => list.filter(x => x.level === mode || x.level === 'both');

// ---------- Comparing what was said ----------

const CONTRACTIONS = [
  ["i'm", 'i am'], ["it's", 'it is'], ["that's", 'that is'], ["what's", 'what is'], ["where's", 'where is'],
  ["here's", 'here is'], ["there's", 'there is'], ["let's", 'let us'], ["i'd", 'i would'], ["i'll", 'i will'],
  ["i've", 'i have'], ["you're", 'you are'], ["we're", 'we are'], ["they're", 'they are'], ["he's", 'he is'],
  ["she's", 'she is'], ["don't", 'do not'], ["doesn't", 'does not'], ["didn't", 'did not'], ["can't", 'cannot'],
  ["won't", 'will not'], ["isn't", 'is not'], ["aren't", 'are not'], ["wasn't", 'was not'], ["couldn't", 'could not'],
  ["shouldn't", 'should not'], ["wouldn't", 'would not'], ["you'll", 'you will'], ["we'll", 'we will'],
];
const EXPAND = new Map(CONTRACTIONS);

// One spoken or written word -> its plain lower-case form(s). "I'm" -> ["i", "am"], "Sara's" -> ["saras"]
function plainWords(token) {
  const t = String(token).toLowerCase().replace(/[’‘`]/g, "'").replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');
  if (!t) return [];
  if (EXPAND.has(t)) return EXPAND.get(t).split(' ');
  return t.replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
}

// Lower case, contractions written out, no punctuation: "I'm fine, thanks!" -> "i am fine thanks"
export function normEn(s) {
  return String(s ?? '').split(/\s+/).flatMap(plainWords).join(' ');
}

export const countWords = s => (normEn(s) ? normEn(s).split(' ').length : 0);

// Words with where each came from, so a captured answer keeps the child's own spelling.
function tokens(text) {
  const raw = String(text ?? '').split(/\s+/).filter(Boolean);
  const out = [];
  raw.forEach((tok, i) => plainWords(tok).forEach(w => out.push({ w, i })));
  return { raw, out };
}

function findSeq(words, seq, from = 0) {
  outer: for (let i = from; i <= words.length - seq.length; i++) {
    for (let j = 0; j < seq.length; j++) if (words[i + j] !== seq[j]) continue outer;
    return i;
  }
  return -1;
}

// The part of the answer that fills the starter's blank: "My favourite colour is ___." + "my favourite colour is green" -> "green".
// Returns '' when the child said something else, or the bit is long (then it would sound odd read back).
export function captureAnswer(text, starter, maxWords = 5) {
  if (!starter.includes('___')) return '';
  const [before, after = ''] = starter.split('___');
  const bw = normEn(before).split(' ').filter(Boolean);
  const aw = normEn(after).split(' ').filter(Boolean);
  if (!bw.length) return '';
  const { raw, out } = tokens(text);
  const words = out.map(o => o.w);
  const at = findSeq(words, bw);
  if (at < 0) return '';
  let start = at + bw.length;
  let end = words.length;
  if (aw.length) {
    const j = findSeq(words, aw, start);
    if (j >= 0) end = j;
  }
  const stop = words.findIndex((w, k) => k >= start && k < end && ['because', 'but', 'so'].includes(w));
  if (stop >= 0) end = stop;
  if (end <= start || end - start > maxWords) return '';
  const first = out[start].i;
  const last = out[end - 1].i;
  return raw.slice(first, last + 1).join(' ').replace(/[.,!?;:]+$/, '');
}

// Checks a spoken answer to one turn of a chat. reason: 'empty', 'needs' (a word that has to be there is missing)
// or 'short' (fewer words than asked for).
export function evaluate(text, turn) {
  const words = countWords(text);
  if (!words) return { ok: false, reason: 'empty', words: 0, capture: '' };
  const said = ' ' + normEn(text);
  if (turn.needs?.length && !turn.needs.some(n => said.includes(' ' + normEn(n)))) return { ok: false, reason: 'needs', words, capture: '' };
  if (words < (turn.minWords || 1)) return { ok: false, reason: 'short', words, capture: '' };
  return { ok: true, reason: '', words, capture: turn.starter ? captureAnswer(text, turn.starter) : '' };
}

// Fills in {name} and {answer}. An answer at the start of a sentence gets a capital letter.
export function fill(line, { name = '', answer = '' } = {}) {
  const cap = answer ? answer[0].toUpperCase() + answer.slice(1) : '';
  return String(line || '')
    .replace(/(^|[.!?]\s+)\{answer\}/g, (_, pre) => pre + cap)
    .replace(/\{answer\}/g, answer)
    .replace(/\{name\}/g, name);
}

export function replyFor(turn, result, name) {
  if (turn.replyAnswer && result?.capture) return fill(turn.replyAnswer, { name, answer: result.capture });
  return fill(turn.reply, { name });
}

// What the character says when an answer needs another go.
export function coachLine(turn, reason, name) {
  const example = fill(turn.example, { name });
  if (turn.coach) return `${fill(turn.coach, { name })} Like this: ${example}`;
  if (reason === 'needs') return `Try saying "${turn.needs[0]}". Like this: ${example}`;
  return `Can you say a whole sentence? Like this: ${example}`;
}

// How many of a sentence's words were heard, for "Say it like me" without a recorder.
export function matchWords(target, heard) {
  const want = normEn(target).split(' ').filter(Boolean);
  const got = new Set(normEn(heard).split(' ').filter(Boolean));
  const hits = want.map(w => got.has(w));
  return { hits, share: want.length ? hits.filter(Boolean).length / want.length : 0 };
}

// ---------- Listening for longer: joining the recogniser's pieces ----------

// Chrome hands back what it heard in pieces. On some Android phones each piece repeats the one before
// ("I like", "I like cricket", ...), so a piece that starts with the last one replaces it.
export class Transcript {
  constructor() { this.done = []; this.session = []; this.interim = ''; }
  update(results) {
    const finals = [];
    let interim = '';
    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      const t = (r[0]?.transcript || '').trim();
      if (!t) continue;
      if (r.isFinal) finals.push(t); else interim += (interim ? ' ' : '') + t;
    }
    this.session = joinPieces(finals);
    this.interim = interim;
  }
  endSession() {
    this.done = joinPieces([...this.done, ...this.session, ...(this.interim ? [this.interim] : [])]);
    this.session = [];
    this.interim = '';
  }
  text() { return [...this.done, ...this.session, this.interim].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim(); }
}

function joinPieces(pieces) {
  const out = [];
  for (const p of pieces) {
    const n = normEn(p);
    if (!n) continue;
    const last = out.length ? normEn(out[out.length - 1]) : '';
    if (last && (n === last || n.startsWith(last + ' '))) out[out.length - 1] = p;
    else if (last && last.startsWith(n)) continue;
    else out.push(p);
  }
  return out;
}

// ---------- Speak for 30 seconds: time and word goals ----------

// The time grows once a child reaches the word goal three times at the current length.
export const SPEAK = {
  young: { lengths: [30, 45, 60], per30: 15 },
  older: { lengths: [30, 60, 90], per30: 25 },
};
export const HITS_TO_GROW = 3;

export function newTalk() {
  return { streak: 0, lastDay: null, daySecs: {}, chats: {}, topics: {}, sets: {}, speaks: [], level: 0, hits: 0 };
}

// Adds any missing parts to a child's talk progress, keeping the same object.
export function ensureTalk(p) {
  p.talk ||= newTalk();
  for (const [k, v] of Object.entries(newTalk())) if (p.talk[k] === undefined) p.talk[k] = v;
  return p.talk;
}

export function speakTarget(talk, mode) {
  const s = SPEAK[mode] || SPEAK.older;
  const level = Math.min(talk.level || 0, s.lengths.length - 1);
  const seconds = s.lengths[level];
  return {
    level, seconds,
    goalWords: Math.round((s.per30 * seconds) / 30),
    hits: talk.hits || 0,
    last: level === s.lengths.length - 1,
    nextSeconds: s.lengths[level + 1] || null,
  };
}

export const per30 = (words, seconds) => (seconds >= 10 ? Math.round((words * 30) / seconds) : null);

export function addSeconds(talk, secs, now = Date.now()) {
  if (!(secs > 0)) return;
  const k = dayKey(now);
  talk.daySecs[k] = Math.round((talk.daySecs[k] || 0) + secs);
  const keys = Object.keys(talk.daySecs);
  if (keys.length > 120) {
    const keep = new Set(Array.from({ length: 120 }, (_, i) => dayKey(now - i * DAY)));
    for (const key of keys) if (!keep.has(key)) delete talk.daySecs[key];
  }
}

export function weekSeconds(talk, now = Date.now()) {
  let s = 0;
  for (let i = 0; i < 7; i++) s += talk.daySecs?.[dayKey(now - i * DAY)] || 0;
  return s;
}

export function markTalkDay(talk, now = Date.now()) {
  const today = dayKey(now);
  if (talk.lastDay === today) return;
  talk.streak = talk.lastDay === dayKey(now - DAY) ? (talk.streak || 0) + 1 : 1;
  talk.lastDay = today;
}

export function talkStreak(talk, now = Date.now()) {
  if (!talk?.lastDay) return 0;
  return talk.lastDay === dayKey(now) || talk.lastDay === dayKey(now - DAY) ? talk.streak || 0 : 0;
}

// Saves a "speak for 30 seconds" try. Returns what to celebrate.
export function recordSpeak(talk, mode, { topic, seconds, words, text = '', counted = true }, now = Date.now()) {
  const target = speakTarget(talk, mode);
  const t = (talk.topics[topic] ||= { times: 0, best: 0, last: 0 });
  const newBest = counted && words > (t.best || 0) && (t.times || 0) > 0;
  t.times = (t.times || 0) + 1;
  t.last = now;
  if (counted) t.best = Math.max(t.best || 0, words);
  talk.speaks.push({ at: now, topic, seconds: Math.round(seconds), words: counted ? words : null, text: String(text).slice(0, 1500) });
  if (talk.speaks.length > 60) talk.speaks.splice(0, talk.speaks.length - 60);
  addSeconds(talk, seconds, now);
  markTalkDay(talk, now);
  const goalMet = counted && seconds >= target.seconds * 0.9 && words >= target.goalWords;
  let grew = false;
  if (goalMet) {
    talk.hits = (talk.hits || 0) + 1;
    if (talk.hits >= HITS_TO_GROW && !target.last) {
      talk.level = target.level + 1;
      talk.hits = 0;
      grew = true;
    }
  }
  return { goalMet, grew, newBest, target, next: speakTarget(talk, mode) };
}

export function recordChat(talk, id, { words = 0, secs = 0 } = {}, now = Date.now()) {
  const c = (talk.chats[id] ||= { times: 0, last: 0, words: 0 });
  c.times++;
  c.last = now;
  c.words = Math.max(c.words || 0, words);
  addSeconds(talk, secs, now);
  markTalkDay(talk, now);
}

export function recordSentence(talk, setId, index, secs = 0, now = Date.now()) {
  const s = (talk.sets[setId] ||= { done: [], last: 0 });
  if (!s.done.includes(index)) s.done.push(index);
  s.last = now;
  addSeconds(talk, secs, now);
  markTalkDay(talk, now);
}

// ---------- Today's talk: a few sentences, one chat and one topic ----------

const leastRecent = (list, seen) =>
  list.find(x => !seen[x.id]?.times && !seen[x.id]?.last) ||
  [...list].sort((a, b) => (seen[a.id]?.last || 0) - (seen[b.id]?.last || 0))[0] || null;

export function pickToday(talkContent, talk, mode) {
  const chats = forLevel(talkContent.chats, mode);
  const topics = forLevel(talkContent.topics, mode);
  const sets = forLevel(talkContent.sets, mode);
  const count = mode === 'young' ? 3 : 4;
  const set = sets.find(s => (talk.sets[s.id]?.done.length || 0) < s.sentences.length) ||
    [...sets].sort((a, b) => (talk.sets[a.id]?.last || 0) - (talk.sets[b.id]?.last || 0))[0] || null;
  let idx = [];
  if (set) {
    const done = talk.sets[set.id]?.done || [];
    idx = set.sentences.map((_, i) => i).filter(i => !done.includes(i)).slice(0, count);
    if (idx.length < count) idx = [...idx, ...set.sentences.map((_, i) => i).filter(i => !idx.includes(i))].slice(0, count);
  }
  return { set, idx, chat: leastRecent(chats, talk.chats), topic: leastRecent(topics, talk.topics) };
}
