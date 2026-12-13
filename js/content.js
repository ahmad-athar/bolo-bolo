// Loads the course from the CSV files exported from the Spanish A1 word list spreadsheet.
import { csvToObjects } from './csv.js';
import { buildTalk } from './talk.js';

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
  const [wordsText, unitsText, storiesText, chats, topics, sentences] = await Promise.all([
    getText(base + 'words.csv', true),
    getText(base + 'units.csv', false),
    optional('stories.csv'),
    optional('talk-chats.csv'),
    optional('talk-topics.csv'),
    optional('talk-sentences.csv'),
  ]);
  const content = buildContent(wordsText, unitsText, storiesText);
  // English speaking practice (the Talk section).
  content.talk = buildTalk(chats, topics, sentences);
  return content;
}

// Column names match the spreadsheet's header row.
export function buildContent(wordsText, unitsText = '', storiesText = '') {
  const words = csvToObjects(wordsText)
    .map(w => ({
      id: w['ID'],
      unit: Number(w['Unit']),
      es: w['Spanish'],
      en: w['English'],
      pic: w['Picture'],
      forYoung: (w['For'] || '').toLowerCase().startsWith('both'),
      exEs: w['Example (Spanish)'],
      exEn: w['Example (English)'],
      // Up to three example sentences, shown under each new word.
      examples: [
        [w['Example (Spanish)'], w['Example (English)']],
        [w['Example 2 (Spanish)'], w['Example 2 (English)']],
        [w['Example 3 (Spanish)'], w['Example 3 (English)']],
      ].filter(([es]) => es).map(([es, en]) => ({ es, en: en || '' })),
      note: w['Note'],
    }))
    .filter(w => w.id && w.es && w.en && Number.isFinite(w.unit) && w.unit > 0);

  const unitInfo = new Map(
    csvToObjects(unitsText)
      .filter(u => /^\d+$/.test(u['Unit'] || ''))
      .map(u => [Number(u['Unit']), { theme: u['Theme'], canDo: u['Can do by the end'] }])
  );
  const unitNumbers = [...new Set(words.map(w => w.unit))].sort((a, b) => a - b);
  const units = unitNumbers.map(n => ({ n, theme: unitInfo.get(n)?.theme || `Unit ${n}`, canDo: unitInfo.get(n)?.canDo || '' }));

  // Keep the spreadsheet's order within each unit, and units in number order.
  words.sort((a, b) => a.unit - b.unit);
  return { words, units, byId: new Map(words.map(w => [w.id, w])), stories: buildStories(storiesText) };
}

// Stories come from the Stories tab: one row per line of the story, then its questions.
// Returns a Map of unit number -> { title, pages: [{ n, scene, lines: [{ who, es, en }] }], questions: [...] }
export function buildStories(text) {
  const stories = new Map();
  for (const r of csvToObjects(text || '')) {
    const unit = Number(r['Unit']);
    if (!Number.isFinite(unit) || unit <= 0 || !r['Spanish']) continue;
    if (!stories.has(unit)) stories.set(unit, { unit, title: r['Story'] || `Unit ${unit} story`, pages: [], questions: [] });
    const st = stories.get(unit);
    const kind = (r['Kind'] || '').toLowerCase();
    if (kind.startsWith('q')) {
      const options = [r['Answer'], r['Wrong answer 1'], r['Wrong answer 2']].filter(Boolean);
      if (r['Answer'] && options.length >= 2) st.questions.push({ es: r['Spanish'], en: r['English'] || '', answer: r['Answer'], options });
    } else {
      const n = Number(r['Page']) || (st.pages.length ? st.pages[st.pages.length - 1].n : 1);
      let page = st.pages.find(p => p.n === n);
      if (!page) { page = { n, scene: r['Scene'] || '', lines: [] }; st.pages.push(page); }
      page.lines.push({ who: r['Who'] || '', es: r['Spanish'], en: r['English'] || '' });
    }
  }
  for (const st of stories.values()) st.pages.sort((a, b) => a.n - b.n);
  return stories;
}
