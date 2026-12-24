/* Abre a aplicação sem rede. Guarda SÓ os ficheiros da aplicação: as respostas do servidor (/api) têm dados de
 * doentes e nunca passam por aqui. A lista e a versão são preenchidas ao compilar (vite.config.ts). */
const FICHEIROS = __FICHEIROS__;
const CACHE = 'uhd-app-__VERSAO__';

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(FICHEIROS.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n.startsWith('uhd-app-') && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api')) return;
  if (e.request.mode === 'navigate') {
    // Com rede, a versão mais recente; sem resposta em 4 segundos, a que está guardada.
    e.respondWith(
      Promise.race([
        fetch(e.request).then((r) => (r.ok ? r : Promise.reject(new Error('servidor')))),
        new Promise((_, falha) => setTimeout(() => falha(new Error('demorou')), 4000)),
      ]).catch(async () => (await caches.match('/', { cacheName: CACHE })) ?? Response.error()),
    );
    return;
  }
  if (FICHEIROS.includes(url.pathname)) {
    e.respondWith(caches.match(url.pathname, { cacheName: CACHE }).then((r) => r ?? fetch(e.request)));
  }
});
