// 離線快取
//   lw-vN        程式、樣式、詞庫：有網路時拿最新的，網路太慢或斷線就用存起來的
//   lw-audio-1   台語錄音（audio/tw/）和圖卡（img/）：存過就直接用
//   lw-media-2   維基媒體的照片、網頁字型：存過就直接用
// 後兩個名稱要和 js/offline.js 一致。
const VERSION = 'lw-v4';
const AUDIO = 'lw-audio-1', MEDIA = 'lw-media-2';
const SHELL = [
  './', 'index.html', 'css/app.css', 'manifest.webmanifest', 'data/words.json', 'data/cards.json',
  'js/app.js', 'js/store.js', 'js/speech.js', 'js/images.js', 'js/parent.js', 'js/sfx.js', 'js/stickers.js', 'js/similar.js', 'js/offline.js',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];
const MEDIA_HOSTS = ['upload.wikimedia.org', 'thumb.wikimedia.org', 'fonts.gstatic.com', 'fonts.googleapis.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION)
    .then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => ![VERSION, AUDIO, MEDIA].includes(k)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function cacheFirst(name, req) {
  const c = await caches.open(name);
  const hit = await c.match(req, { ignoreVary: true });
  if (hit) return hit;
  const r = await fetch(req);
  if (r.status === 200) c.put(req, r.clone()).catch(() => {});
  return r;
}
async function freshFirst(req) {
  const c = await caches.open(VERSION);
  const net = fetch(req).then(r => {
    if (r.status === 200) c.put(req, r.clone()).catch(() => {});
    return r;
  });
  net.catch(() => {});
  const saved = async () => (await c.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? c.match('./') : undefined);
  const slow = new Promise(r => setTimeout(r, 3000)).then(saved);
  try { return (await Promise.race([net, slow])) || await net; }
  catch (err) { const s = await saved(); if (s) return s; throw err; }
}

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || req.headers.has('range')) return;
  if (url.origin === location.origin) {
    e.respondWith(/\/(audio\/tw|img\/(pic|own))\//.test(url.pathname) ? cacheFirst(AUDIO, req) : freshFirst(req));
  } else if (MEDIA_HOSTS.includes(url.hostname) && req.mode !== 'navigate') {
    e.respondWith(cacheFirst(MEDIA, req));
  }
});
