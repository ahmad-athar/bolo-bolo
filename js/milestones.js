// Milestones: words learned, streaks, units finished, stories read and English talk.
// A child's earned milestones are kept on their profile as { id: time earned }, e.g.
// { 'es-words-50': 1765700000000 }, and travel with the family account.
// Nothing here touches the browser, so the tests can run it directly.

export const STEPS = {
  words: [10, 25, 50, 100, 150, 200, 250, 300, 400, 500],
  mastered: [10, 25, 50, 100, 200, 300, 400, 500],
  streak: [3, 7, 14, 30, 50, 100, 200, 365],
  stories: [1, 3, 6, 12],
  chats: [1, 5, 10, 25, 50, 100],
  minutes: [10, 30, 60, 120, 300, 600],
};

// Where each kind of milestone gets its number from in the stats passed to reached().
const VALUE = { words: 'learned', mastered: 'mastered', streak: 'streak', stories: 'stories', chats: 'chats', minutes: 'minutes' };

export const ICON = { words: '📚', mastered: '⭐', streak: '🔥', unit: '🏁', stories: '📖', chats: '💬', minutes: '⏱️' };

// Which one to make the most fuss about when several arrive together.
const RANK = { unit: 6, streak: 5, words: 4, mastered: 3, stories: 2, chats: 1, minutes: 0 };

export function parseId(id) {
  const [course, kind, n] = String(id).split('-');
  return { id, course, kind, n: Number(n) };
}

// s is one subject's stats:
//   a course: { course: 'es', learned, mastered, streak, stories, units: [{ n, done }] }
//   English talk: { course: 'talk', streak, chats, minutes }
export function reached(s) {
  const out = [];
  for (const [kind, key] of Object.entries(VALUE)) {
    if (typeof s[key] !== 'number') continue;
    for (const n of STEPS[kind]) if (s[key] >= n) out.push(parseId(`${s.course}-${kind}-${n}`));
  }
  for (const u of s.units || []) if (u.done) out.push(parseId(`${s.course}-unit-${u.n}`));
  return out;
}

// The next few milestones to aim for, nearest first.
export function upcoming(s, earned = {}) {
  const out = [];
  for (const [kind, key] of Object.entries(VALUE)) {
    if (typeof s[key] !== 'number') continue;
    const n = STEPS[kind].find(x => x > s[key] && !earned[`${s.course}-${kind}-${x}`]);
    if (n) out.push({ ...parseId(`${s.course}-${kind}-${n}`), togo: n - s[key], share: s[key] / n });
  }
  const u = (s.units || []).find(x => !x.done && x.total);
  if (u) out.push({ ...parseId(`${s.course}-unit-${u.n}`), togo: u.total - u.learned, share: u.learned / u.total, theme: u.theme });
  return out.sort((a, b) => b.share - a.share);
}

export const byRank = (a, b) => (RANK[b.kind] ?? -1) - (RANK[a.kind] ?? -1) || b.n - a.n;

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Words for a milestone. subject: 'Spanish', 'Arabic' or 'English'; theme: the unit's theme.
//   title: for lists ("100 Spanish words learned")
//   did: what the child did, after their name ("learned 100 Spanish words!")
export function describe(m, { subject = '', theme = '' } = {}) {
  const n = m.n;
  const icon = ICON[m.kind] || '🏅';
  switch (m.kind) {
    case 'words': return { icon, title: `${n} ${subject} words learned`, did: `learned ${n} ${subject} words!` };
    case 'mastered': return { icon, title: `${n} ${subject} words mastered`, did: `mastered ${n} ${subject} words!` };
    case 'streak':
      return m.course === 'talk'
        ? { icon: '🗣️', title: `${n} days of English talk in a row`, did: `talked in English ${n} days in a row!` }
        : { icon, title: `${n} days of ${subject} in a row`, did: `practised ${subject} ${n} days in a row!` };
    case 'unit': return {
      icon, title: `Finished ${subject} Unit ${n}${theme ? `: ${theme}` : ''}`,
      did: `finished Unit ${n}${theme ? ` (${theme})` : ''} in ${subject}!`,
    };
    case 'stories': return n === 1
      ? { icon, title: `First ${subject} story read`, did: `read a whole story in ${subject}!` }
      : { icon, title: `${n} ${subject} stories read`, did: `read ${n} stories in ${subject}!` };
    case 'chats': return n === 1
      ? { icon, title: 'First English chat', did: 'finished a whole chat in English!' }
      : { icon, title: `${plural(n, 'English chat', 'English chats')} finished`, did: `finished ${n} chats in English!` };
    case 'minutes': return { icon, title: `${n} minutes of English talk`, did: `spoke English for ${n} minutes!` };
    default: return { icon: '🏅', title: 'A new milestone', did: 'reached a new milestone!' };
  }
}

// What still needs doing, for the "Coming up" list.
export function togoText(m) {
  switch (m.kind) {
    case 'words': case 'mastered': return `${plural(m.togo, 'word', 'words')} to go`;
    case 'streak': return `${plural(m.togo, 'more day', 'more days')}`;
    case 'unit': return `${plural(m.togo, 'word', 'words')} to go`;
    case 'stories': return `${plural(m.togo, 'more story', 'more stories')}`;
    case 'chats': return `${plural(m.togo, 'more chat', 'more chats')}`;
    case 'minutes': return `${plural(m.togo, 'more minute', 'more minutes')}`;
    default: return '';
  }
}

// Records newly reached milestones. A profile from before milestones existed gets everything
// it has already reached quietly, so the first lesson after the update isn't a flood of them.
// Returns the new ones, most important first.
export function award(p, list, now = Date.now()) {
  if (!p.badges) {
    p.badges = {};
    for (const m of list) p.badges[m.id] = now;
    return [];
  }
  const fresh = list.filter(m => !p.badges[m.id]);
  for (const m of fresh) p.badges[m.id] = now;
  return fresh.sort(byRank);
}
