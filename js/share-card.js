// Draws a milestone (or a progress summary) as a bright picture to send to friends,
// and hands it to the phone's share menu (WhatsApp and the rest) or saves it.
import { castInfo } from './characters.js';

export const SETUP_PAGE = 'https://ahmad-athar.github.io/bolo-bolo/setup.html';
const W = 1080;
const H = 1350; // 4:5, fits WhatsApp, Instagram and most chat apps without cropping
const FONT = '"Nunito", ui-rounded, "SF Pro Rounded", system-ui, -apple-system, Roboto, "Segoe UI", sans-serif';
const COLOURS = ['#ff4f9a', '#4da3ff', '#ffd23f', '#22c55e', '#f97316', '#a78bfa'];

// The same milestone always gets the same confetti.
function seeded(text) {
  let h = 2166136261;
  for (const ch of String(text)) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h >>>= 0) % 100000) / 100000;
  };
}

function characterImage(who, height) {
  const c = castInfo(who);
  const [, , vw, vh] = c.viewBox.split(' ').map(Number);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${c.viewBox}" width="${Math.round(height * vw / vh)}" height="${height}">${c.svg}</svg>`;
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  return img.decode().then(() => img, () => null);
}

// Splits text into lines that fit the width, shrinking the font if it would need too many.
function fitLines(ctx, text, maxWidth, size, minSize, maxLines, weight = 800) {
  for (let s = size; s >= minSize; s -= 4) {
    ctx.font = `${weight} ${s}px ${FONT}`;
    const lines = [];
    let line = '';
    for (const word of text.split(/\s+/)) {
      const tryLine = line ? `${line} ${word}` : word;
      if (ctx.measureText(tryLine).width <= maxWidth || !line) line = tryLine;
      else { lines.push(line); line = word; }
    }
    if (line) lines.push(line);
    if (lines.length <= maxLines || s - 4 < minSize) return { lines, size: s };
  }
  return { lines: [text], size: minSize };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function background(ctx, rand) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#d6ebff');
  g.addColorStop(0.55, '#fff3e0');
  g.addColorStop(1, '#ffe4ef');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Soft bubbles, as in the app.
  for (let i = 0; i < 16; i++) {
    ctx.beginPath();
    ctx.arc(rand() * W, rand() * H, 30 + rand() * 90, 0, Math.PI * 2);
    ctx.fillStyle = ['rgba(77,163,255,.16)', 'rgba(255,79,154,.13)', 'rgba(255,210,63,.2)', 'rgba(255,255,255,.55)'][i % 4];
    ctx.fill();
  }
  // Confetti.
  for (let i = 0; i < 70; i++) {
    // Kept above the writing, except a few down the sides.
    const side = i % 5 === 0, x = side ? (rand() < 0.5 ? rand() * 90 : W - rand() * 90) : rand() * W;
    const y = side ? 560 + rand() * 420 : rand() * 560, w = 12 + rand() * 16, h = 7 + rand() * 8;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rand() * Math.PI);
    ctx.fillStyle = COLOURS[i % COLOURS.length];
    roundRect(ctx, -w / 2, -h / 2, w, h, 3);
    ctx.fill();
    ctx.restore();
  }
}

function medal(ctx, cx, cy, icon) {
  // Two ribbon tails.
  [['#ff4f9a', -1], ['#4da3ff', 1]].forEach(([colour, side]) => {
    ctx.beginPath();
    ctx.moveTo(cx + side * 30, cy + 90);
    ctx.lineTo(cx + side * 135, cy + 215);
    ctx.lineTo(cx + side * 92, cy + 205);
    ctx.lineTo(cx + side * 75, cy + 248);
    ctx.lineTo(cx + side * -30, cy + 120);
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
  });
  // Rays.
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 16; i++) {
    ctx.rotate(Math.PI / 8);
    ctx.beginPath();
    ctx.moveTo(-26, 0);
    ctx.lineTo(0, -250);
    ctx.lineTo(26, 0);
    ctx.fillStyle = i % 2 ? 'rgba(255,210,63,.45)' : 'rgba(255,255,255,.6)';
    ctx.fill();
  }
  ctx.restore();
  const ring = ctx.createLinearGradient(cx - 180, cy - 180, cx + 180, cy + 180);
  ring.addColorStop(0, '#ffe066');
  ring.addColorStop(1, '#f59e0b');
  ctx.beginPath();
  ctx.arc(cx, cy, 175, 0, Math.PI * 2);
  ctx.fillStyle = ring;
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#b45309';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 135, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.font = `150px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(icon, cx, cy + 8);
}

function centred(ctx, text, y, { size, weight = 800, colour = '#2b2118', dir = 'ltr' }) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.direction = dir;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = colour;
  ctx.fillText(text, W / 2, y);
  ctx.direction = 'ltr';
}

// card: { key, icon, name, avatar, did, cheer, cheerDir, foot, stats?: [[icon, number, label]] }
// Resolves to a PNG blob.
export async function drawCard(card) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const rand = seeded(card.key);
  const [tito, lola] = await Promise.all([characterImage('Tito', 300), characterImage('Lola', 300)]);

  background(ctx, rand);

  // The app's name.
  ctx.font = `900 76px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 14;
  ctx.strokeStyle = '#fff';
  ctx.strokeText('Bolo Bolo', W / 2, 118);
  ctx.fillStyle = '#c2410c';
  ctx.fillText('Bolo Bolo', W / 2, 118);

  let y;
  if (card.stats) {
    // A progress picture: the child, then their numbers in three bubbles.
    ctx.font = `160px ${FONT}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(card.avatar, W / 2, 330);
    centred(ctx, card.name, 540, { size: 92 });
    const t = fitLines(ctx, card.did, 900, 60, 40, 2);
    t.lines.forEach((l, i) => centred(ctx, l, 630 + i * t.size * 1.2, { size: t.size, weight: 700, colour: '#5f5045' }));
    y = 630 + t.lines.length * t.size * 1.2 + 30;
    const boxW = 300, gap = 30, left = (W - card.stats.length * boxW - (card.stats.length - 1) * gap) / 2;
    card.stats.forEach(([icon, num, label], i) => {
      const x = left + i * (boxW + gap);
      roundRect(ctx, x, y, boxW, 230, 36);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = COLOURS[i % 3 === 0 ? 1 : i % 3 === 1 ? 0 : 2];
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.font = `800 84px ${FONT}`;
      ctx.fillStyle = '#2b2118';
      ctx.fillText(`${icon} ${num}`, x + boxW / 2, y + 110);
      const l = fitLines(ctx, label, boxW - 30, 36, 26, 2, 700);
      l.lines.forEach((line, j) => {
        ctx.font = `700 ${l.size}px ${FONT}`;
        ctx.fillStyle = '#5f5045';
        ctx.fillText(line, x + boxW / 2, y + 160 + j * l.size * 1.15);
      });
    });
    y += 330;
  } else {
    // A milestone: a medal, then "Sara learned 100 Spanish words!"
    medal(ctx, W / 2, 380, card.icon);
    centred(ctx, `${card.avatar} ${card.name}`, 725, { size: 84 });
    const t = fitLines(ctx, card.did, 920, 72, 44, 3);
    t.lines.forEach((l, i) => centred(ctx, l, 815 + i * t.size * 1.15, { size: t.size }));
    y = 815 + (t.lines.length - 1) * t.size * 1.15 + 105;
  }

  if (card.cheer) centred(ctx, card.cheer, Math.min(y, 1040), { size: 70, weight: 900, colour: '#c2410c', dir: card.cheerDir || 'ltr' });

  // Tito and Lola cheering from the bottom corners, and a line about the app between them.
  if (tito) ctx.drawImage(tito, 20, H - 310, tito.width, tito.height);
  if (lola) ctx.drawImage(lola, W - lola.width - 20, H - 310, lola.width, lola.height);
  roundRect(ctx, 300, H - 150, 480, 96, 48);
  ctx.fillStyle = 'rgba(255,255,255,.92)';
  ctx.fill();
  const foot = fitLines(ctx, card.foot, 440, 32, 22, 1, 700);
  foot.lines.forEach((l, i) => centred(ctx, l, H - 150 + 48 + (i - (foot.lines.length - 1) / 2) * foot.size * 1.1 + foot.size * 0.35,
    { size: foot.size, weight: 700, colour: '#5f5045' }));

  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}

const fileName = text => `bolo-bolo-${String(text).normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'milestone'}.png`;

export function canShareImages() {
  try {
    const f = new File([new Blob(['x'], { type: 'image/png' })], 'x.png', { type: 'image/png' });
    return !!navigator.canShare && navigator.canShare({ files: [f] });
  } catch {
    return false;
  }
}

// Opens the phone's share menu with the picture and a line of text.
// Resolves to 'shared', 'cancelled', or 'saved' when it had to save the picture instead.
export async function sharePicture(blob, name, text) {
  const file = new File([blob], fileName(name), { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
    }
  }
  savePicture(blob, name);
  return 'saved';
}

export function savePicture(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName(name);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
