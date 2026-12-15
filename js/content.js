// Loads the courses from the CSV files exported from each course's word list spreadsheet.
// Every word has `target`: the word in the language being learned (Spanish or Arabic).
import { csvToObjects } from './csv.js';
import { buildTalk } from './talk.js';
import { COURSES } from './courses.js';
import { canType } from './text.js';
import { transliterate } from './arabic.js';

async function getText(url, required) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) {
    if (required) throw new Error(`Could not load ${url} (${res.status})`);
    return '';
  }
  return res.text();
}

export async function loadContent(base = './content/') {
  const optional = name => getText(base + name, false).catch(() => '');
  const courses = {};
  const loads = Object.values(COURSES).map(async c => {
    const [words, units, stories] = await Promise.all([
      // Spanish must load; another course that fails to load is just left out.
      c.id === 'es' ? getText(base + c.files.words, true) : optional(c.files.words),
      optional(c.files.units),
      optional(c.files.stories),
    ]);
    if (words) courses[c.id] = buildContent(words, units, stories, c);
  });
  const [chats, topics, sentences] = await Promise.all([
    optional('english-talk-chats.csv'),
    optional('english-talk-topics.csv'),
    optional('english-talk-sentences.csv'),
    ...loads,
  ]);
  // English speaking practice (the Talk section).
  return { courses, talk: buildTalk(chats, topics, sentences) };
}

// Column names match the spreadsheet's header row, with the course's language in them:
// "Spanish", "Example (Spanish)" or "Arabic", "Example (Arabic)".
export function buildContent(wordsText, unitsText = '', storiesText = '', course = COURSES.es) {
  const col = course.column;
  const letters = s => (course.letters ? transliterate(s) : '');
  const sentenceLetters = s => (course.letters ? transliterate(s, null, { sentence: true }) : '');
  const words = csvToObjects(wordsText)
    .map(w => {
      const target = w[col];
      const examples = [
        [w[`Example (${col})`], w['Example (English)']],
        [w[`Example 2 (${col})`], w['Example 2 (English)']],
        [w[`Example 3 (${col})`], w['Example 3 (English)']],
      ].filter(([t]) => t).map(([t, en]) => ({ target: t, en: (en || '').replace(/\s*\|\s*$/, ''), tr: sentenceLetters(t) }));
      return {
        id: w['ID'],
        unit: Number(w['Unit']),
        target,
        tr: course.letters ? (w['English letters'] || letters(target || '')) : '',
        en: w['English'],
        pic: w['Picture'],
        forYoung: (w['For'] || '').toLowerCase().startsWith('both'),
        exTarget: examples[0]?.target || '',
        // Up to three example sentences, shown under each new word.
        examples,
        note: w['Note'],
        typeable: canType(target || '', course.lang),
      };
    })
    .filter(w => w.id && w.target && w.en && Number.isFinite(w.unit) && w.unit > 0);

  const unitInfo = new Map(
    csvToObjects(unitsText)
      .filter(u => /^\d+$/.test(u['Unit'] || ''))
      .map(u => [Number(u['Unit']), { theme: u['Theme'], canDo: u['Can do by the end'] }])
  );
  const unitNumbers = [...new Set(words.map(w => w.unit))].sort((a, b) => a - b);
  const units = unitNumbers.map(n => ({ n, theme: unitInfo.get(n)?.theme || `Unit ${n}`, canDo: unitInfo.get(n)?.canDo || '' }));

  // Keep the spreadsheet's order within each unit, and units in number order.
  words.sort((a, b) => a.unit - b.unit);
  return {
    course: course.id,
    words,
    units,
    byId: new Map(words.map(w => [w.id, w])),
    stories: buildStories(storiesText, col, sentenceLetters),
  };
}

// Stories come from the Stories tab: one row per line of the story, then its questions.
// Returns a Map of unit number -> { title, pages: [{ n, scene, lines: [{ who, target, en, tr }] }], questions: [...] }
export function buildStories(text, col = 'Spanish', letters = () => '') {
  const stories = new Map();
  for (const r of csvToObjects(text || '')) {
    const unit = Number(r['Unit']);
    if (!Number.isFinite(unit) || unit <= 0 || !r[col]) continue;
    if (!stories.has(unit)) stories.set(unit, { unit, title: r['Story'] || `Unit ${unit} story`, pages: [], questions: [] });
    const st = stories.get(unit);
    const kind = (r['Kind'] || '').toLowerCase();
    if (kind.startsWith('q')) {
      const options = [r['Answer'], r['Wrong answer 1'], r['Wrong answer 2']].filter(Boolean);
      if (r['Answer'] && options.length >= 2) st.questions.push({ target: r[col], en: r['English'] || '', tr: letters(r[col]), answer: r['Answer'], options });
    } else {
      const n = Number(r['Page']) || (st.pages.length ? st.pages[st.pages.length - 1].n : 1);
      let page = st.pages.find(p => p.n === n);
      if (!page) { page = { n, scene: r['Scene'] || '', lines: [] }; st.pages.push(page); }
      page.lines.push({ who: r['Who'] || '', target: r[col], en: r['English'] || '', tr: letters(r[col]) });
    }
  }
  for (const st of stories.values()) st.pages.sort((a, b) => a.n - b.n);
  return stories;
}
