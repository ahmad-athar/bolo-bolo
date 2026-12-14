// The family account: signing in and out, and keeping this phone's progress in step with it.
//
// The phone stays in charge. Lessons always save on the phone first, so they work offline.
// A sync reads the account, puts the two copies together (see merge.js), saves the result
// here and writes back only what the account was missing. It runs when the app opens,
// a few seconds after anything is saved, when the phone comes back online, and when the
// app comes back to the front.
import * as store from './store.js';
import { mergeAccount, mergeChild, hasPush, sameName } from './merge.js';
import { ACCOUNT_HOSTS } from './firebase-config.js';

// A grown-up's phone: { kind: 'parent', uid, email, lastSync } (older saves have no kind).
// A child's phone:   { kind: 'child', uid, family, kid, name, lastSync }
const KEY = 'bolo-bolo-account';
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
export const childPhone = () => readAccount()?.kind === 'child';
let lastCodes = {}; // the codes this family has made, from the last sync: { kid: { code, expires } }
export const codes = () => lastCodes;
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
  if (/admin-restricted-operation/.test(code)) return { status: 'error', message: 'New accounts are switched off in Firebase. A grown-up needs to tick Enable create (sign-up) in Authentication, Settings, User actions.' };
  if (/account-exists-with-different-credential/.test(code)) return { status: 'error', message: 'This email already has a Bolo Bolo login with a password. Sign in with the email and password below instead.' };
  if (/operation-not-allowed/.test(code)) return { status: 'error', message: 'That way of signing in is not switched on in Firebase yet (Authentication, Sign-in method).' };
  if (/google-invalid_idp_response|google-invalid_request|redirect_uri/.test(code)) return { status: 'error', message: "Google didn't accept the sign-in. Check that https://ahmad-athar.github.io/bolo-bolo/ is in the Google client's Authorized redirect URIs (Google Cloud console, Credentials)." };
  if (/unauthorized-domain|requests-from-referer|api-key/.test(code)) return { status: 'error', message: 'Firebase does not accept sign-ins from this address yet (Authentication, Settings, Authorized domains).' };
  if (/unauthenticated|user-token-expired|invalid-user-token/.test(code)) return { status: 'signin', message: 'This phone was signed out. Sign in again to keep syncing.' };
  if (/permission-denied/.test(code)) return { status: 'error', message: 'The family database turned the app away. Check that the Bolo Bolo rules are published in Firebase (Firestore Database, Rules).' };
  if (code === 'kid-removed') return { status: 'error', message: 'This child is no longer in the family account. A grown-up can check on their phone.' };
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
    if (!u || u.uid !== acc.uid) {
      return setStatus('signin', acc.kind === 'child'
        ? "This phone was signed out. A grown-up can make a new code on their phone to link it again."
        : 'This phone was signed out. Sign in again to keep syncing.');
    }
    if (!running) schedule(0);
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

// A grown-up's phone: the whole family.
async function syncFamily(acc) {
  const remote = await withTimeout(cloud.pull(acc.uid));
  if (hooks.isBusy()) { again = true; return null; } // a lesson started while the account was being read
  lastCodes = remote.family?.codes || {};
  const res = mergeAccount(store.raw(), remote);
  if (res.changed) store.save({ quiet: true });
  res.renames.forEach(([a, b]) => hooks.renameRecordings(a, b));
  res.removed.forEach(id => hooks.removeRecordings(id));
  if (hasPush(res.push)) await withTimeout(cloud.push(acc.uid, res.push));
  // A removed child's phones and code stop working too.
  if (res.push.deletes.length) {
    const gone = new Set(res.push.deletes);
    const phones = await withTimeout(cloud.devices(acc.uid));
    await Promise.all(phones.filter(d => gone.has(d.kid)).map(d => cloud.removeDevice(acc.uid, d.id)));
    for (const kid of gone) if (lastCodes[kid]?.code) await cloud.cancelCode(acc.uid, kid, lastCodes[kid].code).catch(() => {});
  }
  return res;
}

// A child's phone: that child only.
async function syncChild(acc) {
  const doc = await withTimeout(cloud.pullKid(acc.family, acc.kid));
  if (hooks.isBusy()) { again = true; return null; }
  if (!doc) throw Object.assign(new Error('removed'), { code: 'kid-removed' });
  const data = store.raw();
  data.profiles = data.profiles.filter(p => p.id === acc.kid || sameName(p.name, acc.name));
  const res = mergeChild(data, doc, acc.kid);
  if (res.changed) store.save({ quiet: true });
  res.renames.forEach(([a, b]) => hooks.renameRecordings(a, b));
  const p = data.profiles.find(x => x.id === acc.kid);
  if (p && p.name !== acc.name) writeAccount({ ...readAccount(), name: p.name });
  if (Object.keys(res.kidPush).length) await withTimeout(cloud.pushKid(acc.family, acc.kid, res.kidPush));
  return res;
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
    res = acc.kind === 'child' ? await syncChild(acc) : await syncFamily(acc);
    if (!res) return null;
    if (readAccount()) writeAccount({ ...readAccount(), lastSync: Date.now() });
    setStatus('ok');
    if (res.changed) hooks.onData(res);
  } catch (e) {
    if (acc.kind === 'child' && e?.code === 'permission-denied') {
      setStatus('unlinked', "This phone isn't linked to the family any more. A grown-up can make a new code on their phone to link it again.");
      return null;
    }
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
  return startFamily(u);
}

function startFamily(u) {
  user = u;
  writeAccount({ kind: 'parent', uid: u.uid, email: u.email, lastSync: null });
  watch();
  return syncNow();
}

async function cloudOrSay() {
  try {
    return await loadCloud();
  } catch {
    throw new Error('The sign-in part of the app could not load. Check the internet connection and try again.');
  }
}

const say = e => new Error(explain(e).status === 'offline' ? 'No internet connection. Connect and try again.' : explain(e).message);

// Google sign-in goes to Google's page and back. This remembers the session in between.
const GOOGLE_KEY = 'bolo-bolo-google';

// Sends the page to Google. Google sends it back to https://ahmad-athar.github.io/bolo-bolo/, which
// has to be in the Google client's Authorized redirect URIs.
export async function googleSignIn() {
  const c = await cloudOrSay();
  let go;
  try {
    go = await withTimeout(c.googleStart(new URL('./', location.href).href)); // always .../bolo-bolo/
  } catch (e) { throw say(e); }
  try { localStorage.setItem(GOOGLE_KEY, JSON.stringify({ sessionId: go.sessionId, at: Date.now() })); } catch { /* blocked */ }
  location.assign(go.url);
}

// Google's answer comes back in the address: after ? (a code) or after # (an ID token).
function googleAnswer(url) {
  const u = new URL(url);
  const q = new URLSearchParams(u.search);
  new URLSearchParams(u.hash.replace(/^#/, '')).forEach((v, k) => { if (!q.has(k)) q.set(k, v); });
  return q;
}

function savedGoogle() {
  try { return JSON.parse(localStorage.getItem(GOOGLE_KEY) || 'null'); } catch { return null; }
}

// What to do as the page opens: 'finish' (just back from Google), 'lost' (a Google sign-in was
// started in the last 15 minutes but nothing came back), or null.
export function googleReturn(url = location.href) {
  const saved = savedGoogle();
  if (!saved) return null;
  const q = googleAnswer(url);
  if (q.has('code') || q.has('id_token') || q.has('error')) return 'finish';
  if (Date.now() - saved.at < 15 * 60000) { localStorage.removeItem(GOOGLE_KEY); return 'lost'; }
  return null;
}

// Finishes signing in after coming back from Google. Resolves to what the first sync changed.
export async function finishGoogle(url) {
  const saved = savedGoogle();
  localStorage.removeItem(GOOGLE_KEY);
  const q = googleAnswer(url);
  if (q.get('error')) {
    throw new Error(q.get('error') === 'access_denied' ? 'Google sign-in was cancelled.' : `Google said: ${q.get('error')}. Try again.`);
  }
  if (!saved || Date.now() - saved.at > 30 * 60000) throw new Error('That Google sign-in took too long. Try again.');
  const c = await cloudOrSay();
  let u;
  try {
    u = q.get('id_token')
      ? await withTimeout(c.googleFinishToken(q.get('id_token'), q.get('access_token')))
      : await withTimeout(c.googleFinish(url, saved.sessionId));
  } catch (e) { throw say(e); }
  return startFamily(u);
}

// ---------- Codes for children's phones (on a grown-up's phone) ----------

export async function makeCode(kid, name) {
  const acc = readAccount();
  try {
    const old = lastCodes[kid]?.code || null;
    const made = await withTimeout(cloud.makeCode(acc.uid, kid, name, old));
    lastCodes = { ...lastCodes, [kid]: made };
    return made;
  } catch (e) { throw say(e); }
}

export async function cancelCode(kid) {
  const acc = readAccount();
  const c = lastCodes[kid];
  if (!c) return;
  try {
    await withTimeout(cloud.cancelCode(acc.uid, kid, c.code));
    lastCodes = { ...lastCodes, [kid]: null };
  } catch (e) { throw say(e); }
}

export async function phones() {
  const acc = readAccount();
  try { return await withTimeout(cloud.devices(acc.uid)); } catch (e) { throw say(e); }
}

export async function removePhone(id) {
  const acc = readAccount();
  try { await withTimeout(cloud.removeDevice(acc.uid, id)); } catch (e) { throw say(e); }
}

// ---------- Linking a child's phone with a code ----------

export const cleanCode = text => String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// Step 1: checks the code. Resolves to { family, kid, name, expires }; throws with a message if it doesn't work.
export async function checkCode(text) {
  const code = cleanCode(text);
  if (code.length !== 6) throw new Error('A code has 6 letters and numbers. Check it and try again.');
  const c = await cloudOrSay();
  let found;
  try {
    await withTimeout(c.signInChildPhone());
    found = await withTimeout(c.checkCode(code));
  } catch (e) { throw say(e); }
  if (!found) throw new Error("That code didn't work. Check it, or ask for a new one: each code works once, for 24 hours.");
  return { ...found, code };
}

// Step 2: links this phone to the child, keeps only that child here, and brings their progress.
export async function useCode(found, label) {
  const c = await cloudOrSay();
  let uid;
  try {
    uid = await withTimeout(c.linkPhone(found.code, found, label));
  } catch (e) {
    if (e?.code === 'permission-denied') throw new Error("That code didn't work. It may have just been used or run out. Ask for a new one.");
    throw say(e);
  }
  // Other children on this phone go; a child with the same name is joined up with this one.
  const data = store.raw();
  const leaving = data.profiles.filter(p => p.id !== found.kid && !sameName(p.name, found.name));
  data.profiles = data.profiles.filter(p => !leaving.includes(p));
  leaving.forEach(p => { delete data.progress[p.id]; hooks.removeRecordings(p.id); });
  data.removed = {};
  store.save({ quiet: true });
  user = { uid, anonymous: true };
  writeAccount({ kind: 'child', uid, family: found.family, kid: found.kid, name: found.name, lastSync: null });
  watch();
  return syncNow();
}

// Takes this child off this phone. Their progress stays in the family account.
export async function unlinkThisPhone() {
  const acc = readAccount();
  clearTimeout(timer);
  try { if (cloud) await withTimeout(cloud.unlinkPhone(acc.family)); } catch { /* the grown-up can remove it too */ }
  const data = store.raw();
  data.profiles.forEach(p => hooks.removeRecordings(p.id));
  data.profiles = [];
  data.progress = {};
  data.removed = {};
  store.save({ quiet: true });
  writeAccount(null);
  user = null;
  try { if (cloud) await cloud.signOut(); } catch { /* fine */ }
  setStatus('off');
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
