// Loads the course from the CSV files exported from the Spanish A1 word list spreadsheet.
import { csvToObjects } from './csv.js';

async function getText(url, required) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) {
    if (required) throw new Error(`Could not load ${url} (${res.status})`);
    return '';
  }
  return res.text();
}

export async function loadContent(base = './content/') {
  const [wordsText, unitsText] = await Promise.all([
    getText(base + 'words.csv', true),
    getText(base + 'units.csv', false),
  ]);
  return buildContent(wordsText, unitsText);
}

// Column names match the spreadsheet's header row.
export function buildContent(wordsText, unitsText = '') {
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
  return { words, units, byId: new Map(words.map(w => [w.id, w])) };
}
