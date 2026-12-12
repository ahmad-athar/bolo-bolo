// Small CSV reader. Handles quoted fields, commas and line breaks inside quotes.
export function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
      continue;
    }
    if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(v => v.trim() !== ''));
}

// Turns CSV text into objects keyed by the header row.
export function csvToObjects(text) {
  const [header = [], ...rest] = parseCSV(text);
  const keys = header.map(h => h.trim());
  return rest.map(r => Object.fromEntries(keys.map((k, j) => [k, (r[j] ?? '').trim()])));
}
