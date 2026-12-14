// Talks to Firebase: email sign-in and the family's saved progress.
// Loaded only on phones that use a family account, so other phones never download Firebase.
//
// Database layout, one family account per login:
//   families/{uid}              kids: { childId: { name, mode, avatar, createdAt, edited, removed? } }
//   families/{uid}/kids/{child} words: { wordId: "box|due|introduced|seen|right|wrong|lastUp" },
//                               logs: JSON text (streaks and stories), talk: JSON text (English talk)
import * as fb from './vendor/firebase.js';
import { firebaseConfig } from './firebase-config.js';

let auth = null;
let db = null;

function start() {
  if (auth) return;
  const app = fb.initializeApp(firebaseConfig);
  auth = fb.initializeAuth(app, { persistence: [fb.indexedDBLocalPersistence, fb.browserLocalPersistence] });
  db = fb.getFirestore(app);
}

const who = u => (u ? { uid: u.uid, email: u.email || '' } : null);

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

export function resetPassword(email) {
  start();
  return fb.sendPasswordResetEmail(auth, email);
}

export function signOut() {
  start();
  return fb.signOut(auth);
}

// Reads the family document and every child's document.
export async function pull(uid) {
  start();
  const [family, kids] = await Promise.all([
    fb.getDoc(fb.doc(db, 'families', uid)),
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
  if (Object.keys(family).length) {
    batch.set(fb.doc(db, 'families', uid), { kids: family, updatedAt: now }, { merge: true });
  }
  for (const [id, fields] of Object.entries(kids)) {
    batch.set(fb.doc(db, 'families', uid, 'kids', id), { ...fields, updatedAt: now }, { merge: true });
  }
  for (const id of deletes) batch.delete(fb.doc(db, 'families', uid, 'kids', id));
  await batch.commit();
}
