// The setup guide (setup.html): checks this phone and walks a grown-up through what Bolo Bolo
// needs: Chrome, installing the app, the three voices, the microphone, the offline copy,
// the family account and the children's profiles. It re-checks when you come back from Settings.
import { initVoices, voiceInfo, speak, canListen, listen, setEnglish, englishListenLang } from './speech.js';
import { COURSES } from './courses.js';
import * as store from './store.js';
import { esc } from './text.js';

const PAGE = 'https://ahmad-athar.github.io/bolo-bolo/setup.html';
const CACHE = 'bolo-bolo-v1'; // the offline copy's name in sw.js
const root = document.getElementById('setup');
const ua = navigator.userAgent;
const framed = (() => { try { return window.self !== window.top; } catch { return true; } })();

const env = {
  android: /Android/i.test(ua),
  ios: /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
  webview: /; wv\)/.test(ua),
};
const OTHER = [
  [/SamsungBrowser/i, 'Samsung Internet'], [/Firefox|FxiOS/i, 'Firefox'], [/OPR\/|OPiOS|Opera/i, 'Opera'],
  [/EdgA|EdgiOS/i, 'Edge'], [/MiuiBrowser/i, 'Mi Browser'], [/HuaweiBrowser/i, 'Huawei Browser'],
  [/UCBrowser/i, 'UC Browser'], [/YaBrowser/i, 'Yandex Browser'], [/CriOS/i, 'Chrome for iPhone'],
];
env.browser = env.webview ? "an app's built-in browser" : (OTHER.find(([re]) => re.test(ua)) || [])[1] || null;
env.chrome = env.android && !env.browser && /Chrome\/\d/.test(ua);
env.phone = env.android || env.ios;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

let installEvent = null; // Chrome's "install this app" prompt, kept until the button is tapped
let justInstalled = false;
let offlineReady = null; // null: still checking
let mic = { state: 'idle', text: '' }; // idle | listening | ok | problem

// ---------- Checks ----------

function readJSON(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}

const LANGS = [
  { kind: 'es', name: 'Spanish', line: COURSES.es.testLine, download: 'Spanish (United States)' },
  { kind: 'ar', name: 'Arabic', line: COURSES.ar.testLine, download: 'Arabic' },
  { kind: 'en', name: 'English', line: 'Hello! My name is Tito. How are you today?', download: 'English (United Kingdom)' },
];

function status() {
  const voices = LANGS.map(l => ({ ...l, ...voiceInfo(l.kind) }));
  const account = readJSON('bolo-bolo-account');
  const kids = (readJSON('hola-spanish-v1')?.profiles || []).map(p => p.name);
  return {
    browser: standalone() || env.chrome ? 'ok' : env.ios ? 'warn' : 'todo',
    install: standalone() || justInstalled ? 'ok' : 'todo',
    voices,
    voicesOK: voices.every(v => v.ok),
    mic: mic.state === 'ok' ? 'ok' : mic.state === 'problem' || !canListen() ? 'warn' : 'todo',
    offline: offlineReady === true ? 'ok' : offlineReady === 'unsupported' ? 'warn' : 'todo',
    account, kids,
  };
}

async function checkOffline() {
  if (!('caches' in window) || !('serviceWorker' in navigator)) {
    offlineReady = 'unsupported';
    return render();
  }
  try {
    const cache = await caches.open(CACHE);
    const need = ['./index.html', './js/app.js', './content/words.csv', './content/ar-words.csv', './content/talk-chats.csv'];
    const hits = await Promise.all(need.map(u => cache.match(new URL(u, location.href).href, { ignoreSearch: true })));
    offlineReady = hits.every(Boolean);
  } catch {
    offlineReady = false;
  }
  render();
}

// ---------- Pieces of the page ----------

const CHIP = { ok: ['chip-ok', 'Done'], todo: ['chip-todo', 'To do'], warn: ['chip-warn', 'Check'], opt: ['chip-opt', 'Optional'] };
const chip = s => `<span class="chip ${CHIP[s][0]}">${CHIP[s][1]}</span>`;
const mark = s => (s === 'ok' ? '✅' : s === 'opt' ? '◻️' : '⚠️');

function step(n, id, title, state, body) {
  return `<section class="card step" id="${id}">
    <div class="step-head"><span class="step-n" aria-hidden="true">${n}</span><h2 class="h2">${title}</h2>${chip(state)}</div>
    ${body}
  </section>`;
}

function checklist(s) {
  const rows = [
    ['step-browser', 'Chrome', s.browser],
    ['step-install', 'Installed as an app', s.install],
    ...s.voices.map(v => ['step-voices', `${v.name} voice`, v.ok ? 'ok' : 'warn']),
    ['step-mic', 'Microphone', s.mic],
    ['step-offline', 'Lessons saved for offline use', s.offline],
    ['step-safe', 'Family account', s.account ? 'ok' : 'opt'],
    ['step-kids', 'Children added', s.kids.length ? 'ok' : 'todo'],
  ];
  return `<section class="card">
    <h2 class="h2">This phone</h2>
    <ul class="checks">${rows.map(([id, label, st]) => `
      <li><a href="#${id}"><span aria-hidden="true">${mark(st)}</span> ${label}<span class="sr">: ${CHIP[st][1]}</span></a></li>`).join('')}
    </ul>
    <button class="small-btn" data-action="recheck">Check again</button>
  </section>`;
}

function browserStep(s) {
  let body;
  if (standalone()) body = '<p>You are in the installed Bolo Bolo app.</p>';
  else if (env.chrome) body = '<p>This page is open in Chrome.</p>';
  else if (env.android) {
    const intent = `intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;end`;
    body = `<p>This page is open in ${esc(env.browser || 'a browser other than Chrome')}. Bolo Bolo needs <b>Chrome</b> for speaking practice and to install properly.</p>
      <div class="row-btns"><a class="small-btn" href="${esc(intent)}">Open in Chrome</a><button class="small-btn" data-action="copy">Copy the link</button></div>
      <p class="hint">Opened from WhatsApp or another app? Tap <b>⋮</b> at the top right, then <b>Open in Chrome</b>.</p>`;
  } else if (env.ios) {
    body = '<p>On an iPhone or iPad, use <b>Safari</b>. See <a href="#iphone">Using an iPhone?</a> at the bottom of this page.</p>';
  } else {
    body = '<p>This looks like a computer. Do the setup on the phone the children will use: scan the code above with its camera.</p>';
  }
  return step(1, 'step-browser', 'Open this page in Chrome', s.browser, body);
}

function installStep(s) {
  let body;
  if (standalone()) body = '<p>Bolo Bolo is installed and open as an app.</p>';
  else if (justInstalled) body = '<p>Installed. Find the <b>Bolo Bolo</b> icon on the home screen and open the app from there from now on.</p>';
  else if (env.ios) body = '<p>In Safari, tap the <b>Share</b> button (a square with an arrow), then <b>Add to Home Screen</b>, then <b>Add</b>.</p>';
  else {
    body = `${installEvent ? `<button class="primary" data-action="install">Install Bolo Bolo</button>
        <p class="hint">Chrome asks if you want to install it. Tap <b>Install</b>.</p>
        <p>Or do it from the menu:</p>` : ''}
      <ol class="steps">
        <li>Tap <b>⋮</b> at the top right of Chrome.</li>
        <li>Tap <b>Add to Home screen</b> or <b>Install app</b>.</li>
        <li>Tap <b>Install</b> (or <b>Add</b>).</li>
      </ol>
      <p>The Bolo Bolo icon appears on the home screen. From now on, open the app from that icon, not from Chrome.</p>
      <p class="hint">Already installed? This page is open in Chrome, so it can't tell. Open Bolo Bolo from the home screen and go to <b>For grown-ups</b> → <b>Phone setup</b> to finish the checks there.</p>`;
  }
  return step(2, 'step-install', 'Install the app', s.install, body);
}

function voicesStep(s) {
  const rows = s.voices.map(v => `
    <div class="vrow">
      <span class="vmark" aria-hidden="true">${v.ok ? '✅' : '⚠️'}</span>
      <span class="vtext"><b>${v.name}</b><small>${esc(v.label)}</small></span>
      <button class="small-btn" data-action="test-voice" data-kind="${v.kind}" aria-label="Test the ${v.name} voice">🔊 Test</button>
    </div>`).join('');
  const help = env.ios ? '<p>On an iPhone: <b>Settings</b> → <b>Accessibility</b> → <b>Spoken Content</b> → <b>Voices</b>, and add Spanish, Arabic and English voices.</p>' : `
    <p>Tap <b>Test</b> for each one. If a voice shows ⚠️, says nothing, or reads with the wrong accent, install it:</p>
    <ol class="steps">
      <li>Open the phone's <b>Settings</b> and search for <b>Text-to-speech</b>.</li>
      <li>Set <b>Preferred engine</b> to <b>Speech Services by Google</b>.</li>
      <li>Tap the ⚙️ next to it, then <b>Install voice data</b>.</li>
      <li>Download ${LANGS.map(l => `<b>${l.download}</b>`).join(', ').replace(/, ([^,]*)$/, ' and $1')}. Use Wi-Fi if you can.</li>
      <li>Come back here and tap <b>Check again</b>. If a voice still shows ⚠️, close Chrome completely and open it again.</li>
    </ol>
    <p class="hint">Menu names differ a little between phones. No <b>Speech Services by Google</b>, or an old one? <a href="https://play.google.com/store/apps/details?id=com.google.android.tts" target="_blank" rel="noopener">Get it from the Play Store</a>.</p>`;
  return step(3, 'step-voices', 'Install the voices', s.voicesOK ? 'ok' : 'warn', `
    <p>The phone reads the Spanish and Arabic words, and Tito and Lola's English, out loud. Once installed, the voices work without internet.</p>
    ${rows}
    ${help}
    <p class="hint">The voices play at media volume. Turn it up with the volume buttons while a voice is speaking.</p>
    <button class="small-btn" data-action="recheck">Check again</button>`);
}

const MIC_PROBLEM = {
  'not-allowed': 'blocked',
  'service-not-allowed': 'blocked',
  network: 'Speaking practice needs internet. Connect to the internet and test again.',
  'audio-capture': 'No microphone was found, or another app is using it. Close other apps that use the microphone and test again.',
  'no-speech': "Didn't hear anything. Hold the phone a little closer, speak clearly and test again.",
  timeout: "Didn't hear anything. Hold the phone a little closer, speak clearly and test again.",
  unsupported: 'This browser cannot do speaking practice. Use Chrome on an Android phone.',
};

function micStep(s) {
  let result = '';
  if (mic.state === 'listening') result = '<p class="msg" role="status">Listening… say: <b>Hello, my name is …</b></p>';
  else if (mic.state === 'ok') result = `<p class="msg" role="status">Heard: “${esc(mic.text)}”. The microphone works.</p>`;
  else if (mic.state === 'problem') {
    result = mic.text === 'blocked'
      ? `<div class="msg bad" role="status"><p>Chrome isn't allowed to use the microphone. To allow it:</p>
          <ol class="steps"><li>Open <b>Chrome</b> and tap <b>⋮</b> → <b>Settings</b> → <b>Site settings</b> → <b>Microphone</b>.</li>
          <li>Find <b>ahmad-athar.github.io</b> and choose <b>Allow</b>.</li>
          <li>If Chrome itself is blocked: phone <b>Settings</b> → <b>Apps</b> → <b>Chrome</b> → <b>Permissions</b> → <b>Microphone</b> → <b>Allow</b>.</li></ol></div>`
      : `<p class="msg bad" role="status">${esc(mic.text)}</p>`;
  }
  const can = canListen();
  return step(4, 'step-mic', 'Allow the microphone', s.mic, `
    <p>Speaking practice listens to the children. The first time, Chrome asks to use the microphone: tap <b>Allow</b>. Doing it now means the children aren't asked in the middle of a lesson.</p>
    ${can ? `<button class="primary mic-test" data-action="mic-test" ${mic.state === 'listening' ? 'disabled' : ''}>🎤 Test the microphone</button>`
      : `<p class="msg bad">${navigator.onLine === false ? 'Speaking practice needs internet. Connect and come back to this step.' : 'This browser cannot do speaking practice. Use Chrome on an Android phone.'}</p>`}
    ${result}
    <p class="hint">Speaking practice uses Google's speech recogniser, so it needs internet. The other lessons don't. The recordings in <i>Say it like me</i> stay on the phone.</p>`);
}

function offlineStep(s) {
  const body = offlineReady === true
    ? '<p>The lessons are saved on this phone, so they work without internet. Only speaking practice and the family account need a connection.</p>'
    : offlineReady === 'unsupported'
      ? "<p>This browser can't keep an offline copy. In Chrome, the lessons work without internet.</p>"
      : `<p>${offlineReady === null ? 'Checking…' : 'Not saved yet.'} Open Bolo Bolo once while connected to the internet and wait about ten seconds. It saves the lessons on the phone. Then come back and tap <b>Check again</b>.</p>
        <button class="small-btn" data-action="recheck">Check again</button>`;
  return step(5, 'step-offline', 'Save the lessons for offline use', s.offline, body);
}

function safeStep(s) {
  const acc = s.account;
  return step(6, 'step-safe', 'Keep the progress safe', acc ? 'ok' : 'opt', `
    ${acc?.kind === 'child' ? `<p>This is <b>${esc(acc.name)}</b>'s phone, linked to the family account with a code. The progress is kept in the account as well as on the phone.</p>`
      : acc ? `<p>Signed in to the family account as <b>${esc(acc.email)}</b>. The children's progress is kept in the account as well as on the phone.</p>`
      : `<p><b>A grown-up's phone:</b> sign in with Google, so the progress is kept in your family account. In Bolo Bolo: <b>For grown-ups</b> → <b>Family account</b> → <b>Sign in</b>. Any child can use this phone.</p>
        <p><b>A child's own phone:</b> no Google account needed. On the grown-up's phone, go to <b>For grown-ups</b> → <b>Children's phones</b> → <b>Link a phone</b>. Then on this phone, tap <b>I have a code from a grown-up</b> and type the code. The code works once, within 24 hours.</p>
        <p><b>Without a family account</b>, the progress lives only on this phone. Now and then, go to <b>For grown-ups</b> → <b>Save a backup</b> and keep the file somewhere safe.</p>`}
    <p class="hint">Don't clear Chrome's browsing data or "site data" for Bolo Bolo: that deletes the progress saved on this phone.</p>`);
}

function kidsStep(s) {
  const names = s.kids;
  return step(7, 'step-kids', 'Add the children', names.length ? 'ok' : 'todo', `
    ${names.length ? `<p>On this phone: <b>${esc(names.join(', '))}</b>.</p>` : ''}
    <p>Make a profile for each child. Choose <b>Pictures and sounds</b> for ages 5 to 7 (no reading or typing) and <b>Reading and typing too</b> for 8 and up. You can switch later in <b>For grown-ups</b>.</p>`);
}

function render() {
  const s = status();
  const scrollY = window.scrollY;
  const focusId = document.activeElement?.dataset?.action;
  root.innerHTML = `
    <header class="top${standalone() ? ' has-back' : ''}">
      ${standalone() ? '<a class="back" href="./" aria-label="Back to Bolo Bolo" title="Back to Bolo Bolo"><span aria-hidden="true">←</span></a>' : ''}
      <h1 class="logo small">Set up Bolo Bolo</h1>
      <p class="sub">Do this once on each phone the children will use. It takes about 10 minutes, best on Wi-Fi.</p>
    </header>
    <main class="stack">
      ${framed ? `<p class="msg">This is a preview. Do the setup on the phone at <b>${PAGE.replace('https://', '')}</b>.</p>` : ''}
      ${!env.phone && !framed ? `<section class="card qr-card">
        <h2 class="h2">Open this on the phone</h2>
        <img src="./icons/setup-qr.png" alt="QR code that opens the setup page" width="180" height="180">
        <p>Scan the code with the phone's camera, or type <b>${PAGE.replace('https://', '')}</b> into Chrome on the phone.</p>
      </section>` : ''}
      ${checklist(s)}
      ${browserStep(s)}
      ${installStep(s)}
      ${voicesStep(s)}
      ${micStep(s)}
      ${offlineStep(s)}
      ${safeStep(s)}
      ${kidsStep(s)}
      <a class="primary huge open-app" href="./">Open Bolo Bolo</a>
      <details class="card" id="iphone">
        <summary class="h2">Using an iPhone?</summary>
        <p>Bolo Bolo is made and tested for Android phones with Chrome. On an iPhone or iPad most of it works in <b>Safari</b>, but speaking practice may not.</p>
        <ol class="steps">
          <li><b>Install:</b> open this page in Safari, tap <b>Share</b> → <b>Add to Home Screen</b> → <b>Add</b>.</li>
          <li><b>Voices:</b> <b>Settings</b> → <b>Accessibility</b> → <b>Spoken Content</b> → <b>Voices</b>. Add Spanish, Arabic and English.</li>
          <li><b>Microphone:</b> Safari asks the first time it's needed. Tap <b>Allow</b>.</li>
        </ol>
      </details>
      <section class="card">
        <h2 class="h2">Setting up another phone?</h2>
        <p>Send it this page: <b>${PAGE.replace('https://', '')}</b></p>
        <div class="row-btns">
          ${navigator.share ? '<button class="small-btn" data-action="share">Share the link</button>' : ''}
          <button class="small-btn" data-action="copy">Copy the link</button>
        </div>
        <p class="hint" id="copied" role="status"></p>
      </section>
    </main>`;
  window.scrollTo(0, scrollY);
  if (focusId) root.querySelector(`[data-action="${focusId}"]`)?.focus({ preventScroll: true });
}

// ---------- Taps ----------

async function copyLink() {
  const note = document.getElementById('copied');
  try {
    await navigator.clipboard.writeText(PAGE);
    if (note) note.textContent = 'Link copied. Paste it into Chrome, or into a message to send it.';
  } catch {
    if (note) note.textContent = `Copy this link: ${PAGE}`;
  }
}

async function testMic() {
  mic = { state: 'listening', text: '' };
  render();
  const r = await listen({ lang: englishListenLang(), timeoutMs: 8000 });
  if (r.ok && r.heard.length) mic = { state: 'ok', text: r.heard[0] };
  else mic = { state: 'problem', text: MIC_PROBLEM[r.error] || `The test didn't work (${r.error}). Try again.` };
  render();
  document.getElementById('step-mic')?.scrollIntoView({ block: 'nearest' });
}

root.addEventListener('click', async e => {
  const b = e.target.closest('[data-action]');
  if (!b || b.disabled) return;
  switch (b.dataset.action) {
    case 'recheck': initVoices(); checkOffline(); return render();
    case 'test-voice': {
      const l = LANGS.find(x => x.kind === b.dataset.kind);
      return l && speak(l.line, { lang: l.kind });
    }
    case 'mic-test': return testMic();
    case 'install': {
      if (!installEvent) return;
      const ev = installEvent;
      installEvent = null;
      ev.prompt();
      const choice = await ev.userChoice.catch(() => null);
      if (choice?.outcome === 'accepted') justInstalled = true;
      return render();
    }
    case 'copy': return copyLink();
    case 'share':
      try { await navigator.share({ title: 'Set up Bolo Bolo', text: 'Set up Bolo Bolo on this phone:', url: PAGE }); } catch { /* closed */ }
  }
});

// ---------- Start ----------

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); // shown from the Install button instead
  installEvent = e;
  render();
});
window.addEventListener('appinstalled', () => { justInstalled = true; installEvent = null; render(); });
window.speechSynthesis?.addEventListener?.('voiceschanged', () => render());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { initVoices(); checkOffline(); }
});
window.addEventListener('online', render);
window.addEventListener('offline', render);

const set = store.settings();
setEnglish({ voice: set.enVoice, listen: set.enListen });
initVoices();
render();
checkOffline();
if (!framed && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(() => setTimeout(checkOffline, 3000)).catch(() => {});
}
