/**
 * sw.js - KZ翻譯 PWA Service Worker
 * 採用「網路優先、離線回退快取」策略，確保線上更新與 Manifest 立即生效，同時保留完整離線開啟能力。
 */

const CACHE_PREFIX = 'kz-translator-pwa-';
const CACHE_NAME = `${CACHE_PREFIX}v1.4.0`;
const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css?v=3',
  './morpheme-engine.js?v=2',
  './tts-engine.js?v=2',
  './translator-service.js?v=3',
  './app.js?v=3',
  './manifest.webmanifest?v=3',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

// 安裝階段：預先快取應用程式外殼與離線詞素分析引擎
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

// 啟用階段：移除所有過期快取版本並立即接管開啟中的分頁
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// 攔截請求：同源靜態資源採網路優先（離線自動回退快取），外部 API 直接走網路
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((networkRes) => {
        if (networkRes && networkRes.ok && networkRes.type === 'basic') {
          const copy = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return networkRes;
      })
      .catch(async () => {
        const cached = await caches.match(req, { ignoreSearch: true });
        if (cached) return cached;
        if (req.mode === 'navigate') {
          return caches.match('./index.html');
        }
        return new Response('離線狀態下無法取得此資源', {
          status: 503,
          statusText: 'Service Unavailable',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      })
  );
});
