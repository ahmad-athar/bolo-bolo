// The Talk section: English speaking practice with Tito and Lola.
// Chats (answer out loud), Speak for 30 seconds (talk until the timer ends) and Say it like me (copy a sentence).
import * as store from './store.js';
import { speak, stopSpeaking, canListen, listenLong, englishListenLang } from './speech.js';
import { canRecord, startRecording, play, stopPlaying, saveRecording, listRecordings } from './recorder.js';
import { characterHTML, castInfo, castKey } from './characters.js';
import { esc } from './text.js';
import * as talk from './talk.js';
import { dayKey } from './srs.js';

let ctx = null; // { view, backButton, framed, getContent, getCurrent, showChild }
export function initTalk(c) { ctx = c; }

const PRAISE = ['Great job!', 'Well done!', 'Brilliant!', 'Super!', 'Awesome!'];
const choose = arr => arr[Math.floor(Math.random() * arr.length)];
const pct = (a, b) => (b ? Math.round((a * 100) / b) : 0);
const daysWord = n => (n === 1 ? 'day' : 'days');
// Any talking at all shows as at least 1 minute.
const minutes = secs => (secs > 0 ? Math.max(1, Math.round(secs / 60)) : 0);
const minWord = n => (n === 1 ? 'minute' : 'minutes');
const $ = id => document.getElementById(id);

const micOK = () => !ctx.framed && canListen();
const recOK = () => !ctx.framed && canRecord();
const profile = () => store.getProfile(ctx.getCurrent());
const content = () => ctx.getContent().talk;

let A = null; // the activity on screen
let plan = null; // today's talk, while it runs
let token = 0;

// The characters speak English with the phone's English voice.
function say(text, who = null, { slow = false } = {}) {
  const young = A?.p?.mode === 'young';
  const rate = slow ? 0.6 : young ? 0.85 : 0.95;
  return speak(text, { lang: 'en', rate, pitch: who ? castInfo(who).pitch * 0.92 : 1 });
}

// Stops whatever is talking, listening, recording or counting down.
export function stopTalk() {
  token++;
  stopSpeaking();
  stopPlaying();
  if (A) {
    clearInterval(A.timer);
    A.listener?.stop();
    A.recorder?.stop();
    A.turn?.resolve?.(null);
  }
  A = null;
}

export function endPlan() { plan = null; }

const live = a => a === A && a.tok === token;

function micTrouble(error) {
  if (error === 'not-allowed' || error === 'service-not-allowed') return 'The microphone is blocked. A grown-up can allow it for this app in Chrome settings.';
  if (error === 'network') return 'Talking practice needs internet. Check the connection.';
  if (error === 'audio-capture') return "The microphone isn't working. Is another app using it?";
  return "The microphone isn't working right now.";
}

// ---------- The Talk page (inside a child's page) ----------

export function talkHomeHTML(p) {
  const T = content();
  const tk = talk.ensureTalk(p);
  const chats = talk.forLevel(T.chats, p.mode);
  const topics = talk.forLevel(T.topics, p.mode);
  const sets = talk.forLevel(T.sets, p.mode);
  const target = talk.speakTarget(tk, p.mode);
  const streak = talk.talkStreak(tk);
  const mins = minutes(talk.weekSeconds(tk));
  const chatsDone = chats.filter(c => tk.chats[c.id]?.times).length;
  if (!chats.length && !topics.length && !sets.length) return '<p class="sub">The talking lessons could not load. Check the internet connection and try again.</p>';
  return `
    <div class="stats">
      <div class="stat"><b>🗣️ ${streak}</b><span>talk ${daysWord(streak)} in a row</span></div>
      <div class="stat"><b>⏱️ ${mins}</b><span>${minWord(mins)} this week</span></div>
      <div class="stat"><b>💬 ${chatsDone}/${chats.length}</b><span>chats done</span></div>
    </div>
    ${micOK() ? '' : `<p class="note talk-note">${ctx.framed ? 'Preview: the microphone works once the app is installed on the phone. Here you can still try everything and answer out loud.' : 'Talking practice listens through Chrome and needs internet. Without it, say your answers out loud and tap "I said it".'}</p>`}
    <button class="primary huge" data-action="talk-today">Start today's talk<small class="btn-sub">About 5 minutes</small></button>

    <h2 class="h2">Chat with Tito and Lola</h2>
    <ul class="talk-list">${chats.map(c => {
      const done = tk.chats[c.id]?.times;
      const who = c.steps[0]?.who || 'Tito';
      return `<li><button class="talk-row" data-action="talk-chat" data-id="${esc(c.id)}" aria-label="Chat: ${esc(c.title)}${done ? ', done' : ''}">
        ${characterHTML(who, 'char tiny')}
        <span class="tr-text"><b>${esc(c.title)}</b><small>${done ? `Done ✓ · ${done === 1 ? 'once' : `${done} times`}` : `${c.turns} answers to give`}</small></span>
        <span class="tr-pic" aria-hidden="true">${esc(c.pic)}</span></button></li>`;
    }).join('')}</ul>

    <h2 class="h2">Speak for ${target.seconds} seconds</h2>
    <p class="hint units-hint">Pick a topic and keep talking until the time is up.</p>
    <div class="topic-grid">${topics.map(t => {
      const best = tk.topics[t.id]?.best;
      return `<button class="topic" data-action="talk-topic" data-id="${esc(t.id)}" aria-label="${esc(t.title)}${best ? `, best ${best} words` : ''}">
        <span class="tp-pic" aria-hidden="true">${esc(t.pic)}</span><span class="tp-title">${esc(t.title)}</span>
        ${best ? `<span class="tp-best" aria-hidden="true">Best: ${best} words</span>` : ''}</button>`;
    }).join('')}</div>

    <h2 class="h2">Say it like me</h2>
    <p class="hint units-hint">Listen to a sentence, say it the same way, then hear yourself.</p>
    <ul class="talk-list">${sets.map(s => {
      const done = tk.sets[s.id]?.done.length || 0;
      return `<li><button class="talk-row" data-action="talk-set" data-id="${esc(s.id)}" aria-label="${esc(s.title)}, ${done} of ${s.sentences.length} done">
        <span class="tr-pic big" aria-hidden="true">${esc(s.pic)}</span>
        <span class="tr-text"><b>${esc(s.title)}</b><small>${done}/${s.sentences.length} sentences${done >= s.sentences.length ? ' ✓' : ''}</small></span>
        <span class="chev" aria-hidden="true">›</span></button></li>`;
    }).join('')}</ul>`;
}

function lessonTop(label, done = 0) {
  return `
    <header class="lesson-top">
      <button class="close" data-action="talk-quit" aria-label="Stop" title="Stop"><span aria-hidden="true">✕</span></button>
      <div class="progress" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${done}"><i style="width:${done}%"></i></div>
    </header>`;
}

function setProgress(fraction) {
  const bar = document.querySelector('.progress');
  if (!bar) return;
  const v = Math.round(Math.min(1, Math.max(0, fraction)) * 100);
  bar.setAttribute('aria-valuenow', v);
  bar.querySelector('i').style.width = v + '%';
}

// What the buttons say at the end of an activity: carry on with today's talk, or go back.
function endButtons(kind, id, againAction, againLabel) {
  return (ctx.milestones?.(profile()) || '') + endButtonsOnly(kind, id, againAction, againLabel);
}

function endButtonsOnly(kind, id, againAction, againLabel) {
  const step = plan?.steps[plan.i];
  if (step && step.kind === kind && step.id === id) {
    step.done = true;
    const next = plan.steps[plan.i + 1];
    return `<button class="primary huge" data-action="talk-plan-next">${next ? `Next: ${esc(next.label)}` : 'Finish'} <span aria-hidden="true">▶</span></button>`;
  }
  return `
    <button class="secondary" data-action="${againAction}" data-id="${esc(id)}"><span aria-hidden="true">🔁</span> ${againLabel}</button>
    <button class="primary huge" data-action="talk-home">Back to my page</button>`;
}

// ---------- Chats ----------

function startChat(id) {
  const p = profile();
  const chat = content().chats.find(c => c.id === id);
  if (!p || !chat) return;
  stopTalk();
  const a = (A = { kind: 'chat', p, chat, i: 0, words: 0, spokeMs: 0, answers: 0, tok: token, noMic: !micOK(), noMicWhy: '' });
  const cast = [...new Set(chat.steps.map(s => castKey(s.who) || s.who))];
  ctx.view('talk-chat', `
    ${lessonTop('Chat progress')}
    <main class="chat">
      <h1 class="chat-title"><span aria-hidden="true">${esc(chat.pic)}</span> ${esc(chat.title)}</h1>
      <div class="chat-cast">${cast.map(k => characterHTML(k, 'char')).join('')}</div>
      <ol class="chat-log" id="chatLog"></ol>
      <div class="chat-controls" id="chatControls"><p class="hint">Listen…</p></div>
    </main>`);
  runChat(a);
}

function addBubble(a, mine, who, text, note = '') {
  const log = $('chatLog');
  if (!log || !live(a)) return;
  const li = document.createElement('li');
  if (mine) {
    li.className = 'bubble-row me';
    li.innerHTML = `<div class="say"><span class="who">${esc(a.p.name)}</span><p>${text ? esc(text) : `<i>${esc(note)}</i>`}</p></div><span class="me-av" aria-hidden="true">${esc(a.p.avatar)}</span>`;
  } else {
    const c = castInfo(who);
    li.className = `bubble-row them tone-${c.tone}${note ? ' coach' : ''}`;
    li.dataset.who = who;
    li.dataset.text = text;
    li.innerHTML = `${characterHTML(who, 'char tiny')}<div class="say"><span class="who">${esc(c.name)}</span><p>${esc(text)}</p></div>
      <button class="mini" data-action="talk-replay" aria-label="Hear ${esc(c.name)} again"><span aria-hidden="true">🔊</span></button>`;
  }
  log.appendChild(li);
  toEnd();
}

// Keeps the newest line and the answer buttons in view.
function toEnd() {
  requestAnimationFrame(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' }));
}

function talking(who) {
  const key = who ? castKey(who) : null;
  document.querySelectorAll('.chat-cast .char').forEach(el => el.classList.toggle('talking', !!key && el.classList.contains('char-' + key)));
}

async function characterSays(a, who, text, note = '') {
  if (!live(a)) return false;
  addBubble(a, false, who, text, note);
  talking(who);
  await say(text, who);
  if (live(a)) talking(null);
  return live(a);
}

async function runChat(a) {
  const steps = a.chat.steps;
  const name = a.p.name;
  while (a.i < steps.length) {
    if (!live(a)) return;
    const st = steps[a.i];
    setProgress(a.i / steps.length);
    if (!st.turn) {
      if (!(await characterSays(a, st.who, talk.fill(st.says, { name })))) return;
      a.i++;
      continue;
    }
    // The answer buttons appear while the question is read, so a quick child can start straight away.
    const answer = waitForAnswer(a, st);
    if (!(await characterSays(a, st.who, talk.fill(st.says, { name })))) return;
    const r = await answer;
    if (!r || !live(a)) return;
    addBubble(a, true, null, r.text, r.note);
    a.answers++;
    const reply = talk.replyFor(st, r.result, name);
    if (reply && !(await characterSays(a, st.who, reply))) return;
    a.i++;
  }
  finishChat(a);
}

function waitForAnswer(a, st) {
  return new Promise(resolve => {
    a.turn = { st, tries: 0, resolve };
    renderTurn(a);
  });
}

function renderTurn(a) {
  const box = $('chatControls');
  if (!box || !a.turn) return;
  const st = a.turn.st;
  const name = a.p.name;
  const starter = st.starter ? talk.fill(st.starter, { name }).replace(/___/g, '…') : '';
  const idea = `<div class="idea" id="idea" hidden><span>You could say:</span> <b>${esc(talk.fill(st.example, { name }))}</b>
      <button class="mini" data-action="talk-hear-idea" aria-label="Hear the idea"><span aria-hidden="true">🔊</span></button></div>`;
  box.innerHTML = a.noMic ? `
    ${starter ? `<p class="starter">Start with: <b>${esc(starter)}</b></p>` : ''}
    <p class="hint">${esc(a.noMicWhy ? `${a.noMicWhy} Say your answer out loud, then tap "I said it".` : 'Say your answer out loud, then tap "I said it".')}</p>
    ${idea}
    <button class="primary" data-action="talk-said"><span aria-hidden="true">✓</span> I said it</button>
    <button class="secondary" data-action="talk-idea"><span aria-hidden="true">💡</span> Need an idea?</button>` : `
    ${starter ? `<p class="starter">Start with: <b>${esc(starter)}</b></p>` : ''}
    <button class="mic talk-mic" data-action="talk-mic"><span class="mic-icon" aria-hidden="true">🎤</span><span class="mic-label">Tap and talk</span></button>
    <p class="heard" id="heard" aria-live="polite"></p>
    ${idea}
    <div class="row-2">
      <button class="secondary" data-action="talk-idea"><span aria-hidden="true">💡</span> Need an idea?</button>
      <button class="secondary" data-action="talk-skip">Skip</button>
    </div>`;
  toEnd();
}

function showIdea(a, speakIt = true) {
  const box = $('idea');
  if (!box || !a.turn) return;
  box.hidden = false;
  toEnd();
  if (speakIt && !a.listener) say(talk.fill(a.turn.st.example, { name: a.p.name }));
}

function answered(a, text, result, note = '') {
  if (!a.turn) return;
  const { resolve } = a.turn;
  a.turn = null;
  const box = $('chatControls');
  if (box) box.innerHTML = '<p class="hint">Listen…</p>';
  resolve({ text, result, note });
}

async function onChatMic(btn) {
  const a = A;
  if (!a || a.kind !== 'chat' || !a.turn || a.noMic) return;
  if (a.listener) return a.listener.stop(); // second tap: "I've finished"
  stopSpeaking();
  talking(null);
  const st = a.turn.st;
  const heard = $('heard');
  const label = btn.querySelector('.mic-label');
  btn.classList.add('listening');
  label.textContent = 'Listening… tap when done';
  heard.textContent = '';
  const young = a.p.mode === 'young';
  a.listener = listenLong({
    lang: englishListenLang(), maxMs: young ? 15000 : 25000, silenceMs: young ? 2200 : 2600, waitMs: 9000,
    onUpdate: text => { if (live(a)) heard.textContent = text; },
  });
  const r = await a.listener.done;
  a.listener = null;
  if (!live(a) || !a.turn) return;
  btn.classList.remove('listening');
  label.textContent = 'Tap and talk';
  a.spokeMs += r.spokeMs;
  if (r.error) {
    a.noMic = true;
    a.noMicWhy = micTrouble(r.error);
    return renderTurn(a);
  }
  const res = talk.evaluate(r.text, st);
  a.turn.tries++;
  if (res.ok || (a.turn.tries >= 2 && res.words > 0)) {
    a.words += res.words;
    return answered(a, r.text, res.ok ? res : { ...res, capture: '' });
  }
  if (res.reason === 'empty') {
    heard.textContent = a.turn.tries >= 2 ? "I still can't hear you. Hold the phone closer, or use the idea below." : "I didn't hear anything. Tap the mic and speak a bit louder.";
    if (a.turn.tries >= 2) {
      showIdea(a, false);
      if (!$('chatControls').querySelector('[data-action="talk-said"]')) {
        $('chatControls').insertAdjacentHTML('beforeend', '<button class="primary" data-action="talk-said"><span aria-hidden="true">✓</span> I said it</button>');
      }
    }
    return;
  }
  // Too short, or a word that matters is missing: the character shows how, and the child has another go.
  heard.textContent = `I heard: "${r.text}"`;
  showIdea(a, false);
  await characterSays(a, st.who, talk.coachLine(st, res.reason, a.p.name), 'coach');
}

function finishChat(a) {
  const tk = talk.ensureTalk(a.p);
  talk.recordChat(tk, a.chat.id, { words: a.words, secs: a.spokeMs / 1000 });
  store.save();
  A = null;
  const cast = [...new Set(a.chat.steps.map(s => castKey(s.who) || s.who))];
  ctx.view('talk-done', `
    <main class="done">
      <div class="done-cast">${cast.map(k => characterHTML(k, 'char big')).join('')}</div>
      <h1 class="logo small">${choose(PRAISE)}</h1>
      <p class="sub">You finished the chat <b>${esc(a.chat.title)}</b>${/[.!?]$/.test(a.chat.title) ? '' : '.'}</p>
      <div class="stats">
        <div class="stat"><b>💬 ${a.answers}</b><span>answers</span></div>
        <div class="stat"><b>🔤 ${a.words || '–'}</b><span>words you said</span></div>
        <div class="stat"><b>🗣️ ${talk.talkStreak(tk)}</b><span>talk ${daysWord(talk.talkStreak(tk))} in a row</span></div>
      </div>
      ${endButtons('chat', a.chat.id, 'talk-chat', 'Chat again')}
    </main>`);
  say(`Great chat, ${a.p.name}!`, a.chat.steps[0]?.who);
}

// ---------- Speak for 30 seconds ----------

function growHTML(t) {
  if (t.last) return `<p class="grow">You're on the longest talks: ${t.seconds} seconds. Amazing!</p>`;
  const left = talk.HITS_TO_GROW - t.hits;
  return `<p class="grow"><span class="stars" aria-hidden="true">${'★'.repeat(t.hits)}${'☆'.repeat(left)}</span>
    Reach the goal ${left} more ${left === 1 ? 'time' : 'times'} to unlock talks of ${t.nextSeconds} seconds.</p>`;
}

function showTopic(id) {
  const p = profile();
  const topic = content().topics.find(t => t.id === id);
  if (!p || !topic) return;
  stopTalk();
  const tk = talk.ensureTalk(p);
  const t = talk.speakTarget(tk, p.mode);
  const best = tk.topics[id]?.best || 0;
  A = { kind: 'topic', p, topic, tok: token };
  ctx.view('talk-topic', `
    <header class="top row">${ctx.backButton('talk-home', 'Back to my page')}<h1 class="hello">${esc(topic.title)}</h1></header>
    <main class="speak">
      <div class="card topic-card">
        <div class="tp-big" aria-hidden="true">${esc(topic.pic)}</div>
        <p class="tp-goal">Talk for <b>${t.seconds} seconds</b>. Try to say <b>${t.goalWords} words</b> or more.</p>
        ${best ? `<p class="tp-mybest">Your best: <b>${best} words</b></p>` : ''}
        <h2 class="h2">You can talk about:</h2>
        <ul class="helpers">${topic.questions.map(q => `<li>${esc(q)}</li>`).join('')}</ul>
      </div>
      <button class="primary huge" data-action="talk-speak-go"><span aria-hidden="true">▶</span> Start talking</button>
      ${topic.example ? '<button class="secondary" data-action="talk-example"><span aria-hidden="true">🔊</span> Hear an example</button>' : ''}
      ${growHTML(t)}
    </main>`);
  say(`${topic.title}. ${topic.questions.join(' ')}`);
}

function startSpeaking() {
  const a = A;
  if (!a || !['topic', 'speak-done'].includes(a.kind)) return;
  stopSpeaking();
  const t = talk.speakTarget(talk.ensureTalk(a.p), a.p.mode);
  Object.assign(a, { kind: 'speaking', seconds: t.seconds, t0: Date.now(), text: '', mic: micOK(), micError: '', ending: false });
  const C = 2 * Math.PI * 52;
  ctx.view('talk-speak', `
    ${lessonTop('Time used')}
    <main class="speak running">
      <h1 class="speak-title"><span aria-hidden="true">${esc(a.topic.pic)}</span> ${esc(a.topic.title)}</h1>
      <div class="timer" role="timer" aria-label="Seconds left">
        <svg viewBox="0 0 120 120" aria-hidden="true"><circle class="ring-bg" cx="60" cy="60" r="52"/>
          <circle class="ring" id="ring" cx="60" cy="60" r="52" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="0"/></svg>
        <span class="secs"><b id="secs">${t.seconds}</b><small>seconds</small></span>
      </div>
      ${a.mic ? `<p class="wordcount"><b id="wc">0</b> words</p><p class="live" id="live"></p>`
              : '<p class="hint big-hint">Keep talking until the timer ends!</p>'}
      <ul class="helpers small">${a.topic.questions.map(q => `<li>${esc(q)}</li>`).join('')}</ul>
      <button class="secondary" data-action="talk-speak-stop">I've finished</button>
    </main>`);
  if (a.mic) {
    a.listener = listenLong({
      lang: englishListenLang(), maxMs: (t.seconds + 6) * 1000, silenceMs: Infinity, waitMs: Infinity,
      onUpdate: text => {
        if (!live(a)) return;
        a.text = text;
        $('wc').textContent = talk.countWords(text);
        $('live').textContent = text.split(' ').slice(-24).join(' ');
      },
    });
    a.listener.done.then(r => {
      if (live(a) && a.kind === 'speaking' && !a.ending && r.error) {
        a.micError = r.error;
        $('live').textContent = `${micTrouble(r.error)} Keep talking anyway!`;
      }
    });
  }
  a.timer = setInterval(() => {
    if (!live(a)) return clearInterval(a.timer);
    const used = (Date.now() - a.t0) / 1000;
    const left = Math.max(0, a.seconds - used);
    $('secs').textContent = Math.ceil(left);
    $('ring').setAttribute('stroke-dashoffset', ((used / a.seconds) * C).toFixed(1));
    setProgress(used / a.seconds);
    if (left <= 0) endSpeaking(a);
  }, 200);
}

async function endSpeaking(a) {
  if (!live(a) || a.kind !== 'speaking' || a.ending) return;
  a.ending = true;
  clearInterval(a.timer);
  const secs = Math.min(a.seconds, Math.round((Date.now() - a.t0) / 1000));
  let text = a.text;
  if (a.listener) {
    const btn = document.querySelector('[data-action="talk-speak-stop"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Counting your words…'; }
    a.listener.stop();
    const r = await a.listener.done;
    a.listener = null;
    if (!live(a)) return;
    text = r.text || text;
    if (r.error) a.micError = r.error;
  }
  const counted = a.mic && !a.micError;
  const words = counted ? talk.countWords(text) : 0;
  const tk = talk.ensureTalk(a.p);
  const res = talk.recordSpeak(tk, a.p.mode, { topic: a.topic.id, seconds: secs, words, text: counted ? text : '', counted });
  store.save();
  a.kind = 'speak-done';
  const t = res.target;
  ctx.view('talk-done', `
    <main class="done">
      <div class="confetti" aria-hidden="true">${res.goalMet ? '🎉' : '👏'}</div>
      <h1 class="logo small">${counted ? `${words} ${words === 1 ? 'word' : 'words'}!` : choose(PRAISE)}</h1>
      <p class="sub">You talked for ${secs} seconds${counted ? ` and said ${words} ${words === 1 ? 'word' : 'words'}` : ''}.</p>
      ${res.grew ? `<p class="badge big">🚀 Level up! Next time, talk for ${res.next.seconds} seconds.</p>` : ''}
      ${res.newBest ? '<p class="badge">⭐ Your best for this topic!</p>' : ''}
      ${res.goalMet ? `<p class="badge good">✅ You reached the goal of ${t.goalWords} words.</p>`
        : counted && secs < t.seconds * 0.9 ? `<p class="hint">To reach the goal of ${t.goalWords} words, keep talking until the timer ends.</p>`
        : counted ? `<p class="hint">The goal is ${t.goalWords} words in ${t.seconds} seconds. Try again and beat your score!</p>` : ''}
      ${counted && text ? `<div class="card heard-card"><h2 class="h2">What I heard</h2><p>${esc(text)}</p>
        <p class="hint">The app sometimes mishears a word or two. That's okay.</p></div>` : ''}
      ${counted && !text ? '<p class="hint">I didn\'t hear any words. Next time, speak a bit louder and hold the phone closer.</p>' : ''}
      ${a.micError ? `<p class="hint">${esc(micTrouble(a.micError))}</p>` : ''}
      ${endButtons('speak', a.topic.id, 'talk-speak-again', 'Try again')}
    </main>`);
  say(res.goalMet ? choose(PRAISE) : 'Well done!');
}

// ---------- Say it like me ----------

function startSet(id, idx = null) {
  const p = profile();
  const set = content().sets.find(s => s.id === id);
  if (!p || !set) return;
  stopTalk();
  A = { kind: 'shadow', p, set, list: idx || set.sentences.map((_, i) => i), pos: 0, tok: token, blob: null, ms: 0, spokeMs: 0 };
  showSentence();
}

function sentenceNow(a) { return a.set.sentences[a.list[a.pos]]; }

function showSentence() {
  const a = A;
  const s = sentenceNow(a);
  const last = a.pos + 1 >= a.list.length;
  const canCopy = (recOK() && !a.recBlocked) || micOK();
  Object.assign(a, { blob: null, ms: 0 });
  ctx.view('talk-shadow', `
    ${lessonTop('Sentences', pct(a.pos, a.list.length))}
    <main class="shadow">
      <p class="prompt">Listen, then say it like me</p>
      <div class="model">
        ${characterHTML(a.pos % 2 ? 'Lola' : 'Tito', 'char')}
        <h1 class="sentence" id="sentence" lang="en">${s.split(' ').map((w, k) => `<span class="w" data-k="${k}">${esc(w)}</span>`).join(' ')}</h1>
      </div>
      <div class="row-2">
        <button class="secondary" data-action="talk-model"><span aria-hidden="true">🔊</span> Hear it</button>
        <button class="secondary" data-action="talk-model-slow"><span aria-hidden="true">🐢</span> Slowly</button>
      </div>
      ${canCopy ? `<button class="mic" data-action="talk-copy" id="copyBtn"><span class="mic-icon" aria-hidden="true">🎤</span><span class="mic-label">Your turn</span></button>`
                : '<p class="hint big-hint">Now say it out loud, just like the voice.</p>'}
      <p class="heard" id="copyMsg" aria-live="polite"></p>
      <div class="row-2" id="afterCopy" hidden>
        <button class="secondary" data-action="talk-hear-me"><span aria-hidden="true">▶</span> Hear me</button>
        <button class="secondary" data-action="talk-copy"><span aria-hidden="true">🔁</span> Try again</button>
      </div>
      <button class="primary" data-action="talk-copy-next">${last ? 'Finish' : 'Next'} <span aria-hidden="true">▶</span></button>
      <p class="hint">Sentence ${a.pos + 1} of ${a.list.length}</p>
    </main>`);
  modelSays(a);
}

async function modelSays(a, slow = false) {
  const el = document.querySelector('.model .char');
  el?.classList.add('talking');
  await say(sentenceNow(a), null, { slow });
  if (live(a)) el?.classList.remove('talking');
}

async function onCopy(btn) {
  const a = A;
  if (!a || a.kind !== 'shadow') return;
  if (a.starting) return; // the microphone is still getting ready
  if (a.recorder) return a.recorder.stop();
  if (a.listener) return a.listener.stop();
  stopSpeaking();
  stopPlaying();
  const pos = a.pos;
  const still = () => live(a) && a.pos === pos;
  const s = sentenceNow(a);
  const big = $('copyBtn');
  const label = big?.querySelector('.mic-label');
  const msg = $('copyMsg');
  if (recOK() && !a.recBlocked) {
    a.starting = true;
    if (label) label.textContent = 'Getting ready…';
    try {
      a.recorder = await startRecording({ maxMs: Math.min(12000, 2500 + talk.countWords(s) * 700) });
      a.starting = false;
    } catch {
      a.starting = false;
      if (label) label.textContent = 'Your turn';
      a.recBlocked = true;
      msg.textContent = 'The microphone is blocked, so I can\'t record. Say it out loud, then tap Next.';
      if (!micOK()) big?.remove();
      return;
    }
    if (!still()) return a.recorder?.stop();
    big?.classList.add('listening');
    if (label) label.textContent = 'Recording… tap to stop';
    msg.textContent = '';
    const r = await a.recorder.done;
    a.recorder = null;
    if (!still()) return;
    big?.classList.remove('listening');
    if (label) label.textContent = 'Your turn';
    a.blob = r.blob;
    a.ms = r.ms;
    $('afterCopy').hidden = false;
    msg.textContent = 'Listen to yourself…';
    await play(r.blob);
    if (!still()) return;
    msg.textContent = 'Now listen to me again.';
    await modelSays(a);
    if (still()) msg.textContent = 'Did it sound the same? Try again, or tap Next.';
    return;
  }
  if (!micOK()) return;
  // No recorder: listen instead, and light up the words that were heard.
  big?.classList.add('listening');
  if (label) label.textContent = 'Listening…';
  a.listener = listenLong({ lang: englishListenLang(), maxMs: 12000, silenceMs: 1500, waitMs: 7000 });
  const r = await a.listener.done;
  a.listener = null;
  if (!still()) return;
  big?.classList.remove('listening');
  if (label) label.textContent = 'Your turn';
  a.spokeMs += r.spokeMs;
  if (r.error) { msg.textContent = micTrouble(r.error); return; }
  const m = talk.matchWords(s, r.text);
  document.querySelectorAll('#sentence .w').forEach((el, k) => {
    el.classList.toggle('hit', !!m.hits[k]);
    el.classList.toggle('miss', m.hits[k] === false);
  });
  msg.textContent = m.share >= 0.7 ? `${choose(PRAISE)} You said it!` : r.text ? `I heard: "${r.text}". Listen and try again.` : "I didn't hear you. Try again, a bit louder.";
}

function nextSentence() {
  const a = A;
  if (!a || a.kind !== 'shadow') return;
  a.recorder?.stop();
  a.listener?.stop();
  stopPlaying();
  const tk = talk.ensureTalk(a.p);
  talk.recordSentence(tk, a.set.id, a.list[a.pos], (a.ms + a.spokeMs) / 1000);
  store.save();
  if (a.blob) saveRecording({ profileId: a.p.id, text: sentenceNow(a), blob: a.blob, ms: a.ms });
  a.spokeMs = 0;
  a.pos++;
  if (a.pos < a.list.length) return showSentence();
  A = null;
  ctx.view('talk-done', `
    <main class="done">
      <div class="done-cast">${characterHTML('Tito', 'char big')}${characterHTML('Lola', 'char big')}</div>
      <h1 class="logo small">${choose(PRAISE)}</h1>
      <p class="sub">You copied ${a.list.length} sentences from <b>${esc(a.set.title)}</b>.</p>
      <div class="card tip"><h2 class="h2">Try this</h2><p>Say one of the sentences to someone at home today, in a real conversation.</p></div>
      ${endButtons('shadow', a.set.id, 'talk-set', 'Do them again')}
    </main>`);
  say(choose(PRAISE));
}

// ---------- Today's talk ----------

function startToday() {
  const p = profile();
  if (!p) return;
  stopTalk();
  const pick = talk.pickToday(content(), talk.ensureTalk(p), p.mode);
  plan = { steps: [], i: 0 };
  if (pick.set) plan.steps.push({ kind: 'shadow', id: pick.set.id, idx: pick.idx, icon: '🔁', label: `Say it like me: ${pick.set.title}` });
  if (pick.chat) plan.steps.push({ kind: 'chat', id: pick.chat.id, icon: '💬', label: `Chat: ${pick.chat.title}` });
  if (pick.topic) plan.steps.push({ kind: 'speak', id: pick.topic.id, icon: '⏱️', label: `Speak: ${pick.topic.title}` });
  showPlan();
}

function showPlan() {
  ctx.view('talk-plan', `
    <header class="top row">${ctx.backButton('talk-home', 'Back to my page')}<h1 class="hello">Today's talk</h1></header>
    <main>
      <ol class="plan">${plan.steps.map((s, k) => `
        <li class="${k < plan.i ? 'done' : k === plan.i ? 'now' : ''}"><span class="plan-icon" aria-hidden="true">${k < plan.i ? '✅' : s.icon}</span>
          <span>${esc(s.label)}</span>${k < plan.i ? '<span class="sr">, done</span>' : ''}</li>`).join('')}</ol>
      <button class="primary huge" data-action="talk-plan-go">${plan.i ? 'Keep going' : "Let's go!"} <span aria-hidden="true">▶</span></button>
    </main>`);
}

function runPlanStep() {
  const s = plan?.steps[plan.i];
  if (!s) return finishPlan();
  if (s.kind === 'shadow') return startSet(s.id, s.idx);
  if (s.kind === 'chat') return startChat(s.id);
  return showTopic(s.id);
}

function nextPlanStep() {
  if (!plan) return ctx.showChild(ctx.getCurrent());
  plan.i++;
  if (plan.i >= plan.steps.length) return finishPlan();
  showPlan();
}

function finishPlan() {
  const p = profile();
  plan = null;
  if (!p) return;
  const tk = talk.ensureTalk(p);
  const today = minutes(tk.daySecs[dayKey(Date.now())] || 0);
  const week = minutes(talk.weekSeconds(tk));
  ctx.view('talk-done', `
    <main class="done">
      <div class="done-cast">${characterHTML('Tito', 'char big')}${characterHTML('Lola', 'char big')}</div>
      <h1 class="logo small">Today's talk is done!</h1>
      <p class="sub">See you tomorrow, ${esc(p.name)}.</p>
      <div class="stats">
        <div class="stat"><b>⏱️ ${today}</b><span>${minWord(today)} talking today</span></div>
        <div class="stat"><b>🗣️ ${talk.talkStreak(tk)}</b><span>talk ${daysWord(talk.talkStreak(tk))} in a row</span></div>
        <div class="stat"><b>📅 ${week}</b><span>${minWord(week)} this week</span></div>
      </div>
      ${ctx.milestones?.(p) || ''}
      <div class="card tip"><h2 class="h2">Keep talking</h2><p>Tell someone at home about your day, in English, at dinner tonight.</p></div>
      <button class="primary huge" data-action="talk-home">Back to my page</button>
    </main>`);
  say(`Well done, ${p.name}! See you tomorrow.`);
}

// ---------- For grown-ups ----------

const recCache = new Map();

export function talkParentsHTML(p) {
  const T = content();
  const tk = talk.ensureTalk(p);
  const chats = talk.forLevel(T.chats, p.mode);
  const sets = talk.forLevel(T.sets, p.mode);
  const sentences = sets.reduce((n, s) => n + s.sentences.length, 0);
  const copied = sets.reduce((n, s) => n + (tk.sets[s.id]?.done.length || 0), 0);
  const t = talk.speakTarget(tk, p.mode);
  const timed = tk.speaks.filter(s => s.words !== null && s.seconds >= 10).slice(-12);
  const rates = timed.map(s => talk.per30(s.words, s.seconds));
  const max = Math.max(10, ...rates);
  const title = id => T.topics.find(x => x.id === id)?.title || id;
  const when = at => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return `
    <div class="pp">
      <h3>${esc(p.avatar)} ${esc(p.name)} <small>${p.mode === 'young' ? 'Shorter, simpler talks' : 'Longer talks'}</small></h3>
      <p>🗣️ ${talk.talkStreak(tk)} talk ${daysWord(talk.talkStreak(tk))} in a row · ⏱️ ${minutes(talk.weekSeconds(tk))} ${minWord(minutes(talk.weekSeconds(tk)))} this week ·
        💬 ${chats.filter(c => tk.chats[c.id]?.times).length}/${chats.length} chats · 🔁 ${copied}/${sentences} sentences</p>
      <p>Timed talks are now ${t.seconds} seconds, with a goal of ${t.goalWords} words.</p>
      ${rates.length ? `
        <p class="chart-title">Words per 30 seconds, last ${rates.length} timed ${rates.length === 1 ? 'talk' : 'talks'}</p>
        <div class="spark" role="img" aria-label="Words per 30 seconds: ${rates.join(', ')}">
          ${rates.map(v => `<span class="sp-bar" style="height:${Math.max(6, pct(v, max))}%"><b>${v}</b></span>`).join('')}
        </div>
        <p class="hint">More words in the same time means more fluent speaking. Expect ups and downs from day to day.</p>
        <details class="heard-log"><summary>What the app heard in the latest talks</summary>
          ${tk.speaks.filter(s => s.text).slice(-3).reverse().map(s => `<p><b>${esc(when(s.at))}, ${esc(title(s.topic))}</b> (${s.words} words, ${s.seconds} s): ${esc(s.text)}</p>`).join('') || '<p>Nothing yet.</p>'}
        </details>` : '<p class="hint">No timed talks yet.</p>'}
      <div class="recs" data-profile="${esc(p.id)}"><p class="hint">Recordings load here…</p></div>
    </div>`;
}

// Fills in each child's latest "Say it like me" recordings on the grown-ups page.
export async function fillRecordings() {
  for (const box of document.querySelectorAll('.recs[data-profile]')) {
    const list = await listRecordings(box.dataset.profile, 8);
    if (!box.isConnected) return;
    list.forEach(r => recCache.set(String(r.id), r.blob));
    box.innerHTML = list.length ? `
      <p class="chart-title">Latest recordings</p>
      <ul class="rec-list">${list.map(r => `
        <li><button class="small-btn" data-action="talk-play-rec" data-rec="${r.id}" aria-label="Play: ${esc(r.text)}"><span aria-hidden="true">▶</span></button>
          <span>${esc(r.text)} <small>${esc(new Date(r.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }))}</small></span></li>`).join('')}</ul>`
      : `<p class="hint">${ctx.framed ? 'Recordings are made in the installed app.' : 'No recordings yet. They are made in "Say it like me".'}</p>`;
  }
}

// ---------- Taps ----------

export function talkAction(action, b) {
  const a = A;
  switch (action) {
    case 'talk-home': stopTalk(); plan = null; return ctx.showChild(ctx.getCurrent());
    case 'talk-quit': stopTalk(); plan = null; return ctx.showChild(ctx.getCurrent());
    case 'talk-today': return startToday();
    case 'talk-plan-go': return runPlanStep();
    case 'talk-plan-next': return nextPlanStep();
    case 'talk-chat': plan = null; return startChat(b.dataset.id);
    case 'talk-topic': plan = null; return showTopic(b.dataset.id);
    case 'talk-set': plan = null; return startSet(b.dataset.id);
    case 'talk-replay': {
      const li = b.closest('li');
      return li && !a?.listener && say(li.dataset.text, li.dataset.who);
    }
    case 'talk-mic': return onChatMic(b);
    case 'talk-idea': return a?.kind === 'chat' && showIdea(a);
    case 'talk-hear-idea': return a?.turn && !a.listener && say(talk.fill(a.turn.st.example, { name: a.p.name }));
    case 'talk-said': return a?.kind === 'chat' && answered(a, '', null, '(said out loud)');
    case 'talk-skip': a?.listener?.stop(); return a?.kind === 'chat' && answered(a, '', null, '(skipped)');
    case 'talk-speak-go': return startSpeaking();
    case 'talk-speak-again': return a ? startSpeaking() : showTopic(b.dataset.id);
    case 'talk-speak-stop': return a && endSpeaking(a);
    case 'talk-example': return a?.topic && say(a.topic.example);
    case 'talk-model': return a?.kind === 'shadow' && !a.recorder && modelSays(a);
    case 'talk-model-slow': return a?.kind === 'shadow' && !a.recorder && modelSays(a, true);
    case 'talk-copy': return onCopy(b);
    case 'talk-hear-me': return a?.blob && !a.recorder && (stopSpeaking(), play(a.blob));
    case 'talk-copy-next': return nextSentence();
    case 'talk-play-rec': return play(recCache.get(b.dataset.rec));
  }
}
