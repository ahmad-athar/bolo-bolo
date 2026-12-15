// The app's two cartoon friends, Tito (blue) and Lola (pink), plus the other people in stories.

const TITO = `
  <path d="M84 30 C82 18 88 8 98 6" fill="none" stroke="#1e5fae" stroke-width="5" stroke-linecap="round"/>
  <circle cx="100" cy="6" r="8" fill="#ffd23f" stroke="#1e5fae" stroke-width="4"/>
  <path d="M22 104 C6 98 0 82 6 68" fill="none" stroke="#1e5fae" stroke-width="13" stroke-linecap="round"/>
  <path d="M22 104 C6 98 0 82 6 68" fill="none" stroke="#4da3ff" stroke-width="6" stroke-linecap="round"/>
  <path d="M140 110 C152 118 156 132 152 144" fill="none" stroke="#1e5fae" stroke-width="13" stroke-linecap="round"/>
  <path d="M140 110 C152 118 156 132 152 144" fill="none" stroke="#4da3ff" stroke-width="6" stroke-linecap="round"/>
  <ellipse cx="62" cy="176" rx="18" ry="9" fill="#1e5fae"/>
  <ellipse cx="106" cy="176" rx="18" ry="9" fill="#1e5fae"/>
  <path d="M84 28 C130 28 154 66 152 110 C150 150 122 174 84 174 C46 174 18 150 16 110 C14 66 38 28 84 28 Z" fill="#4da3ff" stroke="#1e5fae" stroke-width="5"/>
  <ellipse cx="84" cy="132" rx="42" ry="31" fill="#bfe0ff"/>
  <ellipse cx="64" cy="82" rx="15" ry="18" fill="#fff" stroke="#1e5fae" stroke-width="3"/>
  <ellipse cx="104" cy="82" rx="15" ry="18" fill="#fff" stroke="#1e5fae" stroke-width="3"/>
  <circle cx="67" cy="86" r="7.5" fill="#1b2340"/>
  <circle cx="107" cy="86" r="7.5" fill="#1b2340"/>
  <circle cx="70" cy="82" r="2.6" fill="#fff"/>
  <circle cx="110" cy="82" r="2.6" fill="#fff"/>
  <ellipse cx="46" cy="106" rx="9" ry="5.5" fill="#ff8fb8" opacity=".75"/>
  <ellipse cx="122" cy="106" rx="9" ry="5.5" fill="#ff8fb8" opacity=".75"/>
  <path d="M68 106 Q84 124 100 106 Z" fill="#7a2343" stroke="#1e5fae" stroke-width="3" stroke-linejoin="round"/>
  <path d="M76 113 Q84 120 92 113 Q84 109 76 113 Z" fill="#ff7aa8"/>`;

const LOLA = `
  <path d="M20 112 C8 120 4 136 10 148" fill="none" stroke="#c2387e" stroke-width="13" stroke-linecap="round"/>
  <path d="M20 112 C8 120 4 136 10 148" fill="none" stroke="#ff8cc6" stroke-width="6" stroke-linecap="round"/>
  <path d="M146 106 C162 98 166 82 160 68" fill="none" stroke="#c2387e" stroke-width="13" stroke-linecap="round"/>
  <path d="M146 106 C162 98 166 82 160 68" fill="none" stroke="#ff8cc6" stroke-width="6" stroke-linecap="round"/>
  <ellipse cx="62" cy="176" rx="18" ry="9" fill="#c2387e"/>
  <ellipse cx="106" cy="176" rx="18" ry="9" fill="#c2387e"/>
  <path d="M84 34 C128 34 154 70 154 112 C154 152 124 174 84 174 C44 174 14 152 14 112 C14 70 40 34 84 34 Z" fill="#ff8cc6" stroke="#c2387e" stroke-width="5"/>
  <path d="M84 30 L56 14 C47 9 39 17 41 26 L47 44 Z" fill="#ff4f9a" stroke="#c2387e" stroke-width="4" stroke-linejoin="round"/>
  <path d="M84 30 L112 14 C121 9 129 17 127 26 L121 44 Z" fill="#ff4f9a" stroke="#c2387e" stroke-width="4" stroke-linejoin="round"/>
  <circle cx="84" cy="32" r="9" fill="#ffd23f" stroke="#c2387e" stroke-width="4"/>
  <path d="M50 76 l-7 -6 M56 72 l-3 -9 M112 72 l3 -9 M118 76 l7 -6" stroke="#c2387e" stroke-width="3.5" stroke-linecap="round"/>
  <ellipse cx="64" cy="90" rx="14" ry="17" fill="#fff" stroke="#c2387e" stroke-width="3"/>
  <ellipse cx="104" cy="90" rx="14" ry="17" fill="#fff" stroke="#c2387e" stroke-width="3"/>
  <circle cx="62" cy="94" r="7.5" fill="#3a1830"/>
  <circle cx="102" cy="94" r="7.5" fill="#3a1830"/>
  <circle cx="65" cy="90" r="2.6" fill="#fff"/>
  <circle cx="105" cy="90" r="2.6" fill="#fff"/>
  <ellipse cx="44" cy="114" rx="10" ry="6" fill="#ff4f9a" opacity=".45"/>
  <ellipse cx="124" cy="114" rx="10" ry="6" fill="#ff4f9a" opacity=".45"/>
  <path d="M66 114 Q84 136 102 114 Z" fill="#8a1d4f" stroke="#c2387e" stroke-width="3" stroke-linejoin="round"/>
  <path d="M74 123 Q84 131 94 123 Q84 118 74 123 Z" fill="#ffb3d1"/>`;

// Who is who: picture, colour of their speech bubble, and how high their voice is.
const CAST = {
  tito: { name: 'Tito', svg: TITO, viewBox: '-14 -6 188 196', tone: 'blue', pitch: 1.15 },
  lola: { name: 'Lola', svg: LOLA, viewBox: '-14 -10 188 196', tone: 'pink', pitch: 1.45 },
  maestra: { name: 'La maestra', emoji: '👩‍🏫', tone: 'gold', pitch: 1.0 },
  ninos: { name: 'Los niños', emoji: '👧👦', tone: 'green', pitch: 1.3 },
};

// Works out who is speaking from the Who column, in English, Spanish or Arabic.
export function castKey(who) {
  const w = String(who || '').toLowerCase().replace(/[\u064B-\u0652\u0670]/g, '');
  if (w.includes('tito') || w.includes('تيتو')) return 'tito';
  if (w.includes('lola') || w.includes('لولا')) return 'lola';
  if (w.includes('maestr') || w.includes('teacher') || w.includes('معلم')) return 'maestra';
  if (w.includes('niñ') || w.includes('nin') || w.includes('children') || w.includes('أطفال')) return 'ninos';
  return null;
}

// Tito and Lola always have their own names; the teacher and the children are called what the story calls them.
export const castInfo = who => {
  const c = CAST[castKey(who)];
  if (!c) return { name: who || '', emoji: '🗣️', tone: 'gold', pitch: 1.0 };
  return c.svg || !who ? c : { ...c, name: who };
};

// Tito or Lola as an SVG picture address. They are shown with <img>, not drawn into the page, because
// dark-mode add-ons such as Dark Reader recolour shapes drawn in the page and turn the two friends dark,
// but leave pictures alone.
const srcs = {};
export function characterSrc(key) {
  const c = CAST[key];
  if (!c?.svg) return '';
  return (srcs[key] ||= 'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${c.viewBox}" width="188" height="196">${c.svg}</svg>`));
}

// A picture of a character. Decorative unless a label is given.
export function characterHTML(who, cls = 'char', label = '') {
  const c = castInfo(who);
  const key = castKey(who);
  if (c.svg) {
    const alt = label ? `alt="${label}"` : 'alt="" aria-hidden="true"';
    return `<img class="${cls} char-${key}" src="${characterSrc(key)}" ${alt} draggable="false">`;
  }
  const aria = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
  return `<span class="${cls} char-emoji char-${key || 'other'}" ${aria}>${c.emoji}</span>`;
}
