// Puts together a phone's progress and the family account's copy.
//
// Every rule here gives the same answer whichever copy comes first, so two phones that sync
// in any order end up with the same progress:
//   - a word keeps whichever copy has been practised more;
//   - a streak keeps the copy with the latest day (and the longer streak on the same day);
//   - stories, chats, topics and sentence sets keep everything either copy has done;
//   - a child's name, animal and lesson type keep the latest edit;
//   - milestones are kept once earned, with the earliest date;
//   - a child removed on one phone is removed everywhere.
// Nothing in this file touches the browser, so the tests can run it directly.

// ---------- Small helpers ----------

// JSON with keys in a fixed order, so the same progress always gives the same text.
export function stable(v) {
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).sort().filter(k => v[k] !== undefined)
      .map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
  }
  return JSON.stringify(v === undefined ? null : v);
}

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

// Compares two lists of numbers, first item first: 1 if a is bigger, -1 if b is, 0 if equal.
function cmp(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
  return 0;
}

// Ties between different copies are settled by their text, so every phone settles them the same way.
const byText = (a, b) => { const x = stable(a), y = stable(b); return x === y ? 0 : x > y ? 1 : -1; };

// "2026-12-14" (or "2026-12-9") as a number that sorts by date.
export function dayNum(key) {
  const [y, m, d] = String(key || '').split('-').map(Number);
  return y && m && d ? y * 10000 + m * 100 + d : 0;
}

// Days since 1970 for "2026-12-14", so the gap between two days can be counted.
function dayIndex(key) {
  const [y, m, d] = String(key || '').split('-').map(Number);
  return y && m && d ? Math.round(Date.UTC(y, m - 1, d) / 86400000) : 0;
}

function parse(text) {
  if (typeof text !== 'string' || !text) return null;
  try { return JSON.parse(text); } catch { return null; }
}

export const sameName = (a, b) => {
  const n = s => String(s || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
  return !!n(a) && n(a) === n(b);
};

// ---------- Words ----------

// A word's progress as short text: "box|due|introduced|seen|right|wrong|lastUp".
export function cardToText(c) {
  return [num(c.box), num(c.due), c.introduced ? num(c.introduced) : '', num(c.seen), num(c.right), num(c.wrong), c.lastUp || ''].join('|');
}

export function textToCard(text) {
  const [box, due, introduced, seen, right, wrong, lastUp] = String(text).split('|');
  return {
    box: num(box), due: num(due), introduced: introduced ? num(introduced) : null,
    seen: num(seen), right: num(right), wrong: num(wrong), lastUp: lastUp || null,
  };
}

// A word the child has met. Untouched entries aren't worth saving.
export const usedCard = c => !!c && (!!c.introduced || num(c.seen) > 0);

// 1 if copy a should be kept, -1 if copy b, 0 if they're the same.
export function betterCard(a, b) {
  const r = cmp([num(a.seen), a.introduced ? 1 : 0, num(a.due)], [num(b.seen), b.introduced ? 1 : 0, num(b.due)]);
  if (r) return r;
  const x = cardToText(a), y = cardToText(b);
  return x === y ? 0 : x > y ? 1 : -1;
}

// ---------- Streaks and stories ----------

function cleanLog(l) {
  l = obj(l);
  return { streak: num(l.streak), lastDay: l.lastDay || null, stories: obj(l.stories) };
}

// Two copies of a streak. If a child kept the streak going on one phone and then carried on
// with another phone the next day, the two runs join up: 7 days on one phone up to yesterday
// and 1 day on the other today make 8.
export function joinStreaks(a, b) {
  const [late, early] = cmp([dayNum(a.lastDay), a.streak], [dayNum(b.lastDay), b.streak]) >= 0 ? [a, b] : [b, a];
  if (!late.lastDay) return { streak: 0, lastDay: null };
  if (!early.lastDay || !early.streak) return { streak: late.streak, lastDay: late.lastDay };
  const gap = dayIndex(late.lastDay) - dayIndex(early.lastDay);
  const streak = gap <= late.streak ? Math.max(late.streak, gap + early.streak) : late.streak;
  return { streak, lastDay: late.lastDay };
}

export function mergeLog(a, b) {
  a = cleanLog(a);
  b = cleanLog(b);
  const pick = joinStreaks(a, b);
  const stories = {};
  for (const unit of new Set([...Object.keys(a.stories), ...Object.keys(b.stories)])) {
    const x = a.stories[unit], y = b.stories[unit];
    const rank = s => [num(s.readAt), num(s.right), num(s.total)];
    stories[unit] = !x ? y : !y ? x : cmp(rank(x), rank(y)) >= 0 ? x : y;
  }
  return { streak: pick.streak, lastDay: pick.lastDay, stories };
}

// Each course's streak and stories. Spanish keeps its first home on the profile itself.
export function logsOf(p) {
  const out = { es: cleanLog({ streak: p.streak, lastDay: p.lastDay, stories: p.stories }) };
  for (const [course, log] of Object.entries(obj(p.courses))) if (course !== 'es') out[course] = cleanLog(log);
  return out;
}

function applyLogs(p, logs) {
  for (const [course, log] of Object.entries(logs)) {
    if (course === 'es') {
      p.streak = log.streak;
      p.lastDay = log.lastDay;
      p.stories = log.stories;
    } else {
      p.courses ||= {};
      p.courses[course] = Object.assign(p.courses[course] || {}, log);
    }
  }
}

// ---------- English talk ----------

const KEEP_DAYS = 120;
const KEEP_SPEAKS = 60;

function maxFields(a, b, fields) {
  const out = {};
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = obj(a[id]), y = obj(b[id]);
    out[id] = {};
    for (const f of fields) out[id][f] = Math.max(num(x[f]), num(y[f]));
  }
  return out;
}

export function mergeTalk(a, b) {
  a = obj(a);
  b = obj(b);
  const day = mergeLog({ streak: a.streak, lastDay: a.lastDay }, { streak: b.streak, lastDay: b.lastDay });

  // Seconds spoken each day. Two phones may both have added to the same day, so keep the larger.
  const daySecs = {};
  const da = obj(a.daySecs), db = obj(b.daySecs);
  for (const k of new Set([...Object.keys(da), ...Object.keys(db)])) daySecs[k] = Math.max(num(da[k]), num(db[k]));
  const days = Object.keys(daySecs).sort((x, y) => dayNum(y) - dayNum(x));
  for (const k of days.slice(KEEP_DAYS)) delete daySecs[k];

  const sets = {};
  const sa = obj(a.sets), sb = obj(b.sets);
  for (const id of new Set([...Object.keys(sa), ...Object.keys(sb)])) {
    const x = obj(sa[id]), y = obj(sb[id]);
    const done = [...new Set([...(Array.isArray(x.done) ? x.done : []), ...(Array.isArray(y.done) ? y.done : [])])]
      .map(num).sort((p, q) => p - q);
    sets[id] = { done: [...new Set(done)], last: Math.max(num(x.last), num(y.last)) };
  }

  // Each "speak for 30 seconds" try, once, oldest first, keeping the latest 60.
  const seen = new Map();
  for (const s of [...(Array.isArray(a.speaks) ? a.speaks : []), ...(Array.isArray(b.speaks) ? b.speaks : [])]) {
    if (!s || typeof s !== 'object') continue;
    const k = stable(s);
    if (!seen.has(k)) seen.set(k, s);
  }
  const speaks = [...seen.values()].sort((x, y) => num(x.at) - num(y.at) || byText(x, y)).slice(-KEEP_SPEAKS);

  const lv = cmp([num(a.level), num(a.hits)], [num(b.level), num(b.hits)]) >= 0 ? a : b;
  return {
    streak: day.streak, lastDay: day.lastDay, daySecs,
    chats: maxFields(obj(a.chats), obj(b.chats), ['times', 'last', 'words']),
    topics: maxFields(obj(a.topics), obj(b.topics), ['times', 'best', 'last']),
    sets, speaks, level: num(lv.level), hits: num(lv.hits),
  };
}

// ---------- A child's name, animal and lesson type ----------

function info(k) {
  k = obj(k);
  return {
    name: String(k.name || 'Learner').slice(0, 30),
    mode: k.mode === 'young' ? 'young' : 'older',
    avatar: String(k.avatar || '🦁').slice(0, 16),
    edited: num(k.edited),
  };
}

function betterInfo(a, b) {
  return cmp([a.edited], [b.edited]) || byText(a, b);
}

const earliest = (a, b) => (a && b ? Math.min(a, b) : a || b || null);

// ---------- The whole family ----------

// data: this phone's saved data ({ profiles, progress, removed }). It is changed in place.
// cloud: { family, kids } as read from the account.
// Returns what changed here and what to write to the account.
export function mergeAccount(data, cloud) {
  const res = { changed: false, renames: [], removed: [], added: [], push: { family: {}, kids: {}, deletes: [] } };
  data.profiles ||= [];
  data.progress ||= {};
  data.removed ||= {};
  const ck = obj(obj(cloud?.family).kids);
  const docs = obj(cloud?.kids);
  const has = id => data.profiles.some(p => p.id === id);

  // 1. Children removed on another phone.
  for (const [id, k] of Object.entries(ck)) {
    if (obj(k).removed && has(id)) {
      data.profiles = data.profiles.filter(p => p.id !== id);
      delete data.progress[id];
      res.removed.push(id);
      res.changed = true;
    }
  }

  // 2. Children removed on this phone.
  for (const [id, at] of Object.entries(data.removed)) {
    if (ck[id] && !obj(ck[id]).removed) {
      res.push.family[id] = { removed: num(at) || 1 };
      res.push.deletes.push(id);
    } else if (docs[id]) {
      res.push.deletes.push(id);
    }
  }

  // 3. The same child added separately on this phone and another one: match them by name.
  const free = Object.entries(ck).filter(([id, k]) => !obj(k).removed && !has(id) && !data.removed[id]);
  for (const p of data.profiles) {
    if (ck[p.id]) continue;
    const i = free.findIndex(([, k]) => sameName(obj(k).name, p.name));
    if (i < 0) continue;
    const [id] = free.splice(i, 1)[0];
    res.renames.push([p.id, id]);
    data.progress[id] = data.progress[p.id] || {};
    delete data.progress[p.id];
    p.id = id;
    res.changed = true;
  }

  // 4. Children added on another phone.
  free.sort((x, y) => num(obj(x[1]).createdAt) - num(obj(y[1]).createdAt));
  for (const [id, k] of free) {
    // No milestones yet: the phone records what this child has already reached without a fuss.
    data.profiles.push({ id, ...info(k), createdAt: num(obj(k).createdAt) || null, streak: 0, lastDay: null });
    data.progress[id] ||= {};
    res.added.push(info(k).name);
    res.changed = true;
  }

  // 5. Each child's progress.
  for (const p of data.profiles) {
    const k = ck[p.id] ? obj(ck[p.id]) : null;
    const doc = obj(docs[p.id]);

    // Name, animal and lesson type.
    if (k) {
      const theirs = info(k), mine = info(p);
      if (betterInfo(theirs, mine) > 0) {
        Object.assign(p, theirs);
        res.changed = true;
      }
      const created = earliest(num(p.createdAt), num(k.createdAt));
      if (created !== (p.createdAt || null)) { p.createdAt = created; res.changed = true; }
    }
    const now = { ...info(p), createdAt: p.createdAt || null };
    if (!k || stable({ ...info(k), createdAt: num(k.createdAt) || null }) !== stable(now)) res.push.family[p.id] = now;

    // Words.
    const prog = (data.progress[p.id] ||= {});
    const theirWords = obj(doc.words);
    for (const [wid, text] of Object.entries(theirWords)) {
      if (typeof text !== 'string') continue;
      const theirs = textToCard(text);
      if (!prog[wid]) { prog[wid] = theirs; res.changed = true; }
      else if (betterCard(theirs, prog[wid]) > 0) { Object.assign(prog[wid], theirs); res.changed = true; }
    }
    const words = {};
    for (const [wid, card] of Object.entries(prog)) {
      if (!usedCard(card)) continue;
      const text = cardToText(card);
      if (theirWords[wid] !== text) words[wid] = text;
    }

    // Streaks and stories.
    const mine = logsOf(p), theirs = obj(parse(doc.logs));
    const logs = {};
    for (const course of new Set([...Object.keys(mine), ...Object.keys(theirs)])) logs[course] = mergeLog(mine[course], theirs[course]);
    const logsText = stable(logs);
    if (logsText !== stable(mine)) { applyLogs(p, logs); res.changed = true; }

    // English talk.
    const theirTalk = parse(doc.talk);
    let talkText = null;
    if (p.talk || theirTalk) {
      const talk = mergeTalk(p.talk, theirTalk);
      talkText = stable(talk);
      if (!p.talk || stable(mergeTalk(p.talk, {})) !== talkText) {
        p.talk = Object.assign(p.talk || {}, talk);
        res.changed = true;
      }
    }

    // Milestones.
    const fields = {};
    const myBadges = p.badges && typeof p.badges === 'object' ? p.badges : null;
    const theirBadges = doc.badges && typeof doc.badges === 'object' && !Array.isArray(doc.badges) ? doc.badges : null;
    if (myBadges || theirBadges) {
      const badges = {};
      for (const id of new Set([...Object.keys(obj(myBadges)), ...Object.keys(obj(theirBadges))])) {
        const a = num(obj(myBadges)[id]), b = num(obj(theirBadges)[id]);
        if (a || b) badges[id] = a && b ? Math.min(a, b) : a || b;
      }
      if (!myBadges || stable(badges) !== stable(myBadges)) {
        p.badges = Object.assign(myBadges || {}, badges);
        res.changed = true;
      }
      const send = {};
      for (const [id, at] of Object.entries(badges)) if (num(obj(theirBadges)[id]) !== at) send[id] = at;
      if (Object.keys(send).length) fields.badges = send;
    }

    // A copy of the name, animal and lesson type goes with the child's own progress,
    // so the child's own phone never needs the family's list of children.
    if (stable(obj(doc.info)) !== stable(now)) fields.info = now;
    if (Object.keys(words).length) fields.words = words;
    if (logsText !== doc.logs) fields.logs = logsText;
    if (talkText && talkText !== doc.talk) fields.talk = talkText;
    if (Object.keys(fields).length) res.push.kids[p.id] = fields;
  }
  return res;
}

export const hasPush = push => !!(Object.keys(push.family).length || Object.keys(push.kids).length || push.deletes.length);

// A child's own phone: only that child's document, with the name and animal kept by the grown-ups.
// data holds just this child (id = kid). Returns what mergeAccount does, plus kidPush: the fields
// to write (never the name or animal, which the rules keep for grown-ups).
export function mergeChild(data, kidDoc, kid) {
  const doc = obj(kidDoc);
  const mine = (data.profiles || []).find(p => p.id === kid);
  const theirInfo = doc.info && typeof doc.info === 'object' ? doc.info : mine ? { ...info(mine), createdAt: mine.createdAt || null } : {};
  const res = mergeAccount(data, { family: { kids: { [kid]: theirInfo } }, kids: { [kid]: doc } });
  // Only grown-ups change a child's name, animal and lesson type, so their copy always wins here.
  const p = data.profiles.find(x => x.id === kid);
  if (p && doc.info && typeof doc.info === 'object') {
    const want = info(doc.info);
    if (stable(info(p)) !== stable(want)) { Object.assign(p, want); res.changed = true; }
  }
  const { info: _ignored, ...kidPush } = res.push.kids[kid] || {};
  res.kidPush = kidPush;
  return res;
}
