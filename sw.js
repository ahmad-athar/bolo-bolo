// Keeps a copy of the app and lessons on the phone so it works offline.
// Online, it always fetches the newest files first, so updates show up straight away.
const CACHE = 'bolo-bolo-v2';
const FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/app.js',
  './js/characters.js',
  './js/content.js',
  './js/csv.js',
  './js/lesson.js',
  './js/speech.js',
  './js/srs.js',
  './js/store.js',
  './js/text.js',
  './js/courses.js',
  './js/arabic.js',
  './js/talk.js',
  './js/talk-ui.js',
  './js/recorder.js',
  './js/sync.js',
  './js/merge.js',
  './js/milestones.js',
  './js/share-card.js',
  './js/firebase-config.js',
  // js/cloud.js and js/vendor/firebase.js are saved the first time a signed-in phone loads them,
  // so phones without a family account never download Firebase.
  './content/spanish-words.csv',
  './content/spanish-units.csv',
  './content/spanish-stories.csv',
  './content/arabic-words.csv',
  './content/arabic-units.csv',
  './content/arabic-stories.csv',
  './content/english-talk-chats.csv',
  './content/english-talk-topics.csv',
  './content/english-talk-sentences.csv',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './setup.html',
  './js/setup.js',
  './icons/setup-qr.png',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(r => { clearTimeout(t); resolve(r); }, e => { clearTimeout(t); reject(e); });
  });
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // One request to the network. If it is slow, the saved copy is used and the fresh one
    // is saved for next time when it arrives.
    const net = fetch(req, { cache: 'no-cache' }).then(res => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    });
    net.catch(() => {});
    try {
      return await withTimeout(net, 5000);
    } catch {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') {
        const home = await cache.match('./index.html');
        if (home) return home;
      }
      // Nothing saved yet (such as the sign-in code on a slow connection): keep waiting.
      try { return await net; } catch { return new Response('Offline', { status: 503, statusText: 'Offline' }); }
    }
  })());
});
