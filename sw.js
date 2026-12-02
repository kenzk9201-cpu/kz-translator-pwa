/**
 * sw.js - KZ翻譯 PWA Service Worker
 * 負責靜態核心資源的離線快取、版本自動清理與網路容錯回退。
 */

const CACHE_NAME = 'kz-translator-pwa-v1.0.2';
const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './morpheme-engine.js',
  './tts-engine.js',
  './translator-service.js',
  './app.js',
  './manifest.webmanifest',
  './icons/icon.svg',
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

// 啟用階段：移除過期快取版本並立即接管所有開啟分頁
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// 攔截請求：同源靜態檔採 Stale-While-Revalidate，外部翻譯 API 直接走網路不攔截
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // 僅快取同源應用程式資源，避免快取外部翻譯端點或 API 金鑰請求
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
