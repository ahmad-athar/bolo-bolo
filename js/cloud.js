// Talks to Firebase: sign-in and the family's saved progress.
// Loaded only on phones that use a family account, so other phones never download Firebase.
//
// Two kinds of phone:
//   a grown-up's phone signs in with Google (or an email and password) and sees the whole family;
//   a child's phone gets a nameless login and is linked to one child with a one-time code.
//
// Database layout:
//   families/{uid}                 kids: { childId: { name, mode, avatar, createdAt, edited, removed? } }
//                                  codes: { childId: { code, expires } }   (the codes a grown-up has made)
//   families/{uid}/kids/{child}    info: { name, mode, avatar, createdAt, edited }
//                                  words: { wordId: "box|due|introduced|seen|right|wrong|lastUp" },
//                                  logs: JSON text (streaks and stories), talk: JSON text, badges: { id: time }
//   families/{uid}/devices/{login} a child's phone: { kid, pin, at, label }
//   pins/{code}                    a one-time code: { family, kid, name, expires }
// firestore.rules decides who may read and write each of these.
import * as fb from './vendor/firebase.js';
import { firebaseConfig } from './firebase-config.js';

const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
export const CODE_HOURS = 24;

let auth = null;
let db = null;

function start() {
  if (auth) return;
  const app = fb.initializeApp(firebaseConfig);
  auth = fb.initializeAuth(app, { persistence: [fb.indexedDBLocalPersistence, fb.browserLocalPersistence] });
  db = fb.getFirestore(app);
}

const who = u => (u ? { uid: u.uid, email: u.email || '', anonymous: !!u.isAnonymous } : null);
const ref = (...path) => fb.doc(db, ...path);

// Calls back with the signed-in user (or null) now and whenever it changes.
export function watchUser(callback) {
  start();
  return fb.onAuthStateChanged(auth, u => callback(who(u)));
}

export async function signIn(email, password) {
  start();
  const r = await fb.signInWithEmailAndPassword(auth, email, password);
  return who(r.user);
}

// ---------- Google, by going to Google's page and back (no pop-up window) ----------
// Pop-up windows don't work in installed apps on Android, or reliably in Firefox, so the whole page
// goes to Google and Google sends it back to the app with a one-time code. Firebase swaps that code
// for the sign-in. This needs the app's address in the Google client's "Authorized redirect URIs".

const ERRORS = {
  OPERATION_NOT_ALLOWED: 'auth/operation-not-allowed',
  ADMIN_ONLY_OPERATION: 'auth/admin-restricted-operation',
  UNAUTHORIZED_DOMAIN: 'auth/unauthorized-domain',
  INVALID_CONTINUE_URI: 'auth/unauthorized-domain',
  USER_DISABLED: 'auth/user-disabled',
};

async function identity(method, body) {
  let r;
  try {
    r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:${method}?key=${firebaseConfig.apiKey}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
  } catch (e) {
    throw Object.assign(new Error('network'), { code: 'auth/network-request-failed' });
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = String(j?.error?.message || `HTTP ${r.status}`);
    const key = Object.keys(ERRORS).find(k => msg.startsWith(k));
    throw Object.assign(new Error(msg), { code: key ? ERRORS[key] : `auth/google-${msg.split(/[ :]/)[0].toLowerCase()}` });
  }
  return j;
}

// Step 1: where to send the page, and a session to finish with.
export async function googleStart(returnTo) {
  // CODE_FLOW: Google sends back a one-time code in the address (?code=...). Without it, Google sends
  // an ID token after a # instead, which the app also understands (see googleFinishToken).
  const r = await identity('createAuthUri', {
    providerId: 'google.com', continueUri: returnTo, authFlowType: 'CODE_FLOW', customParameter: { prompt: 'select_account' },
  });
  return { url: r.authUri, sessionId: r.sessionId };
}

// Step 2: back from Google. pageUrl is the address Google sent the page back to.
export async function googleFinish(pageUrl, sessionId) {
  start();
  const r = await identity('signInWithIdp', { requestUri: pageUrl, sessionId, returnSecureToken: true, returnIdpCredential: true });
  const cred = fb.GoogleAuthProvider.credential(r.oauthIdToken || null, r.oauthAccessToken || null);
  const u = await fb.signInWithCredential(auth, cred);
  return who(u.user);
}

// Step 2, when Google sent back an ID token instead of a code.
export async function googleFinishToken(idToken, accessToken = null) {
  start();
  const u = await fb.signInWithCredential(auth, fb.GoogleAuthProvider.credential(idToken, accessToken));
  return who(u.user);
}

export function resetPassword(email) {
  start();
  return fb.sendPasswordResetEmail(auth, email);
}

export function signOut() {
  start();
  return fb.signOut(auth);
}

// ---------- A grown-up's phone ----------

// Reads the family document and every child's document.
export async function pull(uid) {
  start();
  const [family, kids] = await Promise.all([
    fb.getDoc(ref('families', uid)),
    fb.getDocs(fb.collection(db, 'families', uid, 'kids')),
  ]);
  const out = { family: family.exists() ? family.data() : null, kids: {} };
  kids.forEach(d => { out.kids[d.id] = d.data(); });
  return out;
}

// Writes only what changed, in one go. Maps are merged field by field, so a word saved
// from one phone doesn't wipe out a different word saved from another.
export async function push(uid, { family = {}, kids = {}, deletes = [] }) {
  start();
  const batch = fb.writeBatch(db);
  const now = Date.now();
  if (Object.keys(family).length) batch.set(ref('families', uid), { kids: family, updatedAt: now }, { merge: true });
  for (const [id, fields] of Object.entries(kids)) batch.set(ref('families', uid, 'kids', id), { ...fields, updatedAt: now }, { merge: true });
  for (const id of deletes) batch.delete(ref('families', uid, 'kids', id));
  await batch.commit();
}

function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return [...bytes].map(b => CODE_LETTERS[b % CODE_LETTERS.length]).join('');
}

// Makes a one-time code for a child's phone, replacing any earlier code for that child.
// Returns { code, expires }.
export async function makeCode(uid, kid, name, oldCode = null) {
  start();
  const expires = Date.now() + CODE_HOURS * 3600000;
  for (let tries = 0; tries < 5; tries++) {
    const code = newCode();
    const batch = fb.writeBatch(db);
    batch.set(ref('pins', code), { family: uid, kid, name, expires });
    batch.set(ref('families', uid), { codes: { [kid]: { code, expires } } }, { merge: true });
    if (oldCode && oldCode !== code) batch.delete(ref('pins', oldCode));
    try {
      await batch.commit();
      return { code, expires };
    } catch (e) {
      // The same code already exists (very rare): the rules refuse it, so try another.
      if (e?.code !== 'permission-denied' || tries === 4) throw e;
      oldCode = null;
    }
  }
  throw new Error('no code');
}

export async function cancelCode(uid, kid, code) {
  start();
  const batch = fb.writeBatch(db);
  batch.delete(ref('pins', code));
  batch.set(ref('families', uid), { codes: { [kid]: null } }, { merge: true });
  await batch.commit();
}

// The children's phones linked to this family.
export async function devices(uid) {
  start();
  const snap = await fb.getDocs(fb.collection(db, 'families', uid, 'devices'));
  const out = [];
  snap.forEach(d => out.push({ id: d.id, ...d.data() }));
  return out;
}

export function removeDevice(uid, id) {
  start();
  return fb.deleteDoc(ref('families', uid, 'devices', id));
}

// ---------- A child's phone ----------

// Gives this phone a nameless login (kept until the app's data is cleared).
export async function signInChildPhone() {
  start();
  if (auth.currentUser?.isAnonymous) return who(auth.currentUser);
  if (auth.currentUser) await fb.signOut(auth);
  const r = await fb.signInAnonymously(auth);
  return who(r.user);
}

// Looks a code up. Resolves to { family, kid, name, expires }, or null if it doesn't work.
export async function checkCode(code) {
  start();
  try {
    const snap = await fb.getDoc(ref('pins', code));
    return snap.exists() ? snap.data() : null;
  } catch (e) {
    if (e?.code === 'permission-denied') return null; // wrong, used or expired
    throw e;
  }
}

// Links this phone to the code's child and uses the code up, in one go.
export async function linkPhone(code, { family, kid }, label) {
  start();
  const uid = auth.currentUser.uid;
  const batch = fb.writeBatch(db);
  batch.set(ref('families', family, 'devices', uid), { kid, pin: code, at: Date.now(), label });
  batch.delete(ref('pins', code));
  await batch.commit();
  return uid;
}

// This child's document, or null if a grown-up has removed the child.
export async function pullKid(family, kid) {
  start();
  const snap = await fb.getDoc(ref('families', family, 'kids', kid));
  return snap.exists() ? snap.data() : null;
}

export async function pushKid(family, kid, fields) {
  start();
  const batch = fb.writeBatch(db);
  batch.set(ref('families', family, 'kids', kid), { ...fields, updatedAt: Date.now() }, { merge: true });
  await batch.commit();
}

// Takes this phone off the family's list of linked phones.
export async function unlinkPhone(family) {
  start();
  const uid = auth.currentUser?.uid;
  if (uid) await fb.deleteDoc(ref('families', family, 'devices', uid));
}
