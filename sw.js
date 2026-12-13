// Keeps a copy of the app and lessons on the phone so it works offline.
// Online, it always fetches the newest files first, so updates show up straight away.
const CACHE = 'hola-spanish-v1';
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
  './content/words.csv',
  './content/units.csv',
  './content/stories.csv',
  './content/ar-words.csv',
  './content/ar-units.csv',
  './content/ar-stories.csv',
  './content/talk-chats.csv',
  './content/talk-topics.csv',
  './content/talk-sentences.csv',
  './icons/icon-192.png',
  './icons/icon-512.png',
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
    try {
      const res = await withTimeout(fetch(req, { cache: 'no-cache' }), 5000);
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') {
        const home = await cache.match('./index.html');
        if (home) return home;
      }
      return new Response('Offline', { status: 503, statusText: 'Offline' });
    }
  })());
});
