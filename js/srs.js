// Spaced repetition: each word sits in a box from 1 to 5.
// A right answer moves it up one box (at most once a day) and pushes its next review further away.
// A wrong answer drops it two boxes and brings it back the next day.
// A word is "mastered" in box 5, which it can only reach after a correct answer a week after the last one.

export const DAY = 24 * 60 * 60 * 1000;
export const MASTERED_BOX = 5;
// Days until the next review after moving into each box.
const WAIT_AFTER = { 2: 1, 3: 3, 4: 7, 5: 21 };
const WAIT_WHEN_MASTERED = 60;

export function dayKey(now) {
  const d = new Date(now);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function startOfNextDay(now, days = 1) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

export function newCard() {
  return { box: 0, due: 0, introduced: null, seen: 0, right: 0, wrong: 0, lastUp: null };
}

export function introduce(card, now) {
  if (!card.introduced) card.introduced = now;
  if (card.box < 1) { card.box = 1; card.due = now; }
  return card;
}

// practice: the child chose to redo a word that isn't due yet. A right answer is counted but
// doesn't move the word up early (that would spoil the spacing); a wrong answer still counts.
export function grade(card, correct, now, { practice = false } = {}) {
  if (practice && correct && card.introduced && card.due > now) {
    card.seen++;
    card.right++;
    return card;
  }
  if (!card.introduced) introduce(card, now);
  card.seen++;
  const today = dayKey(now);
  if (correct) {
    card.right++;
    if (card.lastUp !== today) {
      if (card.box >= MASTERED_BOX) {
        card.due = startOfNextDay(now, WAIT_WHEN_MASTERED);
      } else {
        card.box = Math.min(MASTERED_BOX, Math.max(1, card.box) + 1);
        card.due = startOfNextDay(now, WAIT_AFTER[card.box]);
      }
      card.lastUp = today;
    } else if (card.due <= now) {
      // Already moved (or dropped) today: see it again tomorrow.
      card.due = startOfNextDay(now, 1);
    }
  } else {
    card.wrong++;
    card.box = Math.max(1, card.box - 2);
    card.due = startOfNextDay(now, 1);
    card.lastUp = today; // no moving up again today
  }
  return card;
}

export const isMastered = card => !!card && card.box >= MASTERED_BOX;
export const isLearned = card => !!card && !!card.introduced;
export const isDue = (card, now) => !!card && !!card.introduced && card.due <= now;
