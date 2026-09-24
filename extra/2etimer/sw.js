// Service worker: guarda a app em cache para funcionar offline.
// Ao alterar ficheiros, incremente a versão para forçar a atualização.
const CACHE = '2e-timer-v1';
// As caches são partilhadas por ORIGEM, não pelo âmbito do service worker.
// Esta app vive em /2et de um domínio que é de outra aplicação, por isso a
// limpeza abaixo tem de se limitar ao que é seu: sem este prefixo, apagava as
// caches da aplicação vizinha sempre que se actualizasse.
const CACHE_PREFIX = '2e-timer-';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/favicon-32.png',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-192.png',
  './icons/maskable-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k.startsWith(CACHE_PREFIX) && k !== CACHE).map(k => caches.delete(k)),
      ))
      .then(() => self.clients.claim())
  );
});

// Rede primeiro (para receber atualizações), cache como alternativa offline
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
