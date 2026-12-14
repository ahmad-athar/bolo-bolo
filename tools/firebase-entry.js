// The parts of Firebase that Bolo Bolo uses: the app, email sign-in, and the database (lite version).
export { initializeApp } from 'firebase/app';
export {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence,
  signInWithEmailAndPassword, sendPasswordResetEmail, signOut, onAuthStateChanged,
} from 'firebase/auth';
export { getFirestore, doc, getDoc, getDocs, collection, writeBatch } from 'firebase/firestore/lite';
