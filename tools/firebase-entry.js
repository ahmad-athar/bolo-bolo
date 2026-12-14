// The parts of Firebase that Bolo Bolo uses: the app, sign-in (email, Google, and nameless logins
// for children's phones) and the database (lite version).
export { initializeApp } from 'firebase/app';
export {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserPopupRedirectResolver,
  signInWithEmailAndPassword, sendPasswordResetEmail, signOut, onAuthStateChanged,
  GoogleAuthProvider, signInWithPopup, signInAnonymously,
} from 'firebase/auth';
export { getFirestore, doc, getDoc, getDocs, collection, writeBatch, deleteDoc } from 'firebase/firestore/lite';
