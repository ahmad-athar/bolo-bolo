// My Dad's App — Spanish lessons and English speaking practice for children. Screens, lessons and the grown-ups page.
import { loadContent } from './content.js';
import * as store from './store.js';
import { buildSession, poolFor } from './lesson.js';
import { grade, introduce, isMastered, isLearned, isDue } from './srs.js';
import { speak, stopSpeaking, initVoices, voiceInfo, canListen, listen, setEnglish } from './speech.js';
import { characterHTML, castInfo, castKey } from './characters.js';
import { esc, checkTyped, checkSpoken } from './text.js';
import { initTalk, talkHomeHTML, talkAction, stopTalk, endPlan, talkParentsHTML, fillRecordings } from './talk-ui.js';
import { deleteRecordings } from './recorder.js';

const app = document.getElementById('app');
const AVATARS = ['🦁', '🐼', '🦊', '🐸', '🐯', '🐨', '🦄', '🐧'];
const PRAISE = ['¡Muy bien!', '¡Excelente!', '¡Bravo!', '¡Genial!', '¡Perfecto!'];
const ACCENT_KEYS = ['á', 'é', 'í', 'ó', 'ú', 'ñ', 'ü', '¿', '¡'];

// Inside another page (such as a preview), the microphone, downloads and offline mode are blocked.
const framed = (() => { try { return window.self !== window.top; } catch { return true; } })();
const micOK = () => !framed && canListen();

let content = null;
let screen = 'loading';
let current = null; // id of the child whose page is open
let lesson = null;
let story = null; // the story being read, if any
let userActed = false;
['pointerdown', 'keydown'].forEach(t => window.addEventListener(t, () => { userActed = true; }, { capture: true, passive: true }));

const word = id => content.byId.get(id);
// "tengo … años" can't be read out as it stands, so the voice reads the example instead.
const voiceText = w => (/\s…\s/.test(w.es) && w.exEs ? w.exEs : w.es);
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
  if (!ps.length) return showAddChild(true);
  view('pick', `
    <header class="top"><h1 class="logo app-name">My Dad's App</h1><p class="sub">Who's learning today?</p></header>
    <main class="stack">
      ${ps.map(p => `
        <button class="kid" data-action="open" data-id="${esc(p.id)}" aria-label="${esc(p.name)}, ${store.currentStreak(p)} ${daysWord(store.currentStreak(p))} in a row">
          <span class="avatar" aria-hidden="true">${esc(p.avatar)}</span>
          <span class="kid-name">${esc(p.name)}</span>
          <span class="kid-meta" aria-hidden="true">🔥 ${store.currentStreak(p)}</span>
        </button>`).join('')}
      <button class="ghost" data-action="add">+ Add a child</button>
    </main>
    <footer class="foot"><button class="secondary" data-action="parents">For grown-ups</button>
      ${framed ? '<p class="foot-note">Preview: speaking practice, offline use and backups work once the app is installed on the phone.</p>' : ''}</footer>`);
}

function showAddChild(first = false) {
  view('add', `
    <header class="top">
      ${first ? '' : backButton('pick')}
      <h1 class="logo small">${first ? '¡Bienvenidos!' : 'Add a child'}</h1>
      ${first ? '<p class="sub">Make a profile for each child.</p>' : ''}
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

function stats(p) {
  const pool = poolFor(content, p.mode);
  const prog = store.getProgress(p.id);
  const byUnit = content.units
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

// The switch at the top of a child's page: Spanish lessons or English talk.
function subjectSwitch(subject) {
  const btn = (key, icon, label) => `
    <button class="subject${subject === key ? ' on' : ''}" data-action="subject" data-subject="${key}" aria-pressed="${subject === key}">
      <span aria-hidden="true">${icon}</span> ${label}</button>`;
  return `<div class="subjects" role="group" aria-label="What to practise">${btn('es', '📚', 'Spanish')}${btn('talk', '🗣️', 'English talk')}</div>`;
}

function showChild(id) {
  const p = store.getProfile(id);
  if (!p) return showPick();
  current = id;
  lesson = null;
  if (p.subject === 'talk') {
    view('child', `
      <header class="top row">${backButton('pick')}
        <span class="avatar big">${esc(p.avatar)}</span><h1 class="hello">Hi, ${esc(p.name)}!</h1></header>
      ${subjectSwitch('talk')}
      <main>${talkHomeHTML(p)}</main>`);
    return;
  }
  const s = stats(p);
  const unitNow = s.byUnit.find(u => u.learned < u.total) || s.byUnit[s.byUnit.length - 1];
  view('child', `
    <header class="top row">${backButton('pick')}
      <span class="avatar big">${esc(p.avatar)}</span><h1 class="hello">¡Hola, ${esc(p.name)}!</h1></header>
    ${subjectSwitch('es')}
    <main>
      <div class="stats">
        <div class="stat"><b>🔥 ${store.currentStreak(p)}</b><span>${daysWord(store.currentStreak(p))} in a row</span></div>
        <div class="stat"><b>⭐ ${s.mastered}</b><span>words mastered</span></div>
        <div class="stat"><b>📚 ${s.learned}</b><span>words learned</span></div>
      </div>
      <button class="primary huge" data-action="start">Start today's lesson</button>
      ${unitNow ? `<p class="now">Now on <b>Unit ${unitNow.n}: ${esc(unitNow.theme)}</b></p>` : ''}
      ${(() => {
        const ready = s.byUnit.find(u => content.stories.has(u.n) && u.learned >= u.total && !p.stories?.[u.n]);
        return ready ? `<button class="story-banner" data-action="story" data-unit="${ready.n}">
          ${characterHTML('Lola', 'char tiny')}<span><b>New story!</b> <span lang="es">${esc(content.stories.get(ready.n).title)}</span></span></button>` : '';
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
  lesson = { p, unit, steps, i: 0, locked: false, tries: 0, right: 0, graded: 0, newWords: steps.filter(s => s.kind === 'intro').length };
  showStep();
}

function optionButtons(s, field) {
  const lang = field === 'es' ? ' lang="es"' : '';
  return s.options.map(id => `<button class="opt" data-action="answer" data-id="${esc(id)}"${lang}>${esc(word(id)[field])}</button>`).join('');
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
      <h2 class="es"><span lang="es">${esc(w.es)}</span> <button class="say-btn" data-action="hear" aria-label="Hear the word again"><span aria-hidden="true">🔊</span></button></h2>
      <p class="en">${esc(w.en)}</p>
      ${!young && w.examples.length ? `
        <div class="example">
          <p class="ex-title">Examples</p>
          ${w.examples.map((ex, i) => `
            <div class="ex-row">
              <button class="mini" data-action="hear-ex" data-i="${i}" aria-label="Hear example ${i + 1}"><span aria-hidden="true">🔊</span></button>
              <div><p class="ex-es" lang="es">${esc(ex.es)}</p><p class="ex-en">${esc(ex.en)}</p></div>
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
  } else if (s.kind === 'chooseSpanish') {
    body = `
      <p class="prompt">How do you say this in Spanish?</p>
      ${picHTML(w, 'pic small')}
      <h2 class="en-big">${esc(w.en)}</h2>
      <div class="list">${optionButtons(s, 'es')}</div>`;
  } else if (s.kind === 'type') {
    body = `
      <p class="prompt">Write it in Spanish</p>
      ${picHTML(w, 'pic small')}
      <h2 class="en-big">${esc(w.en)}</h2>
      <form id="typeForm" class="type-form">
        <input id="answer" aria-label="Your answer in Spanish" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" lang="es" placeholder="Escribe aquí">
        <div class="accents">${ACCENT_KEYS.map(c => `<button type="button" class="key" data-action="key" data-key="${c}" aria-label="Type ${c}">${c}</button>`).join('')}</div>
        <button class="primary" type="submit">Check</button>
        <button type="button" class="secondary" data-action="dontknow">I don't know</button>
      </form>`;
  } else if (s.kind === 'say') {
    const mic = micOK();
    body = `
      <p class="prompt">${young ? 'Listen, then say it!' : 'Say it out loud'}</p>
      ${picHTML(w)}
      <h2 class="es"><span lang="es">${esc(w.es)}</span> <button class="say-btn" data-action="hear" aria-label="Hear the word again"><span aria-hidden="true">🔊</span></button></h2>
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
  if (['intro', 'listenPick', 'listenMeaning', 'say'].includes(s.kind)) speak(voiceText(w));
  if (s.kind === 'type') document.getElementById('answer')?.focus();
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

function feedback(kind, lines = [], action = 'next') {
  const fb = document.getElementById('fb');
  const title = kind === 'good' ? choose(PRAISE) : kind === 'bad' ? '¡Casi! Almost!' : 'Good try!';
  fb.className = `feedback ${kind}`;
  fb.hidden = false;
  fb.innerHTML = `
    <div class="fb-text"><b>${title}</b>${lines.filter(Boolean).map(l => `<span>${esc(l)}</span>`).join('')}</div>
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
  const reveal = s.kind === 'listenPick' ? `${w.es} = ${w.en}` : s.kind === 'listenMeaning' ? `${w.es} = ${w.en}` : `${w.en} = ${w.es}`;
  feedback(ok ? 'good' : 'bad', [ok && s.kind === 'listenPick' ? '' : reveal]);
  speak(voiceText(w));
}

function onTyped(value) {
  const L = lesson;
  if (!L || L.locked) return;
  const s = L.steps[L.i];
  const w = word(s.id);
  if (value !== null && !value.trim()) return;
  L.locked = true;
  const r = value === null ? { ok: false, note: '' } : checkTyped(value, w.es);
  const input = document.getElementById('answer');
  input.disabled = true;
  input.classList.add(r.ok ? 'right' : 'wrong');
  record(s, r.ok);
  feedback(r.ok ? 'good' : 'bad', r.ok ? [r.note] : [`The answer is: ${w.es}`]);
  speak(voiceText(w));
}

function insertKey(ch) {
  const input = document.getElementById('answer');
  if (!input || input.disabled) return;
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  input.value = input.value.slice(0, start) + ch + input.value.slice(end);
  input.focus();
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
  const r = await listen();
  if (lesson !== L || L.steps[L.i] !== s) return; // moved on meanwhile
  btn.disabled = false;
  btn.classList.remove('listening');
  if (r.ok && checkSpoken(r.heard, w.es)) {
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
    feedback('okay', [`Keep practising: ${w.es}`]);
    return;
  }
  label.textContent = 'Try again';
  hint.textContent = r.heard?.[0] ? `I heard "${r.heard[0]}". Listen and try once more.` : "I didn't hear you. Speak a little louder.";
  speak(voiceText(w));
}

function next() {
  if (!lesson) return;
  lesson.i++;
  showStep();
}

function finishLesson() {
  const L = lesson;
  store.finishDay(L.p.id);
  const p = store.getProfile(L.p.id);
  lesson = null;
  view('done', `
    <main class="done">
      <div class="confetti" aria-hidden="true">🎉</div>
      <h1 class="logo small">¡Terminaste!</h1>
      <p class="sub">${L.unit ? `You finished practising Unit ${L.unit}: ${esc(content.units.find(u => u.n === L.unit)?.theme || '')}.` : "You finished today's lesson."}</p>
      <div class="stats">
        <div class="stat"><b>🆕 ${L.newWords}</b><span>new words</span></div>
        <div class="stat"><b>✅ ${L.right}/${L.graded}</b><span>right first time</span></div>
        <div class="stat"><b>🔥 ${store.currentStreak(p)}</b><span>${daysWord(store.currentStreak(p))} in a row</span></div>
      </div>
      ${L.unit ? `<button class="secondary" data-action="unit-start" data-unit="${L.unit}"><span aria-hidden="true">🔁</span> Do Unit ${L.unit} again</button>` : ''}
      <button class="primary huge" data-action="open" data-id="${esc(p.id)}">Back to my page</button>
    </main>`);
  speak('¡Muy bien!');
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
        <li><button class="word-row" data-action="hear-word" data-id="${esc(w.id)}" aria-label="${esc(w.es)}, ${esc(w.en)}, ${st.text}. Tap to hear.">
          <span class="wr-pic${multi(w.pic) ? ' multi' : ''}" aria-hidden="true">${esc(w.pic || '🔤')}</span>
          <span class="wr-text"><span class="wr-es" lang="es">${esc(w.es)}</span><span class="wr-en">${esc(w.en)}</span></span>
          <span class="wr-status st-${st.text}" aria-hidden="true" title="${st.text}">${st.icon}</span>
        </button></li>`;
      }).join('')}</ul>
      <p class="legend">⭐ mastered · ✓ learned · • new</p>
    </main>`);
}


// ---------- Stories ----------

function storyButton(p, u) {
  const st = content.stories.get(u.n);
  const read = p.stories?.[u.n];
  const isNew = !read && u.learned >= u.total;
  const label = read ? 'Read again' : isNew ? 'New story!' : 'Story';
  return `<button class="story-btn${isNew ? ' is-new' : ''}" data-action="story" data-unit="${u.n}">
    <span aria-hidden="true">📖</span> ${label}: <span lang="es">${esc(st.title)}</span>${read ? ' <span aria-label="finished">✓</span>' : ''}</button>`;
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
      <h1 class="story-title"><span lang="es">${esc(S.st.title)}</span> <span class="page-num">Page ${S.page + 1} of ${total}</span></h1>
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
            <div class="line-text"><span class="who">${esc(c.name)}</span><p class="line-es" lang="es">${esc(l.es)}</p>${S.showEn ? `<p class="line-en">${esc(l.en)}</p>` : ''}</div>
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
    await speak(page.lines[i].es, { pitch: castInfo(page.lines[i].who).pitch, rate: 0.8 });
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

function storyOption(o, i) {
  const key = castKey(o);
  if (key && castInfo(o).name.toLowerCase() === o.trim().toLowerCase()) {
    return `<button class="opt story-opt char-opt" data-action="story-answer" data-i="${i}" aria-label="${esc(o)}">${characterHTML(o, 'char')}</button>`;
  }
  const pic = o.slice(0, o.length - stripPic(o).length).trim();
  return `<button class="opt story-opt" data-action="story-answer" data-i="${i}">
    ${pic ? `<span class="opt-pic" aria-hidden="true">${esc(pic)}</span>` : ''}<span class="opt-text" lang="es">${esc(stripPic(o))}</span></button>`;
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
      <h1 class="es q-es"><span lang="es">${esc(q.es)}</span> <button class="say-btn" data-action="story-hear-q" aria-label="Hear the question"><span aria-hidden="true">🔊</span></button></h1>
      <p class="en">${esc(q.en)}</p>
      <div class="story-opts">${S.opts.map(storyOption).join('')}</div>
    </main>
    <div class="feedback" id="fb" role="status" hidden></div>`);
  speak(q.es);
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
  feedback(ok ? 'good' : 'bad', ok ? [] : [`The answer is: ${stripPic(q.answer)}`], 'story-q-next');
  speak(stripPic(q.answer), { pitch: castInfo(q.answer).pitch || 1 });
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
  store.markStoryRead(S.p.id, S.st.unit, S.right, S.st.questions.length);
  view('story-done', `
    <main class="done">
      <div class="done-cast">${characterHTML('Tito', 'char big')}${characterHTML('Lola', 'char big')}</div>
      <h1 class="logo small">¡Muy bien!</h1>
      <p class="sub">You finished the story <b lang="es">${esc(S.st.title)}</b>.</p>
      ${S.st.questions.length ? `<div class="stats one"><div class="stat"><b>✅ ${S.right}/${S.st.questions.length}</b><span>questions right</span></div></div>` : ''}
      <div class="card tip">
        <h2 class="h2">Act it out!</h2>
        <p>One of you is Tito and the other is Lola. Read the story out loud together, in Spanish. A grown-up can be the teacher.</p>
      </div>
      <button class="secondary" data-action="story-again"><span aria-hidden="true">📖</span> Read it again</button>
      <button class="primary huge" data-action="open" data-id="${esc(S.p.id)}">Back to my page</button>
    </main>`);
  speak('¡Muy bien!');
}

// ---------- For grown-ups ----------

function showParents(message = '') {
  current = null;
  lesson = null;
  const v = voiceInfo();
  const ve = voiceInfo('en');
  const set = store.settings();
  const option = (value, label, now) => `<option value="${value}"${value === now ? ' selected' : ''}>${label}</option>`;
  const ps = store.profiles();
  view('parents', `
    <header class="top row">${backButton('pick')}<h1 class="hello">For grown-ups</h1></header>
    <main class="stack">
      ${message ? `<p class="msg">${esc(message)}</p>` : ''}
      <section class="card">
        <h2 class="h2">Progress</h2>
        ${ps.length ? ps.map(p => {
          const s = stats(p);
          return `
          <div class="pp">
            <h3>${esc(p.avatar)} ${esc(p.name)} <small>${p.mode === 'young' ? 'Pictures and sounds' : 'Reading and typing'}</small></h3>
            <p>🔥 ${store.currentStreak(p)} ${daysWord(store.currentStreak(p))} in a row · 📚 ${s.learned} learned · ⭐ ${s.mastered} mastered, of ${s.total}</p>
            <table class="tbl"><thead><tr><th>Unit</th><th>Learned</th><th>Mastered</th></tr></thead>
              <tbody>${s.byUnit.map(u => `<tr><td>${u.n}. ${esc(u.theme)}</td><td>${u.learned}/${u.total}</td><td>${u.mastered}</td></tr>`).join('')}</tbody></table>
            <div class="row-btns">
              <button class="small-btn" data-action="mode" data-id="${esc(p.id)}">Switch to ${p.mode === 'young' ? 'reading and typing' : 'pictures and sounds'}</button>
              <button class="small-btn danger" data-action="delete" data-id="${esc(p.id)}">Remove</button>
            </div>
          </div>`;
        }).join('') : '<p>No children added yet.</p>'}
        <p class="hint">A word counts as mastered once your child gets it right on two days at least a week apart.</p>
      </section>
      ${ps.length ? `<section class="card">
        <h2 class="h2">English talk</h2>
        ${ps.map(talkParentsHTML).join('')}
        <p class="hint">Recordings stay on this phone and are not part of the backup. The app keeps each child's latest 40.</p>
      </section>` : ''}
      <section class="card">
        <h2 class="h2">Sound check</h2>
        <p>${v.ok ? '✅' : '⚠️'} Spanish voice: ${esc(v.label)}</p>
        <button class="small-btn" data-action="test-voice">🔊 Test the voice</button>
        ${v.ok ? '' : '<p class="hint">On Android: open Settings, search for "Text-to-speech", choose Google, then Install voice data, and download Spanish (United States or Mexico).</p>'}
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
        <h2 class="h2">Backup</h2>
        <p>Progress is saved on this phone only. Save a backup now and then, and keep it somewhere safe.</p>
        ${framed ? '<p class="hint">Backups work in the installed app, not in this preview.</p>' : ''}
        <div class="row-btns" ${framed ? 'hidden' : ''}>
          <button class="small-btn" data-action="export">Save a backup</button>
          <label class="small-btn">Restore a backup<input type="file" accept="application/json,.json" id="importFile" hidden></label>
        </div>
      </section>
      <p class="foot-note">Spanish: ${content.words.length} words and phrases in ${content.units.length} units. English talk: ${content.talk.chats.length} chats, ${content.talk.topics.length} topics, ${content.talk.sets.reduce((n, s) => n + s.sentences.length, 0)} sentences to copy.</p>
    </main>`);
  fillRecordings();
  app.querySelectorAll('select[data-setting]').forEach(sel => sel.addEventListener('change', () => {
    store.updateSettings({ [sel.dataset.setting]: sel.value });
    const now = store.settings();
    setEnglish({ voice: now.enVoice, listen: now.enListen });
    if (sel.dataset.setting === 'enVoice') speak('Hello! My name is Tito.', { lang: 'en' });
  }));
  document.getElementById('importFile').addEventListener('change', async e => {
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

function exportBackup() {
  const blob = new Blob([store.exportData()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `hola-backup-${new Date().toISOString().slice(0, 10)}.json`;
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
    case 'add': return showAddChild();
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
    case 'hear-word': { const w = word(b.dataset.id); return w && speak(voiceText(w)); }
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
    case 'story-hear-q': return story && speak(story.st.questions[story.q].es);
    case 'story-answer': return onStoryAnswer(b);
    case 'story-q-next': return nextStoryQuestion();
    case 'story-again': return story && startStory(story.st.unit);
    case 'next': return next();
    case 'hear': return lesson && speak(voiceText(word(lesson.steps[lesson.i].id)));
    case 'hear-ex': return lesson && speak(word(lesson.steps[lesson.i].id).examples[Number(b.dataset.i) || 0]?.es || '');
    case 'answer': return onAnswer(b);
    case 'key': return insertKey(b.dataset.key);
    case 'dontknow': return onTyped(null);
    case 'mic': return onMic(b);
    case 'test-voice': return speak('¡Hola! ¿Cómo estás? Me llamo Lola.');
    case 'export': return exportBackup();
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
});

// Android's back button steps back inside the app instead of closing it.
function goBack() {
  if (screen.startsWith('talk-')) { stopTalk(); endPlan(); return showChild(current); }
  if (screen === 'lesson' && lesson?.unit) return showUnit(lesson.unit);
  if (['lesson', 'done', 'empty', 'story', 'story-q', 'story-done', 'unit'].includes(screen)) { stopReading(); story = null; return showChild(current); }
  if (screen !== 'pick') return showPick();
}

async function init() {
  view('loading', '<main class="center"><h1 class="logo app-name">My Dad\'s App</h1><p class="sub">Loading…</p></main>');
  const set = store.settings();
  setEnglish({ voice: set.enVoice, listen: set.enListen });
  initVoices();
  initTalk({ view, backButton, framed, getContent: () => content, getCurrent: () => current, showChild });
  try {
    content = await loadContent();
  } catch (err) {
    view('error', `<main class="center"><h1 class="logo small">Oops</h1><p class="sub">The lessons could not load. Check the internet connection and try again.</p><p class="hint">${esc(err.message)}</p></main>`);
    return;
  }
  if (!framed) {
    history.replaceState({ app: 'root' }, '');
    history.pushState({ app: 'in' }, '');
    window.addEventListener('popstate', () => { history.pushState({ app: 'in' }, ''); goBack(); });
  }
  showPick();
  if (!framed && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init();
