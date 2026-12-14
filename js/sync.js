// The family account: signing in and out, and keeping this phone's progress in step with it.
//
// The phone stays in charge. Lessons always save on the phone first, so they work offline.
// A sync reads the account, puts the two copies together (see merge.js), saves the result
// here and writes back only what the account was missing. It runs when the app opens,
// a few seconds after anything is saved, when the phone comes back online, and when the
// app comes back to the front.
import * as store from './store.js';
import { mergeAccount, hasPush } from './merge.js';
import { ACCOUNT_HOSTS } from './firebase-config.js';

const KEY = 'bolo-bolo-account'; // { uid, email, lastSync }
const WAIT_MS = 20000;

let cloud = null;
let user = null;
let watching = false;
let running = false;
let again = false;
let timer = null;
let state = { status: 'off', message: '' };
let hooks = {
  isBusy: () => false, // true while a lesson, story or talk is on screen
  onData: () => {}, // progress arrived from another phone
  onStatus: () => {},
  renameRecordings: () => {},
  removeRecordings: () => {},
};

export const hostOK = () => typeof location !== 'undefined' && ACCOUNT_HOSTS.includes(location.hostname);

function readAccount() {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
}
function writeAccount(a) {
  try { a ? localStorage.setItem(KEY, JSON.stringify(a)) : localStorage.removeItem(KEY); } catch { /* blocked */ }
}

export const account = () => readAccount();
export const syncState = () => ({ ...state, account: readAccount() });

function setStatus(status, message = '') {
  state = { status, message };
  hooks.onStatus(syncState());
}

function withTimeout(promise) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'timeout' })), WAIT_MS);
    promise.then(r => { clearTimeout(t); resolve(r); }, e => { clearTimeout(t); reject(e); });
  });
}

async function loadCloud() {
  if (!cloud) cloud = await import('./cloud.js');
  return cloud;
}

// What went wrong, in words a parent can act on.
export function explain(e) {
  const code = String(e?.code || '');
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  // Firebase's database reports a request that never got an answer as "unknown".
  if (offline || /timeout|network-request-failed|unavailable|deadline-exceeded|^unknown$/.test(code) || e instanceof TypeError) {
    return { status: 'offline', message: "Can't reach the family account right now." };
  }
  if (/invalid-credential|wrong-password|user-not-found|invalid-login-credentials|invalid-password/.test(code)) {
    return { status: 'error', message: "That email and password don't match. Check them and try again." };
  }
  if (/invalid-email|missing-email/.test(code)) return { status: 'error', message: "That email address doesn't look right." };
  if (/too-many-requests/.test(code)) return { status: 'error', message: 'Too many tries. Wait a few minutes, or reset the password.' };
  if (/user-disabled/.test(code)) return { status: 'signin', message: 'This login has been switched off.' };
  if (/operation-not-allowed/.test(code)) return { status: 'error', message: 'Email and password sign-in is not switched on in Firebase yet (Authentication, Sign-in method).' };
  if (/unauthorized-domain|requests-from-referer|api-key/.test(code)) return { status: 'error', message: 'Firebase does not accept sign-ins from this address yet (Authentication, Settings, Authorized domains).' };
  if (/unauthenticated|user-token-expired|invalid-user-token/.test(code)) return { status: 'signin', message: 'This phone was signed out. Sign in again to keep syncing.' };
  if (/permission-denied/.test(code)) return { status: 'error', message: 'The family database turned the app away. Check that the Bolo Bolo rules are published in Firebase (Firestore Database, Rules).' };
  if (code === 'not-found') return { status: 'error', message: 'The family database was not found. Check that a Firestore database has been created in Firebase.' };
  if (/resource-exhausted|quota/.test(code)) return { status: 'error', message: "Today's free database allowance has been used up. Syncing will start again in the early afternoon, Pakistan time." };
  return { status: 'error', message: `Syncing didn't work (${code || e?.message || 'unknown problem'}). The app will try again later.` };
}

function watch() {
  if (watching) return;
  watching = true;
  cloud.watchUser(u => {
    user = u;
    const acc = readAccount();
    if (!acc) return;
    if (!u || u.uid !== acc.uid) return setStatus('signin', 'This phone was signed out. Sign in again to keep syncing.');
    schedule(0);
  });
}

export function initSync(h) {
  hooks = { ...hooks, ...h };
  store.onSave(() => schedule(3000));
  window.addEventListener('online', () => schedule(0));
  document.addEventListener('visibilitychange', () => {
    const acc = readAccount();
    if (document.visibilityState === 'visible' && acc && Date.now() - (acc.lastSync || 0) > 60000) schedule(500);
  });
  if (readAccount()) {
    setStatus('syncing');
    loadCloud().then(watch).catch(e => setStatus(explain(e).status, explain(e).message));
  }
}

export function schedule(ms = 3000) {
  if (!readAccount() || !user) return;
  clearTimeout(timer);
  timer = setTimeout(syncNow, ms);
}

// Returns what changed (see mergeAccount), or null if no sync happened.
export async function syncNow() {
  const acc = readAccount();
  if (!acc || !user || user.uid !== acc.uid) return null;
  if (running) { again = true; return null; }
  if (hooks.isBusy()) { schedule(5000); return null; }
  running = true;
  setStatus('syncing');
  let res = null;
  try {
    const remote = await withTimeout(cloud.pull(acc.uid));
    if (hooks.isBusy()) { again = true; return null; } // a lesson started while the account was being read
    res = mergeAccount(store.raw(), remote);
    if (res.changed) store.save({ quiet: true });
    res.renames.forEach(([a, b]) => hooks.renameRecordings(a, b));
    res.removed.forEach(id => hooks.removeRecordings(id));
    if (hasPush(res.push)) await withTimeout(cloud.push(acc.uid, res.push));
    if (readAccount()) writeAccount({ ...acc, lastSync: Date.now() });
    setStatus('ok');
    if (res.changed) hooks.onData(res);
  } catch (e) {
    const x = explain(e);
    setStatus(x.status, x.message);
    // A slow or broken connection doesn't always come with an "online" event: try again later.
    if (x.status === 'offline') schedule(120000);
  } finally {
    running = false;
    if (again) { again = false; schedule(1000); }
  }
  return res;
}

export async function signIn(email, password) {
  let c;
  try {
    c = await loadCloud();
  } catch {
    throw new Error('The sign-in part of the app could not load. Check the internet connection and try again.');
  }
  let u;
  try {
    u = await c.signIn(String(email).trim(), password);
  } catch (e) {
    throw new Error(explain(e).status === 'offline' ? 'No internet connection. Connect and try again.' : explain(e).message);
  }
  user = u;
  writeAccount({ uid: u.uid, email: u.email, lastSync: null });
  watch();
  return syncNow();
}

export async function signOut() {
  clearTimeout(timer);
  writeAccount(null);
  user = null;
  try { if (cloud) await cloud.signOut(); } catch { /* signed out on this phone anyway */ }
  setStatus('off');
}

export async function resetPassword(email) {
  try {
    const c = await loadCloud();
    await c.resetPassword(String(email).trim());
  } catch (e) {
    throw new Error(explain(e).status === 'offline' ? 'No internet connection. Connect and try again.' : explain(e).message);
  }
}
