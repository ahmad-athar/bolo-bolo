// Bolo Bolo — Spanish and Arabic lessons and English speaking practice for children.
// Screens, lessons and the grown-ups page.
import { loadContent } from './content.js';
import { COURSES } from './courses.js';
import { talkStreak } from './talk.js';
import * as store from './store.js';
import { buildSession, poolFor } from './lesson.js';
import { grade, introduce, isMastered, isLearned, isDue } from './srs.js';
import { speak, stopSpeaking, initVoices, voiceInfo, canListen, listen, setEnglish } from './speech.js';
import { characterHTML, castInfo, castKey } from './characters.js';
import { esc, checkTyped, checkSpoken } from './text.js';
import { initTalk, talkHomeHTML, talkAction, stopTalk, endPlan, talkParentsHTML, fillRecordings } from './talk-ui.js';
import { deleteRecordings, renameRecordings } from './recorder.js';
import * as sync from './sync.js';
import * as ms from './milestones.js';
import { sameName } from './merge.js';
import { drawCard, sharePicture, savePicture, canShareImages, SETUP_PAGE } from './share-card.js';

const app = document.getElementById('app');
const AVATARS = ['🦁', '🐼', '🦊', '🐸', '🐯', '🐨', '🦄', '🐧'];

// Inside another page (such as a preview), the microphone, downloads and offline mode are blocked.
const framed = (() => { try { return window.self !== window.top; } catch { return true; } })();
const micOK = () => !framed && canListen();
// The family account works in the installed app (and on a test computer), not inside a preview.
const accountOK = () => !framed && sync.hostOK();
// A child's own phone, linked with a code: only that child, and no family controls.
const childMode = () => accountOK() && sync.childPhone();
// Installed on an Android phone. Google's sign-in window can't hand its answer back to an installed
// app there (it closes without signing in), so Google sign-in happens in Chrome instead. Chrome and
// the installed app share the same storage, so the app is signed in too.
const installedApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const googleInChrome = () => installedApp() && /Android/i.test(navigator.userAgent);
const chromeLink = extra => `intent://${location.host}${location.pathname}${extra}#Intent;scheme=https;package=com.android.chrome;end`;
let cameToSignIn = false; // this page was opened from the installed app to sign in with Google

let all = null; // every course, plus the English talk content
let C = COURSES.es; // the course on screen
let content = null; // that course's words, units and stories
let screen = 'loading';
let current = null; // id of the child whose page is open
let lesson = null;
let story = null; // the story being read, if any
let userActed = false;
['pointerdown', 'keydown'].forEach(t => window.addEventListener(t, () => { userActed = true; }, { capture: true, passive: true }));

function useCourse(id) {
  C = COURSES[id] && all.courses[id] ? COURSES[id] : COURSES.es;
  content = all.courses[C.id];
}

const word = id => content.byId.get(id);
// "tengo … años" can't be read out as it stands, so the voice reads the example instead.
const voiceText = w => (/\s…\s/.test(w.target) && w.exTarget ? w.exTarget : w.target);
// Speaks in the language of the course on screen.
const sayT = (text, opts = {}) => speak(text, { lang: C.lang, ...opts });
const letters = () => !!C.letters && store.settings().arLetters !== false;

// A word or sentence in the course's language, with English letters underneath for Arabic.
function tl(text, tr = '', cls = '') {
  const t = `<span class="tl${cls ? ' ' + cls : ''}" lang="${C.lang}" dir="${C.dir}">${esc(text)}</span>`;
  return letters() && tr ? `<span class="tl-pair">${t}<span class="tr" lang="en">${esc(tr)}</span></span>` : t;
}
// Inline, for feedback lines: the word only.
const tlInline = text => `<span class="tl" lang="${C.lang}" dir="${C.dir}">${esc(text)}</span>`;
const bestStreak = p => Math.max(store.currentStreak(p), store.currentStreak(p, Date.now(), 'ar'), talkStreak(p.talk));
const choose = arr => arr[Math.floor(Math.random() * arr.length)];
const pct = (a, b) => (b ? Math.round((a * 100) / b) : 0);
const daysWord = n => (n === 1 ? 'day' : 'days');

function view(name, html) {
  screen = name;
  app.innerHTML = html;
  window.scrollTo(0, 0);
  // Screen readers and keyboards start at the new screen's heading (only after a tap or key press,
  // so the first screen doesn't grab focus on its own).
  const heading = userActed && app.querySelector('h1, .prompt');
  if (heading) {
    heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }
}

// Pictures made of two emoji (👋🚪) are drawn a little smaller so they fit.
const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const multi = pic => (segmenter ? [...segmenter.segment(pic || '')].length > 1 : false);

function picHTML(w, cls = 'pic') {
  return w.pic ? `<div class="${cls}${multi(w.pic) ? ' multi' : ''}" aria-hidden="true">${esc(w.pic)}</div>` : '';
}

function backButton(action, label = 'Back') {
  return `<button class="back" data-action="${action}" aria-label="${label}" title="${label}"><span aria-hidden="true">←</span></button>`;
}

// ---------- Who's learning ----------

function showPick() {
  current = null;
  lesson = null;
  const ps = store.profiles();
  if (!ps.length && childMode()) return showWaitingForChild();
  if (!ps.length) return showAddChild(true);
  view('pick', `
    <header class="top"><h1 class="logo app-name">Bolo Bolo</h1><p class="sub">Who's learning today?</p></header>
    <main class="stack">
      ${ps.map(p => `
        <button class="kid" data-action="open" data-id="${esc(p.id)}" aria-label="${esc(p.name)}, ${bestStreak(p)} ${daysWord(bestStreak(p))} in a row">
          <span class="avatar" aria-hidden="true">${esc(p.avatar)}</span>
          <span class="kid-name">${esc(p.name)}</span>
          <span class="kid-meta" aria-hidden="true">🔥 ${bestStreak(p)}</span>
        </button>`).join('')}
      ${childMode() ? '' : '<button class="ghost" data-action="add">+ Add a child</button>'}
    </main>
    <footer class="foot"><button class="secondary" data-action="parents">For grown-ups</button>
      ${accountOK() && sync.account() ? `<p class="foot-note" data-sync="short">${esc(syncText('short'))}</p>` : ''}
      ${framed ? '<p class="foot-note">Preview: speaking practice, offline use and backups work once the app is installed on the phone.</p>' : ''}</footer>`);
}

function showAddChild(first = false) {
  view('add', `
    <header class="top">
      ${first ? '' : backButton('pick')}
      <h1 class="logo small">${first ? '¡Bienvenidos!' : 'Add a child'}</h1>
      ${first ? '<p class="sub">Make a profile for each child.</p>' : ''}
      ${first ? `<p class="have-account">
        <a class="small-btn" href="./setup.html">Set up this phone first</a>
        ${accountOK() ? `<button class="small-btn" data-action="link-code">🔑 I have a code from a grown-up</button>
        <button class="small-btn" data-action="signin">Grown-up with a family account? Sign in</button>` : ''}</p>` : ''}
    </header>
    <main>
      <form class="card form" id="addForm">
        <label class="field"><span class="label">Name</span><input name="name" required maxlength="30" autocomplete="off"></label>
        <fieldset class="field"><legend class="label">Lessons</legend>
          <label class="choice-row"><input type="radio" name="mode" value="young" checked>
            <span><b>Pictures and sounds</b><small>No reading or typing. Best for ages 5 to 7.</small></span></label>
          <label class="choice-row"><input type="radio" name="mode" value="older">
            <span><b>Reading and typing too</b><small>More words and grammar tips. Best for ages 8 and up.</small></span></label>
        </fieldset>
        <fieldset class="field"><legend class="label">Pick an animal</legend>
          <div class="avatars">${AVATARS.map((a, i) => `
            <label class="av"><input type="radio" name="avatar" value="${a}" ${i === 0 ? 'checked' : ''}><span>${a}</span></label>`).join('')}
          </div>
        </fieldset>
        <button class="primary" type="submit">Save</button>
      </form>
    </main>`);
  document.getElementById('addForm').addEventListener('submit', e => {
    e.preventDefault();
    const f = new FormData(e.target);
    store.addProfile({ name: f.get('name'), mode: f.get('mode'), avatar: f.get('avatar') });
    store.askToKeepData();
    showPick();
  });
}

// ---------- A child's page ----------

function stats(p, K = content) {
  const pool = poolFor(K, p.mode);
  const prog = store.getProgress(p.id);
  const byUnit = K.units
    .map(u => {
      const ws = pool.filter(w => w.unit === u.n);
      return {
        ...u,
        total: ws.length,
        learned: ws.filter(w => isLearned(prog[w.id])).length,
        mastered: ws.filter(w => isMastered(prog[w.id])).length,
      };
    })
    .filter(u => u.total);
  const learned = byUnit.reduce((s, u) => s + u.learned, 0);
  const mastered = byUnit.reduce((s, u) => s + u.mastered, 0);
  return { byUnit, learned, mastered, total: pool.length };
}

// The switch at the top of a child's page: Spanish, Arabic or English talk.
function subjectSwitch(subject) {
  const btn = (key, icon, label) => `
    <button class="subject${subject === key ? ' on' : ''}" data-action="subject" data-subject="${key}" aria-pressed="${subject === key}">
      <span class="subject-icon" aria-hidden="true">${icon}</span> ${label}</button>`;
  const courses = Object.values(COURSES).filter(c => all.courses[c.id]).map(c => btn(c.id, c.icon, c.name)).join('');
  return `<div class="subjects n${Object.keys(all.courses).length + 1}" role="group" aria-label="What to practise">${courses}${btn('talk', '🗣️', 'English talk')}</div>`;
}

function showChild(id) {
  const p = store.getProfile(id);
  if (!p) return showPick();
  current = id;
  lesson = null;
  if (p.subject === 'talk') {
    const fresh = awardMilestones(p);
    view('child', `
      <header class="top row">${backButton('pick')}
        <span class="avatar big">${esc(p.avatar)}</span><h1 class="hello">Hi, ${esc(p.name)}!</h1></header>
      ${subjectSwitch('talk')}
      <main>${talkHomeHTML(p)}${milestonesButton(p, fresh)}</main>`);
    return;
  }
  useCourse(p.subject);
  const fresh = awardMilestones(p);
  const s = stats(p);
  const streak = store.currentStreak(p, Date.now(), C.id);
  const unitNow = s.byUnit.find(u => u.learned < u.total) || s.byUnit[s.byUnit.length - 1];
  view('child', `
    <header class="top row">${backButton('pick')}
      <span class="avatar big">${esc(p.avatar)}</span><h1 class="hello"><span lang="${C.lang}" dir="${C.dir}">${esc(C.hello)}</span>, ${esc(p.name)}!</h1></header>
    ${subjectSwitch(C.id)}
    <main>
      <div class="stats">
        <div class="stat"><b>🔥 ${streak}</b><span>${daysWord(streak)} in a row</span></div>
        <div class="stat"><b>⭐ ${s.mastered}</b><span>words mastered</span></div>
        <div class="stat"><b>📚 ${s.learned}</b><span>words learned</span></div>
      </div>
      ${milestonesButton(p, fresh)}
      <button class="primary huge" data-action="start">Start today's lesson</button>
      ${unitNow ? `<p class="now">Now on <b>Unit ${unitNow.n}: ${esc(unitNow.theme)}</b></p>` : ''}
      ${(() => {
        const ready = s.byUnit.find(u => content.stories.has(u.n) && u.learned >= u.total && !store.storyRead(p, u.n, C.id));
        return ready ? `<button class="story-banner" data-action="story" data-unit="${ready.n}">
          ${characterHTML('Lola', 'char tiny')}<span><b>New story!</b> ${tlInline(content.stories.get(ready.n).title)}</span></button>` : '';
      })()}
      <h2 class="h2">Units</h2>
      <p class="hint units-hint">Tap any unit to practise it, in any order.</p>
      <ol class="units">${s.byUnit.map(u => `
        <li class="unit">
          <button class="unit-open" data-action="unit" data-unit="${u.n}" aria-label="Unit ${u.n}: ${esc(u.theme)}. ${u.learned} of ${u.total} learned, ${u.mastered} mastered. Open to practise.">
            <span class="unit-top"><span>${u.n}. ${esc(u.theme)}</span><span class="unit-num">⭐ ${u.mastered}/${u.total} <span class="chev" aria-hidden="true">›</span></span></span>
            <span class="bar"><i class="learned" style="width:${pct(u.learned, u.total)}%"></i><i class="mastered" style="width:${pct(u.mastered, u.total)}%"></i></span>
          </button>
          ${content.stories.has(u.n) ? storyButton(p, u) : ''}
        </li>`).join('')}
      </ol>
      <p class="legend"><i class="dot learned"></i> learned <i class="dot mastered"></i> mastered</p>
    </main>`);
}

// ---------- Lessons ----------

function startLesson(unit = null) {
  const p = store.getProfile(current);
  if (!p) return showPick();
  unit = Number(unit) || null;
  const steps = buildSession({ content, profile: p, progress: store.getProgress(p.id), unit });
  if (!steps.length) {
    view('empty', `
      <main class="done"><div class="confetti">🌙</div><h1 class="logo small">All done for today</h1>
      <p class="sub">There's nothing to practise right now. Come back tomorrow!</p>
      <button class="primary huge" data-action="open" data-id="${esc(p.id)}">Back</button></main>`);
    return;
  }
  lesson = { p, course: C.id, unit, steps, i: 0, locked: false, tries: 0, right: 0, graded: 0, newWords: steps.filter(s => s.kind === 'intro').length };
  showStep();
}

function optionButtons(s, field) {
  return s.options.map(id => {
    const w = word(id);
    const label = field === 'target' ? tl(w.target, w.tr) : esc(w[field]);
    return `<button class="opt${field === 'target' ? ' opt-tl' : ''}" data-action="answer" data-id="${esc(id)}">${label}</button>`;
  }).join('');
}

function showStep() {
  const L = lesson;
  if (L.i >= L.steps.length) return finishLesson();
  const s = L.steps[L.i];
  const w = word(s.id);
  const young = L.p.mode === 'young';
  L.locked = false;
  L.tries = 0;
  let body = '';

  if (s.kind === 'intro') {
    body = `
      <p class="prompt">New word</p>
      ${picHTML(w)}
      <h2 class="es">${tl(w.target, w.tr)} <button class="say-btn" data-action="hear" aria-label="Hear the word again"><span aria-hidden="true">🔊</span></button></h2>
      <p class="en">${esc(w.en)}</p>
      ${!young && w.examples.length ? `
        <div class="example">
          <p class="ex-title">Examples</p>
          ${w.examples.map((ex, i) => `
            <div class="ex-row">
              <button class="mini" data-action="hear-ex" data-i="${i}" aria-label="Hear example ${i + 1}"><span aria-hidden="true">🔊</span></button>
              <div><p class="ex-es">${tl(ex.target, ex.tr)}</p><p class="ex-en">${esc(ex.en)}</p></div>
            </div>`).join('')}
        </div>` : ''}
      ${!young && w.note ? `<p class="note">💡 ${esc(w.note)}</p>` : ''}
      <button class="primary" data-action="next">Next</button>`;
  } else if (s.kind === 'listenPick') {
    body = `
      <p class="prompt">Listen and tap the picture</p>
      <button class="say-btn big" data-action="hear"><span class="say-icon" aria-hidden="true">🔊</span><span class="btn-label">Listen</span></button>
      <div class="grid pics">${s.options.map(id => `<button class="opt pic-opt${multi(word(id).pic) ? ' multi' : ''}" data-action="answer" data-id="${esc(id)}" aria-label="${esc(word(id).en)}"><span aria-hidden="true">${esc(word(id).pic)}</span></button>`).join('')}</div>`;
  } else if (s.kind === 'listenMeaning') {
    body = `
      <p class="prompt">Listen. What does it mean?</p>
      <button class="say-btn big" data-action="hear"><span class="say-icon" aria-hidden="true">🔊</span><span class="btn-label">Listen</span></button>
      <div class="list">${optionButtons(s, 'en')}</div>`;
  } else if (s.kind === 'chooseWord') {
    body = `
      <p class="prompt">How do you say this in ${C.name}?</p>
      ${picHTML(w, 'pic small')}
      <h2 class="en-big">${esc(w.en)}</h2>
      <div class="list">${optionButtons(s, 'target')}</div>`;
  } else if (s.kind === 'type') {
    body = `
      <p class="prompt">Write it in ${C.name}</p>
      ${picHTML(w, 'pic small')}
      <h2 class="en-big">${esc(w.en)}</h2>
      <form id="typeForm" class="type-form">
        <input id="answer" aria-label="Your answer in ${C.name}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
          lang="${C.lang}" dir="${C.dir}" placeholder="${esc(C.placeholder)}"${C.keypadOnly ? ' inputmode="none"' : ''}>
        ${C.keypadOnly ? `
        <div class="keypad" dir="rtl">${C.keys.map(c => `<button type="button" class="key" data-action="key" data-key="${c}" aria-label="Type ${c}" lang="${C.lang}">${c}</button>`).join('')}
          <button type="button" class="key wide" data-action="key" data-key=" " aria-label="Space">space</button>
          <button type="button" class="key wide" data-action="key" data-key="⌫" aria-label="Delete a letter">⌫</button>
        </div>` : `
        <div class="accents">${C.keys.map(c => `<button type="button" class="key" data-action="key" data-key="${c}" aria-label="Type ${c}">${c}</button>`).join('')}</div>`}
        <button class="primary" type="submit">Check</button>
        <button type="button" class="secondary" data-action="dontknow">I don't know</button>
      </form>`;
  } else if (s.kind === 'say') {
    const mic = micOK();
    body = `
      <p class="prompt">${young ? 'Listen, then say it!' : 'Say it out loud'}</p>
      ${picHTML(w)}
      <h2 class="es">${tl(w.target, w.tr)} <button class="say-btn" data-action="hear" aria-label="Hear the word again"><span aria-hidden="true">🔊</span></button></h2>
      ${mic ? `<button class="mic" data-action="mic"><span class="mic-icon">🎤</span><span class="mic-label">Tap and speak</span></button>
               <p class="hint" id="micHint"></p>`
            : `<p class="hint">Say it out loud, then tap Next.</p>`}
      <button class="${mic ? 'secondary' : 'primary'}" data-action="next">${mic ? 'Skip' : 'Next'}</button>`;
  }

  view('lesson', `
    <header class="lesson-top">
      <button class="close" data-action="quit" aria-label="Stop the lesson" title="Stop the lesson"><span aria-hidden="true">✕</span></button>
      <div class="progress" role="progressbar" aria-label="Lesson progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct(L.i, L.steps.length)}"><i style="width:${pct(L.i, L.steps.length)}%"></i></div>
    </header>
    <main class="lesson ${esc(s.kind)}">${body}</main>
    <div class="feedback" id="fb" role="status" hidden></div>`);

  if (s.kind === 'intro') {
    introduce(store.cardFor(L.p.id, w.id), Date.now());
    store.save();
  }
  if (['intro', 'listenPick', 'listenMeaning', 'say'].includes(s.kind)) sayT(voiceText(w));
  if (s.kind === 'type' && !C.keypadOnly) document.getElementById('answer')?.focus();
}

function shuffled(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Saves the result. A wrong answer brings the question back at the end of the lesson.
function record(s, ok) {
  const L = lesson;
  if (s.graded && !s.retry) {
    const card = store.cardFor(L.p.id, s.id);
    const now = Date.now();
    grade(card, ok, now, { practice: !isDue(card, now) });
    store.save();
    L.graded++;
    if (ok) L.right++;
  }
  if (!ok && !s.retry) L.steps.push({ ...s, retry: true, options: s.options ? shuffled(s.options) : undefined });
}

// Lines are HTML, already escaped by the caller.
function feedback(kind, lines = [], action = 'next') {
  const fb = document.getElementById('fb');
  const pair = kind === 'good' ? choose(C.praise) : kind === 'bad' ? C.almost : null;
  const title = pair ? `${tlInline(pair[0])}${pair[1] ? ` ${esc(pair[1])}` : ''}` : 'Good try!';
  fb.className = `feedback ${kind}`;
  fb.hidden = false;
  fb.innerHTML = `
    <div class="fb-text"><b>${title}</b>${lines.filter(Boolean).map(l => `<span>${l}</span>`).join('')}</div>
    <button class="primary" data-action="${action}">Continue</button>`;
  fb.querySelector('button').focus({ preventScroll: true });
}

function onAnswer(btn) {
  const L = lesson;
  if (!L || L.locked) return;
  L.locked = true;
  const s = L.steps[L.i];
  const w = word(s.id);
  const ok = btn.dataset.id === s.id;
  app.querySelectorAll('[data-action="answer"]').forEach(el => {
    el.disabled = true;
    if (el.dataset.id === s.id) el.classList.add('right');
  });
  if (!ok) btn.classList.add('wrong');
  record(s, ok);
  const reveal = s.kind === 'chooseWord' ? `${esc(w.en)} = ${tlInline(w.target)}` : `${tlInline(w.target)} = ${esc(w.en)}`;
  feedback(ok ? 'good' : 'bad', [ok && s.kind === 'listenPick' ? '' : reveal]);
  sayT(voiceText(w));
}

function onTyped(value) {
  const L = lesson;
  if (!L || L.locked) return;
  const s = L.steps[L.i];
  const w = word(s.id);
  if (value !== null && !value.trim()) return;
  L.locked = true;
  const r = value === null ? { ok: false, note: '' } : checkTyped(value, w.target, C.lang);
  const input = document.getElementById('answer');
  input.disabled = true;
  input.classList.add(r.ok ? 'right' : 'wrong');
  record(s, r.ok);
  feedback(r.ok ? 'good' : 'bad', r.ok ? [esc(r.note)] : [`The answer is: ${tlInline(w.target)}`]);
  sayT(voiceText(w));
}

function insertKey(ch) {
  const input = document.getElementById('answer');
  if (!input || input.disabled) return;
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  if (ch === '⌫') {
    const from = start === end ? Math.max(0, start - 1) : start;
    input.value = input.value.slice(0, from) + input.value.slice(end);
    input.setSelectionRange(from, from);
    return;
  }
  input.value = input.value.slice(0, start) + ch + input.value.slice(end);
  if (!C.keypadOnly) input.focus();
  input.setSelectionRange(start + ch.length, start + ch.length);
}

async function onMic(btn) {
  const L = lesson;
  if (!L || L.locked) return;
  const s = L.steps[L.i];
  const w = word(s.id);
  const label = btn.querySelector('.mic-label');
  const hint = document.getElementById('micHint');
  btn.disabled = true;
  btn.classList.add('listening');
  label.textContent = 'Listening…';
  const r = await listen({ lang: C.listen });
  if (lesson !== L || L.steps[L.i] !== s) return; // moved on meanwhile
  btn.disabled = false;
  btn.classList.remove('listening');
  if (r.ok && checkSpoken(r.heard, w.target, C.lang)) {
    L.locked = true;
    feedback('good', ['You said it!']);
    return;
  }
  if (r.error === 'not-allowed' || r.error === 'service-not-allowed') {
    label.textContent = 'Microphone is off';
    hint.textContent = 'Allow the microphone for this app in Chrome, or just say it and tap Skip.';
    return;
  }
  if (r.error === 'network') {
    label.textContent = 'No internet';
    hint.textContent = 'Speaking practice needs internet. Say it out loud and tap Skip.';
    return;
  }
  L.tries++;
  if (L.tries >= 3) {
    L.locked = true;
    feedback('okay', [`Keep practising: ${tlInline(w.target)}`]);
    return;
  }
  label.textContent = 'Try again';
  hint.textContent = r.heard?.[0] ? `I heard "${r.heard[0]}". Listen and try once more.` : "I didn't hear you. Speak a little louder.";
  sayT(voiceText(w));
}

function next() {
  if (!lesson) return;
  lesson.i++;
  showStep();
}

function finishLesson() {
  const L = lesson;
  store.finishDay(L.p.id, Date.now(), L.course);
  const p = store.getProfile(L.p.id);
  const streak = store.currentStreak(p, Date.now(), L.course);
  const fresh = awardMilestones(p);
  lesson = null;
  view('done', `
    <main class="done">
      <div class="confetti" aria-hidden="true">🎉</div>
      <h1 class="logo small">${tlInline(C.finished[0])}${C.finished[1] ? ` <span class="sub-en">${esc(C.finished[1])}</span>` : ''}</h1>
      <p class="sub">${L.unit ? `You finished practising Unit ${L.unit}: ${esc(content.units.find(u => u.n === L.unit)?.theme || '')}.` : "You finished today's lesson."}</p>
      <div class="stats">
        <div class="stat"><b>🆕 ${L.newWords}</b><span>new words</span></div>
        <div class="stat"><b>✅ ${L.right}/${L.graded}</b><span>right first time</span></div>
        <div class="stat"><b>🔥 ${streak}</b><span>${daysWord(streak)} in a row</span></div>
      </div>
      ${milestoneHTML(fresh, p)}
      ${L.unit ? `<button class="secondary" data-action="unit-start" data-unit="${L.unit}"><span aria-hidden="true">🔁</span> Do Unit ${L.unit} again</button>` : ''}
      <button class="primary huge" data-action="open" data-id="${esc(p.id)}">Back to my page</button>
    </main>`);
  sayT(C.wellDone);
}

// ---------- A unit's page: practise it, read its story, hear its words ----------

function showUnit(n) {
  const p = store.getProfile(current);
  if (!p) return showPick();
  n = Number(n);
  const u = stats(p).byUnit.find(x => x.n === n);
  if (!u) return showChild(current);
  lesson = null;
  const prog = store.getProgress(p.id);
  const words = poolFor(content, p.mode).filter(w => w.unit === n);
  const label = u.learned === 0 ? `Start Unit ${n}` : u.learned < u.total ? `Practise Unit ${n}` : `Redo Unit ${n}`;
  const status = w => {
    const c = prog[w.id];
    if (isMastered(c)) return { icon: '⭐', text: 'mastered' };
    if (isLearned(c)) return { icon: '✓', text: 'learned' };
    return { icon: '•', text: 'new' };
  };
  view('unit', `
    <header class="top row">${backButton('open-current', 'Back to my page')}
      <h1 class="hello">Unit ${n}: ${esc(u.theme)}</h1></header>
    <main>
      ${u.canDo ? `<p class="cando"><b>By the end:</b> ${esc(u.canDo)}</p>` : ''}
      <div class="stats">
        <div class="stat"><b>📚 ${u.learned}/${u.total}</b><span>learned</span></div>
        <div class="stat"><b>⭐ ${u.mastered}</b><span>mastered</span></div>
        <div class="stat"><b>🆕 ${u.total - u.learned}</b><span>still new</span></div>
      </div>
      <button class="primary huge" data-action="unit-start" data-unit="${n}">${label}</button>
      ${content.stories.has(n) ? storyButton(p, u) : ''}
      <h2 class="h2">Words in this unit</h2>
      <p class="hint">Tap a word to hear it.</p>
      <ul class="word-list">${words.map(w => {
        const st = status(w);
        return `
        <li><button class="word-row" data-action="hear-word" data-id="${esc(w.id)}" aria-label="${esc(w.target)}, ${esc(w.en)}, ${st.text}. Tap to hear.">
          <span class="wr-pic${multi(w.pic) ? ' multi' : ''}" aria-hidden="true">${esc(w.pic || '🔤')}</span>
          <span class="wr-text"><span class="wr-es">${tl(w.target, w.tr)}</span><span class="wr-en">${esc(w.en)}</span></span>
          <span class="wr-status st-${st.text}" aria-hidden="true" title="${st.text}">${st.icon}</span>
        </button></li>`;
      }).join('')}</ul>
      <p class="legend">⭐ mastered · ✓ learned · • new</p>
    </main>`);
}


// ---------- Stories ----------

function storyButton(p, u) {
  const st = content.stories.get(u.n);
  const read = store.storyRead(p, u.n, C.id);
  const isNew = !read && u.learned >= u.total;
  const label = read ? 'Read again' : isNew ? 'New story!' : 'Story';
  return `<button class="story-btn${isNew ? ' is-new' : ''}" data-action="story" data-unit="${u.n}">
    <span aria-hidden="true">📖</span> ${label}: ${tlInline(st.title)}${read ? ' <span aria-label="finished">✓</span>' : ''}</button>`;
}

let readToken = 0;

function startStory(unit) {
  const p = store.getProfile(current);
  const st = content.stories.get(Number(unit));
  if (!p || !st || !st.pages.length) return;
  lesson = null;
  story = { p, st, page: 0, showEn: false, q: 0, right: 0, locked: false, opts: [] };
  showStoryPage();
}

function showStoryPage(autoRead = true) {
  const S = story;
  const page = S.st.pages[S.page];
  const total = S.st.pages.length;
  const cast = [...new Set(page.lines.map(l => castKey(l.who) || l.who))];
  const castWho = cast.map(k => page.lines.find(l => (castKey(l.who) || l.who) === k).who);
  const last = S.page + 1 >= total;
  view('story', `
    <header class="lesson-top">
      <button class="close" data-action="quit" aria-label="Close the story" title="Close the story"><span aria-hidden="true">✕</span></button>
      <div class="progress" role="progressbar" aria-label="Story progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct(S.page + 1, total)}"><i style="width:${pct(S.page + 1, total)}%"></i></div>
    </header>
    <main class="story">
      <h1 class="story-title">${tlInline(S.st.title)} <span class="page-num">Page ${S.page + 1} of ${total}</span></h1>
      <div class="scene">
        <span class="scene-bg" aria-hidden="true">${esc(page.scene)}</span>
        <div class="cast">${castWho.map(who => characterHTML(who, 'char')).join('')}</div>
      </div>
      <ol class="lines">
        ${page.lines.map((l, i) => {
          const c = castInfo(l.who);
          return `
          <li class="line tone-${c.tone}" data-line="${i}">
            <button class="mini" data-action="story-line" data-i="${i}" aria-label="Hear ${esc(c.name)}"><span aria-hidden="true">🔊</span></button>
            <div class="line-text"><span class="who">${esc(c.name)}</span><p class="line-es">${tl(l.target, l.tr)}</p>${S.showEn ? `<p class="line-en">${esc(l.en)}</p>` : ''}</div>
          </li>`;
        }).join('')}
      </ol>
      <div class="story-controls">
        <button class="secondary" data-action="story-en" aria-pressed="${S.showEn}">${S.showEn ? 'Hide English' : 'Show English'}</button>
        <button class="secondary" data-action="story-read"><span aria-hidden="true">🔊</span> Read again</button>
      </div>
      <div class="story-nav">
        <button class="secondary" data-action="story-back" ${S.page === 0 ? 'disabled' : ''}><span aria-hidden="true">◀</span> Back</button>
        <button class="primary" data-action="story-next">${last ? (S.st.questions.length ? 'Questions' : 'Finish') : 'Next'} <span aria-hidden="true">▶</span></button>
      </div>
    </main>`);
  if (autoRead) readPage();
}

function highlightLine(i, who) {
  app.querySelectorAll('.line').forEach(el => el.classList.toggle('speaking', Number(el.dataset.line) === i));
  const key = i >= 0 ? castKey(who) : null;
  app.querySelectorAll('.cast .char').forEach(el => el.classList.toggle('talking', !!key && el.classList.contains('char-' + key)));
}

// Reads the page's lines one after another, each in its character's voice.
async function readPage(from = 0, onlyOne = false) {
  const S = story;
  if (!S) return;
  const token = ++readToken;
  const page = S.st.pages[S.page];
  for (let i = from; i < page.lines.length; i++) {
    if (token !== readToken || story !== S) return;
    highlightLine(i, page.lines[i].who);
    await sayT(page.lines[i].target, { pitch: castInfo(page.lines[i].who).pitch, rate: 0.8 });
    if (onlyOne) break;
  }
  if (token === readToken) highlightLine(-1);
}

function stopReading() {
  readToken++;
  stopSpeaking();
}

function storyMove(step) {
  const S = story;
  if (!S) return;
  stopReading();
  const next = S.page + step;
  if (next < 0) return;
  if (next >= S.st.pages.length) {
    if (S.st.questions.length) { S.q = 0; S.right = 0; return showStoryQuestion(); }
    return finishStory();
  }
  S.page = next;
  showStoryPage();
}

const stripPic = t => String(t).replace(/^[^\p{L}¡¿]+/u, '').trim();
const isArabic = t => /[\u0600-\u06FF]/.test(t);

function storyOption(o, i) {
  const key = castKey(o);
  if (key && castInfo(o).name.toLowerCase() === o.trim().toLowerCase()) {
    return `<button class="opt story-opt char-opt" data-action="story-answer" data-i="${i}" aria-label="${esc(o)}">${characterHTML(o, 'char')}</button>`;
  }
  const pic = o.slice(0, o.length - stripPic(o).length).trim();
  return `<button class="opt story-opt" data-action="story-answer" data-i="${i}">
    ${pic ? `<span class="opt-pic" aria-hidden="true">${esc(pic)}</span>` : ''}<span class="opt-text">${tlInline(stripPic(o))}</span></button>`;
}

function showStoryQuestion() {
  const S = story;
  const q = S.st.questions[S.q];
  const n = S.st.questions.length;
  S.locked = false;
  S.opts = shuffled(q.options);
  view('story-q', `
    <header class="lesson-top">
      <button class="close" data-action="quit" aria-label="Close the story" title="Close the story"><span aria-hidden="true">✕</span></button>
      <div class="progress" role="progressbar" aria-label="Questions progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct(S.q, n)}"><i style="width:${pct(S.q, n)}%"></i></div>
    </header>
    <main class="lesson">
      <p class="prompt">Question ${S.q + 1} of ${n}</p>
      <h1 class="es q-es">${tl(q.target, q.tr)} <button class="say-btn" data-action="story-hear-q" aria-label="Hear the question"><span aria-hidden="true">🔊</span></button></h1>
      <p class="en">${esc(q.en)}</p>
      <div class="story-opts">${S.opts.map(storyOption).join('')}</div>
    </main>
    <div class="feedback" id="fb" role="status" hidden></div>`);
  sayT(q.target);
}

function onStoryAnswer(btn) {
  const S = story;
  if (!S || S.locked) return;
  S.locked = true;
  const q = S.st.questions[S.q];
  const ok = S.opts[Number(btn.dataset.i)] === q.answer;
  app.querySelectorAll('[data-action="story-answer"]').forEach(el => {
    el.disabled = true;
    if (S.opts[Number(el.dataset.i)] === q.answer) el.classList.add('right');
  });
  if (!ok) btn.classList.add('wrong');
  if (ok) S.right++;
  feedback(ok ? 'good' : 'bad', ok ? [] : [`The answer is: ${tlInline(stripPic(q.answer))}`], 'story-q-next');
  // Names (Lola, Tito) are written in English letters, so the Arabic voice says them from the Arabic spelling.
  const answer = stripPic(q.answer);
  sayT(C.id === 'ar' && !isArabic(answer) ? ({ lola: 'لُولَا', tito: 'تِيتُو' }[castKey(answer)] || answer) : answer, { pitch: castInfo(answer).pitch || 1 });
}

function nextStoryQuestion() {
  const S = story;
  if (!S) return;
  S.q++;
  if (S.q >= S.st.questions.length) return finishStory();
  showStoryQuestion();
}

function finishStory() {
  const S = story;
  stopReading();
  store.markStoryRead(S.p.id, S.st.unit, S.right, S.st.questions.length, C.id);
  const fresh = awardMilestones(store.getProfile(S.p.id));
  view('story-done', `
    <main class="done">
      <div class="done-cast">${characterHTML('Tito', 'char big')}${characterHTML('Lola', 'char big')}</div>
      <h1 class="logo small">${tlInline(C.wellDone)}</h1>
      <p class="sub">You finished the story <b>${tlInline(S.st.title)}</b>${/[.!?]$/.test(S.st.title) ? '' : '.'}</p>
      ${S.st.questions.length ? `<div class="stats one"><div class="stat"><b>✅ ${S.right}/${S.st.questions.length}</b><span>questions right</span></div></div>` : ''}
      ${milestoneHTML(fresh, store.getProfile(S.p.id))}
      <div class="card tip">
        <h2 class="h2">Act it out!</h2>
        <p>One of you is Tito and the other is Lola. Read the story out loud together, in ${C.name}. A grown-up can be the teacher.</p>
      </div>
      <button class="secondary" data-action="story-again"><span aria-hidden="true">📖</span> Read it again</button>
      <button class="primary huge" data-action="open" data-id="${esc(S.p.id)}">Back to my page</button>
    </main>`);
  sayT(C.wellDone);
}

// ---------- For grown-ups ----------

function showParents(message = '') {
  current = null;
  lesson = null;
  const ve = voiceInfo('en');
  const set = store.settings();
  const option = (value, label, now) => `<option value="${value}"${value === now ? ' selected' : ''}>${label}</option>`;
  const ps = store.profiles();
  view('parents', `
    <header class="top row">${backButton('pick')}<h1 class="hello">For grown-ups</h1></header>
    <main class="stack">
      ${message ? `<p class="msg">${esc(message)}</p>` : ''}
      ${accountHTML()}
      ${phonesHTML()}
      <section class="card">
        <h2 class="h2">Phone setup</h2>
        <p>Install the voices, allow the microphone and check that this phone is ready, step by step.</p>
        <a class="small-btn" href="./setup.html">Open the setup guide</a>
      </section>
      <section class="card">
        <h2 class="h2">Progress</h2>
        ${ps.length ? ps.map(p => `
          <div class="pp">
            <h3>${esc(p.avatar)} ${esc(p.name)} <small>${p.mode === 'young' ? 'Pictures and sounds' : 'Reading and typing'}</small></h3>
            ${Object.values(COURSES).filter(c => all.courses[c.id]).map(c => {
              const s = stats(p, all.courses[c.id]);
              const streak = store.currentStreak(p, Date.now(), c.id);
              return `
              <p><b>${c.name}:</b> 🔥 ${streak} ${daysWord(streak)} in a row · 📚 ${s.learned} learned · ⭐ ${s.mastered} mastered, of ${s.total}</p>
              <details class="unit-table"><summary>${c.name}, unit by unit</summary>
                <table class="tbl"><thead><tr><th>Unit</th><th>Learned</th><th>Mastered</th></tr></thead>
                  <tbody>${s.byUnit.map(u => `<tr><td>${u.n}. ${esc(u.theme)}</td><td>${u.learned}/${u.total}</td><td>${u.mastered}</td></tr>`).join('')}</tbody></table>
              </details>`;
            }).join('')}
            ${childMode() ? '' : `<div class="row-btns">
              <button class="small-btn" data-action="mode" data-id="${esc(p.id)}">Switch to ${p.mode === 'young' ? 'reading and typing' : 'pictures and sounds'}</button>
              <button class="small-btn danger" data-action="delete" data-id="${esc(p.id)}">Remove</button>
            </div>`}
          </div>`).join('') : '<p>No children added yet.</p>'}
        <p class="hint">A word counts as mastered once your child gets it right on two days at least a week apart.</p>
      </section>
      ${ps.length ? `<section class="card">
        <h2 class="h2">English talk</h2>
        ${ps.map(talkParentsHTML).join('')}
        <p class="hint">Recordings stay on this phone and are not part of the backup. The app keeps each child's latest 40.</p>
      </section>` : ''}
      <section class="card">
        <h2 class="h2">Sound check</h2>
        ${Object.values(COURSES).filter(c => all.courses[c.id]).map(c => {
          const v = voiceInfo(c.lang);
          return `
          <p>${v.ok ? '✅' : '⚠️'} ${c.name} voice: ${esc(v.label)}</p>
          <button class="small-btn" data-action="test-voice" data-course="${c.id}">🔊 Test the ${c.name} voice</button>
          ${v.ok ? '' : `<p class="hint">On Android: open Settings, search for "Text-to-speech", choose Google, then Install voice data, and ${c.voiceHelp}.</p>`}`;
        }).join('')}
        ${all.courses.ar ? `<label class="field-row check"><input type="checkbox" data-setting-bool="arLetters"${set.arLetters !== false ? ' checked' : ''}>
          <span>Show English letters under Arabic words (kitaab for كِتَاب)</span></label>` : ''}
        <p>${ve.ok ? '✅' : '⚠️'} English voice: ${esc(ve.label)}</p>
        <label class="field-row"><span>English accent</span>
          <select data-setting="enVoice">${option('en-GB', 'British', set.enVoice)}${option('en-US', 'American', set.enVoice)}</select></label>
        <label class="field-row"><span>Listen for</span>
          <select data-setting="enListen">${option('en-IN', 'South Asian English', set.enListen)}${option('en-GB', 'British English', set.enListen)}${option('en-US', 'American English', set.enListen)}</select></label>
        <p class="hint">"Listen for" tells the speech recogniser what kind of English to expect. South Asian English is closest to how most Pakistani children speak, so it usually understands them best.</p>
        <button class="small-btn" data-action="test-voice-en">🔊 Test the English voice</button>
        ${ve.ok ? '' : '<p class="hint">On Android: open Settings, search for "Text-to-speech", choose Google, then Install voice data, and download English (United Kingdom) or English (United States).</p>'}
        <p>${micOK() ? '✅ Speaking practice works on this device (it needs internet).' : '⚠️ Speaking practice needs Chrome and an internet connection. Children can still say the words out loud.'}</p>
      </section>
      <section class="card">
        <h2 class="h2">Milestone pictures</h2>
        <label class="field-row check"><input type="checkbox" data-setting-bool="sharing"${set.sharing !== false ? ' checked' : ''}>
          <span>Let the children make pictures of their milestones to send to friends</span></label>
        <p class="hint">A picture shows the child's first name and animal, what they did, Tito and Lola. Nothing is sent unless someone taps Send and picks who gets it. The message with it includes a link to set up Bolo Bolo.</p>
      </section>
      <section class="card">
        <h2 class="h2">Backup</h2>
        <p>${accountOK() && sync.account()
          ? 'Progress is saved on this phone and in your family account. A backup now and then is still a good idea.'
          : 'Progress is saved on this phone only. Save a backup now and then, and keep it somewhere safe.'}</p>
        ${framed ? '<p class="hint">Backups work in the installed app, not in this preview.</p>' : ''}
        <div class="row-btns" ${framed ? 'hidden' : ''}>
          <button class="small-btn" data-action="export">Save a backup</button>
          ${childMode() ? '' : '<label class="small-btn">Restore a backup<input type="file" accept="application/json,.json" id="importFile" hidden></label>'}
        </div>
      </section>
      <p class="foot-note">${Object.values(COURSES).filter(c => all.courses[c.id]).map(c => `${c.name}: ${all.courses[c.id].words.length} words and phrases in ${all.courses[c.id].units.length} units.`).join(' ')}
        English talk: ${all.talk.chats.length} chats, ${all.talk.topics.length} topics, ${all.talk.sets.reduce((n, s) => n + s.sentences.length, 0)} sentences to copy.</p>
    </main>`);
  fillRecordings();
  fillPhones();
  app.querySelectorAll('[data-setting-bool]').forEach(box => box.addEventListener('change', e => store.updateSettings({ [e.target.dataset.settingBool]: e.target.checked })));
  app.querySelectorAll('select[data-setting]').forEach(sel => sel.addEventListener('change', () => {
    store.updateSettings({ [sel.dataset.setting]: sel.value });
    const now = store.settings();
    setEnglish({ voice: now.enVoice, listen: now.enListen });
    if (sel.dataset.setting === 'enVoice') speak('Hello! My name is Tito.', { lang: 'en' });
  }));
  document.getElementById('importFile')?.addEventListener('change', async e => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      store.importData(await f.text());
      showParents('Backup restored.');
    } catch (err) {
      showParents(err.message || 'That file could not be read.');
    }
  });
}

// ---------- Milestones and pictures to share ----------

const sharingOn = () => store.settings().sharing !== false;
const subjectName = course => (course === 'talk' ? 'English' : COURSES[course]?.name || '');
const subjects = () => [...Object.keys(all.courses), 'talk'];

// One subject's numbers, in the shape milestones.js expects.
function subjectStats(p, course) {
  if (course === 'talk') {
    const tk = p.talk || {};
    const chats = Object.values(tk.chats || {}).reduce((n, c) => n + (c.times || 0), 0);
    const secs = Object.values(tk.daySecs || {}).reduce((n, s) => n + (Number(s) || 0), 0);
    return { course, streak: talkStreak(tk), chats, minutes: Math.floor(secs / 60) };
  }
  const s = stats(p, all.courses[course]);
  return {
    course, learned: s.learned, mastered: s.mastered,
    streak: store.currentStreak(p, Date.now(), course),
    stories: Object.keys(store.courseLog(p, course).stories || {}).length,
    units: s.byUnit.map(u => ({ n: u.n, theme: u.theme, total: u.total, learned: u.learned, done: u.total > 0 && u.learned >= u.total })),
  };
}

// Records any milestones the child has just reached. Returns the new ones, most important first.
function awardMilestones(p) {
  if (!p) return [];
  const had = !!p.badges;
  const fresh = ms.award(p, subjects().flatMap(c => ms.reached(subjectStats(p, c))));
  if (!had || fresh.length) store.save();
  return fresh;
}

const unitTheme = m => (m.kind === 'unit' ? all.courses[m.course]?.units.find(u => u.n === m.n)?.theme || '' : '');
const describeM = m => ms.describe(m, { subject: subjectName(m.course), theme: unitTheme(m) });
const knownM = m => subjects().includes(m.course) && (ms.ICON[m.kind] || m.kind === 'streak');

// The "New milestone!" box on the screen at the end of a lesson, story or talk.
function milestoneHTML(fresh, p) {
  if (!fresh?.length || !p) return '';
  const top = fresh[0];
  const d = describeM(top);
  const more = fresh.slice(1, 4).map(m => describeM(m).title);
  return `<section class="milestone" role="status">
    <div class="milestone-icon" aria-hidden="true">${d.icon}</div>
    <p class="milestone-new">New milestone!</p>
    <h2 class="milestone-title">${esc(d.title)}</h2>
    ${more.length ? `<p class="hint">And: ${esc(more.join(' · '))}${fresh.length > 4 ? ` and ${fresh.length - 4} more` : ''}.</p>` : ''}
    ${sharingOn() ? `<button class="secondary share-btn" data-action="milestone-card" data-id="${esc(p.id)}" data-mid="${esc(top.id)}">
      <span aria-hidden="true">📸</span> Make a picture to share</button>` : ''}
  </section>`;
}

// The trophy button on a child's page, with news of milestones reached since last time.
function milestonesButton(p, fresh = []) {
  const count = Object.keys(p.badges || {}).filter(id => knownM(ms.parseId(id))).length;
  return `${fresh.length ? `<p class="milestone-banner" role="status">🏆 New: <b>${esc(describeM(fresh[0]).title)}</b></p>` : ''}
    <button class="milestones-btn" data-action="milestones" data-id="${esc(p.id)}">
      <span aria-hidden="true">🏆</span> My milestones <b>${count}</b><span class="chev" aria-hidden="true">›</span></button>`;
}

function showMilestones(id) {
  const p = store.getProfile(id);
  if (!p) return showPick();
  current = id;
  awardMilestones(p);
  const subject = subjects().includes(p.subject) ? p.subject : subjects()[0];
  const date = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const earned = Object.entries(p.badges || {})
    .map(([mid, at]) => ({ ...ms.parseId(mid), at }))
    .filter(knownM)
    .sort((a, b) => b.at - a.at || ms.byRank(a, b));
  const coming = subjects().flatMap(c => ms.upcoming(subjectStats(p, c), p.badges || {}))
    .sort((a, b) => b.share - a.share).slice(0, 4);
  const item = m => {
    const d = describeM(m);
    const inner = `<span class="badge-icon" aria-hidden="true">${d.icon}</span>
      <span class="badge-text"><b>${esc(d.title)}</b><small>${date(m.at)}</small></span>`;
    return sharingOn()
      ? `<li><button class="badge" data-action="milestone-card" data-id="${esc(p.id)}" data-mid="${esc(m.id)}" aria-label="${esc(d.title)}. Make a picture to share.">
          ${inner}<span class="chev" aria-hidden="true">📸</span></button></li>`
      : `<li class="badge">${inner}</li>`;
  };
  view('milestones', `
    <header class="top row"><button class="back" data-action="open" data-id="${esc(p.id)}" aria-label="Back" title="Back"><span aria-hidden="true">←</span></button>
      <h1 class="hello">My milestones</h1></header>
    <main>
      ${sharingOn() ? `<button class="primary" data-action="progress-card" data-id="${esc(p.id)}" data-subject="${subject}">
        <span aria-hidden="true">📸</span> A picture of my ${subjectName(subject)} so far</button>` : ''}
      <h2 class="h2">Earned${earned.length ? ` (${earned.length})` : ''}</h2>
      ${earned.length ? `<ul class="badges">${earned.map(item).join('')}</ul>${sharingOn() ? '<p class="hint">Tap one to make a picture of it.</p>' : ''}`
        : '<p class="hint">None yet. Finish a lesson and the first one will come soon!</p>'}
      ${coming.length ? `<h2 class="h2">Coming up</h2>
        <ul class="badges soon">${coming.map(m => {
          const d = describeM(m);
          return `<li class="badge"><span class="badge-icon" aria-hidden="true">${d.icon}</span>
            <span class="badge-text"><b>${esc(d.title)}</b><small>${esc(ms.togoText(m))}</small></span></li>`;
        }).join('')}</ul>` : ''}
    </main>`);
}

function milestoneCard(p, mid) {
  const m = ms.parseId(mid);
  const d = describeM(m);
  const course = COURSES[m.course];
  return {
    key: mid + p.id, icon: d.icon, name: p.name, avatar: p.avatar, did: d.did,
    cheer: course ? course.wellDone : 'Great job!', cheerDir: course?.dir || 'ltr',
    foot: m.course === 'talk' ? 'Practising English with Bolo Bolo' : `Learning ${subjectName(m.course)} with Bolo Bolo`,
    alt: `${p.name} ${d.did}`, file: `${p.name}-${mid}`,
    text: `${p.name} ${d.did} 🎉\nBolo Bolo is a free app for learning ${m.course === 'talk' ? 'to speak English' : subjectName(m.course)}: ${SETUP_PAGE}`,
  };
}

function progressCard(p, course) {
  const s = subjectStats(p, course);
  const stats = course === 'talk'
    ? [['🗣️', s.streak, `${daysWord(s.streak)} in a row`], ['💬', s.chats, s.chats === 1 ? 'chat' : 'chats'], ['⏱️', s.minutes, 'minutes talking']]
    : [['🔥', s.streak, `${daysWord(s.streak)} in a row`], ['📚', s.learned, 'words learned'], ['⭐', s.mastered, 'words mastered']];
  const did = course === 'talk' ? 'is practising speaking English!' : `is learning ${subjectName(course)}!`;
  const c = COURSES[course];
  return {
    key: `${p.id}-${course}-${Date.now()}`, name: p.name, avatar: p.avatar, did, stats,
    cheer: c ? c.wellDone : 'Keep talking!', cheerDir: c?.dir || 'ltr',
    foot: course === 'talk' ? 'Practising English with Bolo Bolo' : `Learning ${subjectName(course)} with Bolo Bolo`,
    alt: `${p.name} ${did} ${stats.map(([, n, l]) => `${n} ${l}`).join(', ')}.`, file: `${p.name}-${course}-progress`,
    text: `${p.name} ${did} ${stats.map(([i, n, l]) => `${i} ${n} ${l}`).join(' · ')}\nBolo Bolo is a free app for children: ${SETUP_PAGE}`,
  };
}

let shareBack = null; // where Back goes from the picture screen
let picture = null; // { blob, card }

async function showPicture(card, back) {
  shareBack = back;
  picture = null;
  const canShare = canShareImages();
  view('share', `
    <header class="top row">${backButton('share-back')}<h1 class="hello">Your picture</h1></header>
    <main>
      <div class="share-pic" aria-live="polite"><p class="sub">Drawing your picture…</p></div>
      <div class="share-actions" hidden>
        ${canShare ? '<button class="primary huge" data-action="share-image"><span aria-hidden="true">📤</span> Send to friends</button>' : ''}
        <button class="${canShare ? 'secondary' : 'primary huge'}" data-action="save-image"><span aria-hidden="true">💾</span> Save the picture</button>
        <p class="hint share-note" role="status">${canShare ? 'Pick WhatsApp, or any other app, and choose who gets it. Ask a grown-up first!' : 'The picture is saved to the phone. Send it from the gallery or Downloads. Ask a grown-up first!'}</p>
      </div>
    </main>`);
  let blob = null;
  try { blob = await drawCard(card); } catch { blob = null; }
  if (screen !== 'share') return;
  const box = app.querySelector('.share-pic');
  if (!blob) { box.innerHTML = '<p class="msg bad">The picture could not be made on this phone.</p>'; return; }
  picture = { blob, card };
  const url = URL.createObjectURL(blob);
  box.innerHTML = `<img src="${url}" alt="${esc(card.alt)}" width="1080" height="1350">`;
  app.querySelector('.share-actions').hidden = false;
}

function shareNote(text) {
  const n = app.querySelector('.share-note');
  if (n) n.textContent = text;
}

async function onSharePicture() {
  if (!picture) return;
  const r = await sharePicture(picture.blob, picture.card.file, picture.card.text);
  if (r === 'shared') shareNote('Sent! 🎉');
  if (r === 'saved') shareNote('Sharing didn\'t open here, so the picture was saved to the phone instead. Send it from the gallery or Downloads.');
}

function onSavePicture() {
  if (!picture) return;
  savePicture(picture.blob, picture.card.file);
  shareNote('Saved. Find it in the phone\'s gallery or Downloads.');
}

// ---------- Family account ----------

function when(t) {
  const d = new Date(t);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return new Date().toDateString() === d.toDateString() ? `at ${time}` : `on ${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${time}`;
}

// short: one line under "For grown-ups". long: the account card.
function syncText(kind) {
  const st = sync.syncState();
  const last = st.account?.lastSync;
  const short = kind === 'short';
  switch (st.status) {
    case 'syncing': return short ? '☁️ Syncing…' : 'Syncing now…';
    case 'ok': return short ? `☁️ Synced ${when(last)}` : `Last synced ${when(last)}.`;
    case 'offline': return short ? '☁️ Waiting for internet to sync'
      : "Can't reach the family account right now (no internet, or a very slow connection). Progress is safe on this phone and will sync later.";
    case 'signin': return short ? '⚠️ Signed out: sign in again to sync' : st.message;
    case 'error': return short ? '⚠️ Not syncing: see For grown-ups' : st.message;
    case 'unlinked': return short ? '⚠️ Not linked: see For grown-ups' : st.message;
    default: return short ? (last ? `☁️ Last synced ${when(last)}` : '☁️ Family account') : (last ? `Last synced ${when(last)}.` : '');
  }
}

function accountHTML() {
  if (!accountOK()) {
    return framed ? `<section class="card"><h2 class="h2">Family account</h2>
      <p class="hint">Signing in to a family account works in the installed app, not in this preview.</p></section>` : '';
  }
  const acc = sync.account();
  if (!acc) {
    return `<section class="card" id="account">
      <h2 class="h2">Family account</h2>
      <p>Keep the children's progress in your family account. It stays safe if a phone is lost, and the children can carry on from another phone.</p>
      <div class="row-btns">
        <button class="small-btn" data-action="signin">Sign in (a grown-up's phone)</button>
        <button class="small-btn" data-action="link-code">🔑 Use a code (a child's phone)</button>
      </div>
    </section>`;
  }
  const st = sync.syncState();
  const bad = ['error', 'signin', 'unlinked'].includes(st.status) ? ' bad' : '';
  if (acc.kind === 'child') {
    return `<section class="card" id="account">
      <h2 class="h2">Family account</h2>
      <p>This is <b>${esc(acc.name)}</b>'s phone. It is linked to the family account and shows only ${esc(acc.name)}.</p>
      <p class="sync-msg${bad}" data-sync="long" role="status">${esc(syncText('long'))}</p>
      <div class="row-btns">
        ${['signin', 'unlinked'].includes(st.status) ? '<button class="small-btn" data-action="link-code">🔑 Use a new code</button>' : '<button class="small-btn" data-action="sync-now">Sync now</button>'}
        <button class="small-btn danger" data-action="unlink">Unlink this phone</button>
      </div>
      <p class="hint">Unlinking takes ${esc(acc.name)} off this phone. The progress stays in the family account.</p>
    </section>`;
  }
  return `<section class="card" id="account">
    <h2 class="h2">Family account</h2>
    <p>Signed in as <b>${esc(acc.email)}</b>.</p>
    <p class="sync-msg${bad}" data-sync="long" role="status">${esc(syncText('long'))}</p>
    <div class="row-btns">
      ${st.status === 'signin' ? '<button class="small-btn" data-action="signin">Sign in again</button>' : '<button class="small-btn" data-action="sync-now">Sync now</button>'}
      <button class="small-btn danger" data-action="signout">Sign out</button>
    </div>
    <p class="hint">Recordings stay on the phone they were made on.</p>
  </section>`;
}

// ---------- Children's own phones (on a grown-up's phone) ----------

const codeText = code => `${code.slice(0, 3)} ${code.slice(3)}`;
function untilText(t) {
  const d = new Date(t);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const day = new Date();
  if (day.toDateString() === d.toDateString()) return `${time} today`;
  day.setDate(day.getDate() + 1);
  return day.toDateString() === d.toDateString() ? `${time} tomorrow` : `${time} on ${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}`;
}
const liveCode = kid => { const c = sync.codes()[kid]; return c && c.expires > Date.now() ? c : null; };

function codeHTML(p) {
  const c = liveCode(p.id);
  if (!c) return `<button class="small-btn" data-action="make-code" data-id="${esc(p.id)}">🔑 Link a phone for ${esc(p.name)}</button>`;
  return `<div class="code-box" role="status">
      <span class="code" aria-label="Code: ${esc(c.code.split('').join(' '))}">${esc(codeText(c.code))}</span>
      <small>Works once, until ${untilText(c.expires)}.</small>
    </div>
    <p class="hint">On ${esc(p.name)}'s phone: open Bolo Bolo, tap <b>I have a code from a grown-up</b> (or For grown-ups → Use a code) and type it in.</p>
    <div class="row-btns">
      <button class="small-btn" data-action="make-code" data-id="${esc(p.id)}">New code</button>
      <button class="small-btn danger" data-action="cancel-code" data-id="${esc(p.id)}">Cancel this code</button>
    </div>`;
}

function phonesHTML() {
  const acc = sync.account();
  if (!accountOK() || !acc || acc.kind === 'child') return '';
  const ps = store.profiles();
  return `<section class="card" id="phones">
    <h2 class="h2">Children's phones</h2>
    <p>Give a child their own phone: make a one-time code here and type it on their phone. That phone then shows only that child and syncs with this one. It doesn't need a Google account. Any child can still use this phone.</p>
    ${ps.length ? ps.map(p => `
      <div class="phone-kid">
        <h3>${esc(p.avatar)} ${esc(p.name)}</h3>
        <div class="code-slot" data-code-for="${esc(p.id)}">${codeHTML(p)}</div>
        <ul class="phone-list" data-phones-for="${esc(p.id)}"><li class="hint">Checking for linked phones…</li></ul>
      </div>`).join('') : '<p class="hint">Add a child first.</p>'}
    <p class="msg bad" id="phonesMsg" role="status" hidden></p>
  </section>`;
}

function phonesMessage(text) {
  const m = document.getElementById('phonesMsg');
  if (!m) return;
  m.textContent = text;
  m.hidden = !text;
}

async function fillPhones() {
  if (!app.querySelector('#phones .phone-list')) return;
  let list;
  try {
    list = await sync.phones();
  } catch (err) {
    if (screen !== 'parents') return;
    app.querySelectorAll('#phones .phone-list').forEach(ul => { ul.innerHTML = `<li class="hint">Couldn't check linked phones: ${esc(err.message)}</li>`; });
    return;
  }
  if (screen !== 'parents') return;
  const date = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  app.querySelectorAll('#phones .phone-list').forEach(ul => {
    const mine = list.filter(d => d.kid === ul.dataset.phonesFor).sort((a, b) => (b.at || 0) - (a.at || 0));
    ul.innerHTML = mine.length ? mine.map(d => `
      <li class="phone-row"><span>📱 ${esc(d.label || 'Phone')}, linked ${date(d.at || Date.now())}</span>
        <button class="small-btn danger" data-action="remove-phone" data-phone="${esc(d.id)}">Remove</button></li>`).join('')
      : '<li class="hint">No phone linked yet.</li>';
  });
}

async function onMakeCode(b) {
  const p = store.getProfile(b.dataset.id);
  if (!p) return;
  b.disabled = true;
  b.textContent = 'Making a code…';
  phonesMessage('');
  try {
    await sync.syncNow(); // the child's progress has to be in the account first
    await sync.makeCode(p.id, p.name);
  } catch (err) {
    phonesMessage(err.message);
  }
  const slot = app.querySelector(`[data-code-for="${CSS.escape(p.id)}"]`);
  if (slot && screen === 'parents') slot.innerHTML = codeHTML(p);
}

async function onCancelCode(b) {
  const p = store.getProfile(b.dataset.id);
  if (!p) return;
  b.disabled = true;
  try { await sync.cancelCode(p.id); } catch (err) { phonesMessage(err.message); }
  const slot = app.querySelector(`[data-code-for="${CSS.escape(p.id)}"]`);
  if (slot && screen === 'parents') slot.innerHTML = codeHTML(p);
}

async function onRemovePhone(b) {
  if (b.dataset.sure !== 'yes') {
    b.dataset.sure = 'yes';
    b.textContent = 'Tap again to remove';
    return;
  }
  b.disabled = true;
  try {
    await sync.removePhone(b.dataset.phone);
    b.closest('li').innerHTML = '<span class="hint">Removed. That phone no longer syncs.</span>';
  } catch (err) {
    phonesMessage(err.message);
    b.disabled = false;
  }
}

// ---------- Linking a child's phone with a code ----------

let linking = null; // the code being used: { family, kid, name, code }

function showLinkCode(message = '') {
  current = null;
  lesson = null;
  view('link', `
    <header class="top row">${backButton(store.profiles().length ? 'parents' : 'pick')}<h1 class="hello">I have a code</h1></header>
    <main>
      <form class="card form" id="codeForm" novalidate>
        <p class="lead">A grown-up makes the code on their phone: <b>For grown-ups</b> → <b>Children's phones</b> → <b>Link a phone</b>. Type it here.</p>
        <label class="field"><span class="label">Code</span>
          <input name="code" class="code-input" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="9" placeholder="K7M 2QX" required></label>
        <p class="msg${message ? ' bad' : ''}" id="codeMsg" role="status" ${message ? '' : 'hidden'}>${esc(message)}</p>
        <button class="primary" type="submit" id="codeBtn">Link this phone</button>
      </form>
    </main>`);
}

function codeMessage(text, bad = true) {
  const m = document.getElementById('codeMsg');
  if (!m) return;
  m.textContent = text;
  m.classList.toggle('bad', bad);
  m.hidden = !text;
}

async function onCode(form) {
  const btn = document.getElementById('codeBtn');
  btn.disabled = true;
  btn.textContent = 'Checking…';
  codeMessage('Checking the code…', false);
  try {
    linking = await sync.checkCode(form.code.value);
  } catch (err) {
    if (screen !== 'link') return;
    btn.disabled = false;
    btn.textContent = 'Link this phone';
    return codeMessage(err.message);
  }
  // Other children on this phone will be taken off it: say so first.
  const others = store.profiles().filter(p => p.id !== linking.kid && !sameName(p.name, linking.name));
  if (others.length) return showLinkConfirm(others);
  return finishLink();
}

function showLinkConfirm(others) {
  const names = others.map(p => p.name).join(', ').replace(/, ([^,]*)$/, ' and $1');
  view('link-confirm', `
    <header class="top row">${backButton('link-cancel')}<h1 class="hello">${esc(linking.name)}'s phone</h1></header>
    <main class="stack">
      <section class="card">
        <p class="lead">This code is for <b>${esc(linking.name)}</b>.</p>
        <p>This phone also has <b>${esc(names)}</b>. Linking it to ${esc(linking.name)} takes ${others.length === 1 ? 'them' : 'them all'} off this phone, with their progress and recordings here.</p>
        <p class="hint">If their progress is in a family account, it's safe there. If not, save a backup first.</p>
      </section>
      <button class="secondary" data-action="export">💾 Save a backup first</button>
      <button class="primary" data-action="link-go">Link this phone to ${esc(linking.name)}</button>
      <button class="ghost" data-action="link-cancel">Cancel</button>
    </main>`);
}

async function finishLink() {
  const found = linking;
  view('link-wait', `<main class="center"><h1 class="logo small">Linking…</h1><p class="sub">Getting ${esc(found.name)}'s progress.</p></main>`);
  let label = /iPhone|iPad/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android phone' : 'Phone';
  try {
    const hi = await navigator.userAgentData?.getHighEntropyValues?.(['model']);
    if (hi?.model) label = hi.model;
  } catch { /* the plain label will do */ }
  try {
    await sync.useCode(found, label);
  } catch (err) {
    linking = null;
    return showLinkCode(err.message);
  }
  linking = null;
  const p = store.getProfile(found.kid);
  view('linked', `
    <main class="done">
      <div class="done-cast">${characterHTML('Tito', 'char big')}${characterHTML('Lola', 'char big')}</div>
      <h1 class="logo small">This is ${esc(found.name)}'s phone now!</h1>
      <p class="sub">${p ? `${esc(found.name)}'s progress is here, and it syncs with the family.` : `${esc(found.name)}'s progress will appear as soon as the phone is online.`}</p>
      <button class="primary huge" ${p ? `data-action="open" data-id="${esc(p.id)}"` : 'data-action="pick"'}>Let's go!</button>
    </main>`);
}

// A child's phone that is linked but hasn't got the child's progress yet (it was offline).
function showWaitingForChild() {
  const acc = sync.account();
  view('pick', `
    <header class="top"><h1 class="logo app-name">Bolo Bolo</h1></header>
    <main class="stack">
      <section class="card">
        <p class="lead">Getting <b>${esc(acc.name)}</b>'s progress…</p>
        <p data-sync="long">${esc(syncText('long'))}</p>
        <p class="hint">This needs the internet the first time.</p>
        <button class="small-btn" data-action="sync-now">Try again</button>
      </section>
    </main>
    <footer class="foot"><button class="secondary" data-action="parents">For grown-ups</button></footer>`);
}

function googleMessage(html, bad = true) {
  const m = document.getElementById('googleMsg');
  if (!m) return;
  m.innerHTML = html;
  m.classList.toggle('bad', bad);
  m.hidden = !html;
}

async function onGoogle(b) {
  b.disabled = true;
  const label = b.innerHTML;
  b.textContent = 'Opening Google…';
  googleMessage('');
  signinMessage('');
  const reset = () => { b.disabled = false; b.innerHTML = label; };
  try {
    const res = await sync.signInGoogle();
    if (res?.closed) {
      reset();
      return googleMessage(installedApp()
        ? `The Google window closed before signing in finished. Installed apps sometimes can't finish Google sign-in. Open Bolo Bolo in your browser, sign in there, then come back to this app.`
        : 'The Google window closed before signing in finished. Tap Continue with Google to try again.');
    }
    let msg = signedInMessage(sync.account()?.email || 'your Google account', res);
    if (cameToSignIn) msg += ' You can go back to the Bolo Bolo app now. It is signed in too.';
    cameToSignIn = false;
    showParents(msg);
  } catch (err) {
    if (screen !== 'signin') return;
    reset();
    googleMessage(esc(err.message));
  }
}

// Another tab (such as Chrome, after Google sign-in for the installed app) signed this phone in
// or out: start again with what it saved.
let knownUid = null;
function checkAccountElsewhere() {
  if ((sync.account()?.uid || null) !== knownUid) location.reload();
}

function signedInMessage(email, res) {
  const st = sync.syncState();
  let msg = `Signed in as ${email}.`;
  if (st.status === 'ok') {
    msg += store.profiles().length ? " The children's progress is saved to the family account." : '';
    if (res?.added?.length) msg += ` From the account: ${res.added.join(', ')}.`;
  } else if (st.status === 'offline') {
    msg += ' Progress will sync when the phone is online.';
  } else if (st.message) {
    msg += ` Syncing hasn't worked yet: ${st.message}`;
  }
  return msg;
}

function showSignIn() {
  current = null;
  lesson = null;
  const email = sync.account()?.email || '';
  view('signin', `
    <header class="top row">${backButton(store.profiles().length ? 'parents' : 'pick')}<h1 class="hello">Sign in</h1></header>
    <main>
      <section class="card google-card">
        <p class="lead">Sign in on a grown-up's phone. Each Google account is one family. Children's own phones use a code instead.</p>
        ${cameToSignIn ? '<p class="msg">Tap <b>Continue with Google</b> and choose your account. Then go back to the Bolo Bolo app: it will be signed in too.</p>' : ''}
        ${googleInChrome()
          ? `<a class="google-btn" href="${esc(chromeLink('?signin=google'))}">${GOOGLE_G} Continue with Google</a>
             <p class="hint">Google sign-in opens in Chrome. Choose your account there, then come back to this app.</p>`
          : `<button class="google-btn" data-action="google">${GOOGLE_G} Continue with Google</button>`}
        <p class="msg" id="googleMsg" role="status" hidden></p>
      </section>
      <h2 class="h2 or-line">Or with an email and password</h2>
      <form class="card form" id="signinForm" novalidate>
        <p class="lead">If you were given an email and password for Bolo Bolo, use them here.</p>
        <label class="field"><span class="label">Email</span>
          <input name="email" type="email" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" value="${esc(email)}" required></label>
        <label class="field"><span class="label">Password</span>
          <input name="password" type="password" autocomplete="current-password" required></label>
        <label class="field-row check"><input type="checkbox" id="showPassword"><span>Show the password</span></label>
        <p class="msg" id="signinMsg" role="status" hidden></p>
        <button class="primary" type="submit" id="signinBtn">Sign in</button>
        <button class="link" type="button" data-action="forgot">Forgot the password?</button>
      </form>
    </main>`);
  document.getElementById('showPassword').addEventListener('change', e => {
    document.querySelector('#signinForm [name="password"]').type = e.target.checked ? 'text' : 'password';
  });
}

function signinMessage(text, bad = false) {
  const m = document.getElementById('signinMsg');
  if (!m) return;
  m.textContent = text;
  m.classList.toggle('bad', bad);
  m.hidden = !text;
}

const GOOGLE_G = `<svg class="g-logo" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.2l7.9 6.2C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.8c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C1 16.6 0 20.2 0 24s1 7.4 2.7 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.8c-2.1 1.4-4.8 2.2-8.5 2.2-6.2 0-11.5-4.1-13.4-9.9l-7.9 6.2C6.6 42.6 14.6 48 24 48z"/></svg>`;

async function onSignIn(form) {
  const email = form.email.value.trim();
  const password = form.password.value;
  if (!email || !password) return signinMessage('Type the email address and the password.', true);
  const btn = document.getElementById('signinBtn');
  btn.disabled = true;
  btn.textContent = 'Signing in…';
  signinMessage('');
  try {
    const res = await sync.signIn(email, password);
    showParents(signedInMessage(email, res));
  } catch (err) {
    if (screen !== 'signin') return;
    btn.disabled = false;
    btn.textContent = 'Sign in';
    signinMessage(err.message, true);
  }
}

async function onForgot() {
  const email = document.querySelector('#signinForm [name="email"]')?.value.trim();
  if (!email) return signinMessage('Type your email address above first, then tap "Forgot the password?" again.', true);
  signinMessage('Sending…');
  try {
    await sync.resetPassword(email);
    signinMessage(`If ${email} has a Bolo Bolo login, an email with a link to set a new password is on its way. Check the spam folder too.`);
  } catch (err) {
    signinMessage(err.message, true);
  }
}

// Progress arrived from another phone: show it, unless the screen is busy with something else.
function onSyncData(res) {
  for (const [from, to] of res.renames) {
    if (current === from) current = to;
    app.querySelectorAll(`[data-id="${CSS.escape(from)}"]`).forEach(el => { el.dataset.id = to; });
  }
  if (screen === 'pick') {
    const only = store.profiles();
    return childMode() && only.length === 1 ? showChild(only[0].id) : showPick();
  }
  if (screen === 'parents') return showParents();
  if (current && !store.getProfile(current)) return showPick();
  if (screen === 'child') return showChild(current);
}

function onSyncStatus(st) {
  knownUid = st.account?.uid || null;
  app.querySelectorAll('[data-sync]').forEach(el => {
    el.textContent = syncText(el.dataset.sync);
    if (el.dataset.sync === 'long') el.classList.toggle('bad', ['error', 'signin', 'unlinked'].includes(st.status));
  });
  // Redraw the account card if the phone was signed in or out, or needs to sign in again.
  if (screen === 'parents') {
    const shownIn = !!app.querySelector('#account [data-sync="long"]');
    const signinShown = !!app.querySelector('#account [data-action="signin"], #account [data-action="link-code"]');
    const needsAgain = ['signin', 'unlinked'].includes(st.status);
    if (shownIn !== !!st.account || (shownIn && needsAgain !== signinShown)) showParents();
  }
}

function exportBackup() {
  const blob = new Blob([store.exportData()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `bolo-bolo-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// ---------- Taps ----------

app.addEventListener('click', e => {
  const b = e.target.closest('[data-action]');
  if (!b || b.disabled) return;
  const id = b.dataset.id;
  if (b.dataset.action.startsWith('talk-')) return talkAction(b.dataset.action, b);
  switch (b.dataset.action) {
    case 'open': story = null; stopReading(); stopTalk(); endPlan(); return showChild(id);
    case 'add': return childMode() ? showPick() : showAddChild();
    case 'pick': stopTalk(); endPlan(); return showPick();
    case 'parents': return showParents();
    case 'subject': {
      store.updateProfile(current, { subject: b.dataset.subject });
      stopSpeaking();
      showChild(current);
      return app.querySelector(`[data-action="subject"][data-subject="${b.dataset.subject}"]`)?.focus();
    }
    case 'test-voice-en': return speak('Hello! My name is Tito. How are you today?', { lang: 'en' });
    case 'start': return startLesson();
    case 'quit': {
      stopReading();
      story = null;
      if (lesson?.unit) return showUnit(lesson.unit);
      return showChild(current);
    }
    case 'unit': return showUnit(b.dataset.unit);
    case 'unit-start': return startLesson(b.dataset.unit);
    case 'open-current': return showChild(current);
    case 'hear-word': { const w = word(b.dataset.id); return w && sayT(voiceText(w)); }
    case 'story': return startStory(b.dataset.unit);
    case 'story-next': return storyMove(1);
    case 'story-back': return storyMove(-1);
    case 'story-read': return readPage();
    case 'story-line': return readPage(Number(b.dataset.i) || 0, true);
    case 'story-en': {
      story.showEn = !story.showEn;
      stopReading();
      showStoryPage(false);
      return app.querySelector('[data-action="story-en"]')?.focus();
    }
    case 'story-hear-q': return story && sayT(story.st.questions[story.q].target);
    case 'story-answer': return onStoryAnswer(b);
    case 'story-q-next': return nextStoryQuestion();
    case 'story-again': return story && startStory(story.st.unit);
    case 'next': return next();
    case 'hear': return lesson && sayT(voiceText(word(lesson.steps[lesson.i].id)));
    case 'hear-ex': return lesson && sayT(word(lesson.steps[lesson.i].id).examples[Number(b.dataset.i) || 0]?.target || '');
    case 'answer': return onAnswer(b);
    case 'key': return insertKey(b.dataset.key);
    case 'dontknow': return onTyped(null);
    case 'mic': return onMic(b);
    case 'test-voice': { const c = COURSES[b.dataset.course] || COURSES.es; return speak(c.testLine, { lang: c.lang }); }
    case 'export': return exportBackup();
    case 'signin': return showSignIn();
    case 'google': return onGoogle(b);
    case 'link-code': return showLinkCode();
    case 'link-go': return finishLink();
    case 'link-cancel': linking = null; return showLinkCode();
    case 'make-code': return onMakeCode(b);
    case 'cancel-code': return onCancelCode(b);
    case 'remove-phone': return onRemovePhone(b);
    case 'unlink': {
      if (b.dataset.sure !== 'yes') {
        b.dataset.sure = 'yes';
        b.textContent = `Tap again to unlink`;
        return;
      }
      return sync.unlinkThisPhone().then(() => showPick());
    }
    case 'milestones': return showMilestones(id);
    case 'milestone-card': {
      const p = store.getProfile(id);
      if (!p) return showPick();
      const from = screen;
      return showPicture(milestoneCard(p, b.dataset.mid), from === 'milestones' ? () => showMilestones(p.id) : () => showChild(p.id));
    }
    case 'progress-card': {
      const p = store.getProfile(id);
      return p && showPicture(progressCard(p, b.dataset.subject), () => showMilestones(p.id));
    }
    case 'share-image': return onSharePicture();
    case 'save-image': return onSavePicture();
    case 'share-back': return (shareBack || (() => showChild(current)))();
    case 'forgot': return onForgot();
    case 'sync-now': return sync.syncNow();
    case 'signout': {
      if (b.dataset.sure !== 'yes') {
        b.dataset.sure = 'yes';
        b.textContent = 'Tap again to sign out (progress stays on this phone)';
        return;
      }
      return sync.signOut().then(() => showParents('Signed out. Progress stays on this phone, but it no longer syncs.'));
    }
    case 'mode': {
      const p = store.getProfile(id);
      if (p) store.updateProfile(id, { mode: p.mode === 'young' ? 'older' : 'young' });
      return showParents();
    }
    case 'delete': {
      const p = store.getProfile(id);
      if (!p) return showParents();
      if (b.dataset.sure !== 'yes') {
        b.dataset.sure = 'yes';
        b.textContent = `Tap again to remove ${p.name} and all their progress`;
        return;
      }
      store.deleteProfile(id);
      deleteRecordings(id);
      return showParents(`${p.name} was removed.`);
    }
  }
});

app.addEventListener('submit', e => {
  if (e.target.id === 'typeForm') {
    e.preventDefault();
    onTyped(document.getElementById('answer').value);
  }
  if (e.target.id === 'signinForm') {
    e.preventDefault();
    onSignIn(e.target);
  }
  if (e.target.id === 'codeForm') {
    e.preventDefault();
    onCode(e.target);
  }
});

// Android's back button steps back inside the app instead of closing it.
function goBack() {
  if (screen.startsWith('talk-')) { stopTalk(); endPlan(); return showChild(current); }
  if (screen === 'signin') return store.profiles().length ? showParents() : showPick();
  if (screen === 'share') return (shareBack || (() => showChild(current)))();
  if (screen === 'link' || screen === 'link-confirm') { linking = null; return store.profiles().length && !childMode() ? showParents() : showPick(); }
  if (screen === 'milestones') return showChild(current);
  if (screen === 'lesson' && lesson?.unit) return showUnit(lesson.unit);
  if (['lesson', 'done', 'empty', 'story', 'story-q', 'story-done', 'unit'].includes(screen)) { stopReading(); story = null; return showChild(current); }
  if (screen !== 'pick') return showPick();
}

async function init() {
  view('loading', '<main class="center"><h1 class="logo app-name">Bolo Bolo</h1><p class="sub">Loading…</p></main>');
  const set = store.settings();
  setEnglish({ voice: set.enVoice, listen: set.enListen });
  initVoices();
  initTalk({ view, backButton, framed, getContent: () => all, getCurrent: () => current, showChild,
    milestones: p => (p ? milestoneHTML(awardMilestones(p), p) : '') });
  try {
    all = await loadContent();
    useCourse('es');
  } catch (err) {
    view('error', `<main class="center"><h1 class="logo small">Oops</h1><p class="sub">The lessons could not load. Check the internet connection and try again.</p><p class="hint">${esc(err.message)}</p></main>`);
    return;
  }
  if (!framed) {
    history.replaceState({ app: 'root' }, '');
    history.pushState({ app: 'in' }, '');
    window.addEventListener('popstate', () => { history.pushState({ app: 'in' }, ''); goBack(); });
  }
  const only = store.profiles();
  const params = new URLSearchParams(location.search);
  if (params.get('signin') === 'google') {
    history.replaceState(null, '', location.pathname);
    cameToSignIn = accountOK() && sync.account()?.kind !== 'parent';
  }
  if (cameToSignIn) showSignIn();
  else if (childMode() && only.length === 1) showChild(only[0].id);
  else showPick();
  if (accountOK()) {
    knownUid = sync.account()?.uid || null;
    window.addEventListener('storage', e => { if (e.key === 'bolo-bolo-account') checkAccountElsewhere(); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkAccountElsewhere(); });
    sync.initSync({
      isBusy: () => ['lesson', 'story', 'story-q'].includes(screen) || (screen.startsWith('talk-') && screen !== 'talk-done'),
      onData: onSyncData,
      onStatus: onSyncStatus,
      renameRecordings,
      removeRecordings: deleteRecordings,
    });
  }
  if (!framed && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init();
