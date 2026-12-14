// Records the child's voice for "Say it like me", plays it back, and keeps the latest recordings
// on this phone (IndexedDB) so grown-ups can listen later. Recordings never leave the phone.

const KEEP = 40; // recordings kept per child

export const canRecord = () =>
  typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';

// Starts recording. Returns { stop, done }; done resolves to { blob, ms }. Throws if the microphone is blocked.
export async function startRecording({ maxMs = 8000 } = {}) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(t => MediaRecorder.isTypeSupported?.(t));
  const mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks = [];
  const t0 = Date.now();
  let timer = null;
  const stop = () => { clearTimeout(timer); if (mr.state !== 'inactive') mr.stop(); };
  const done = new Promise(resolve => {
    mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    mr.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      resolve({ blob: new Blob(chunks, { type: mr.mimeType || type || 'audio/webm' }), ms: Date.now() - t0 });
    };
  });
  mr.start();
  timer = setTimeout(stop, maxMs);
  return { stop, done };
}

let player = null;

export function play(blob) {
  stopPlaying();
  return new Promise(resolve => {
    if (!blob || !blob.size) return resolve(false);
    const url = URL.createObjectURL(blob);
    const a = new Audio(url);
    player = a;
    const end = ok => { URL.revokeObjectURL(url); if (player === a) player = null; resolve(ok); };
    a.onended = () => end(true);
    a.onerror = () => end(false);
    a.play().catch(() => end(false));
  });
}

export function stopPlaying() {
  if (player) { try { player.pause(); } catch {} player.onended?.(); player = null; }
}

// ---------- Saved recordings ----------

function openDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('no storage'));
    // The app's old name. Keep it: changing it would lose the saved recordings.
    const req = indexedDB.open('my-dads-app', 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore('recordings', { keyPath: 'id', autoIncrement: true });
      store.createIndex('profile', 'profileId');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function all(db, profileId) {
  return new Promise((resolve, reject) => {
    const req = db.transaction('recordings').objectStore('recordings').index('profile').getAll(profileId);
    req.onsuccess = () => resolve(req.result.sort((a, b) => b.at - a.at));
    req.onerror = () => reject(req.error);
  });
}

function remove(db, ids) {
  return new Promise(resolve => {
    if (!ids.length) return resolve();
    const tx = db.transaction('recordings', 'readwrite');
    ids.forEach(id => tx.objectStore('recordings').delete(id));
    tx.oncomplete = tx.onerror = () => resolve();
  });
}

export async function saveRecording({ profileId, text, blob, ms }) {
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('recordings', 'readwrite');
      tx.objectStore('recordings').add({ profileId, text, blob, ms, at: Date.now() });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    const list = await all(db, profileId);
    await remove(db, list.slice(KEEP).map(r => r.id));
    db.close();
  } catch { /* storage full or blocked: the practice still works */ }
}

export async function listRecordings(profileId, limit = 12) {
  try {
    const db = await openDB();
    const list = await all(db, profileId);
    db.close();
    return list.slice(0, limit);
  } catch { return []; }
}

// A child's id can change when the same child is found on two phones. Their recordings follow.
export async function renameRecordings(oldId, newId) {
  try {
    const db = await openDB();
    const list = await all(db, oldId);
    await new Promise(resolve => {
      if (!list.length) return resolve();
      const tx = db.transaction('recordings', 'readwrite');
      list.forEach(r => tx.objectStore('recordings').put({ ...r, profileId: newId }));
      tx.oncomplete = tx.onerror = () => resolve();
    });
    db.close();
  } catch { /* nothing saved */ }
}

export async function deleteRecordings(profileId) {
  try {
    const db = await openDB();
    await remove(db, (await all(db, profileId)).map(r => r.id));
    db.close();
  } catch { /* nothing saved */ }
}
