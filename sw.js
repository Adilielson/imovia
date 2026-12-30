// Imobri PWA v70: rede primeiro, cache só como reserva offline.
// Correção do atalho que não atualizava no iPhone: página, CSS e JS são
// buscados revalidando na rede (no-cache), sem servir cópia velha do cache
// HTTP do Safari, e o precache ignora esse cache (reload). Ao ativar, avisa
// as telas abertas para recarregarem na versão nova.
const CACHE = 'imobri-shell-v91';
const SHELL = ['.', '/', 'painel.html', 'imobri.css', 'seed.js', 'repo.js', 'app.js', 'portal.js', 'manifest.webmanifest', 'cadastro.html', 'meus-imoveis.html', 'perfil.html', 'usuarios.html', 'login.html', 'imovel.html', 'alugueis.html','fichas-locatario.html','aprovacoes-facebook.html', 'auth.js', 'cliente.html', 'cliente.js', 'anuncie-gratis.html','adilielson.html', 'mensagens.html', 'mensagens.js', 'visitas.html', 'visitas.js', 'menu-mobile.js', 'painel-glass.js', 'pwa.js', 'voltar.js','infografico.js','marketplace.js', 'busca-voz.js', 'imobri-olx.js', 'hero-video.js', 'assets/hero-poster.jpg', 'favicon.svg', 'assets/imobri_horizontal_principal.svg', 'assets/imobri_app_verde.svg', 'assets/icon-192.png', 'assets/icon-512.png', 'assets/icon-maskable-512.png', 'assets/apple-touch-icon.png', 'assets/skyline.svg'];
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => Promise.allSettled(SHELL.map(u =>
        cache.add(new Request(u, { cache: 'reload', credentials: 'same-origin' })))))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then(clients => clients.forEach(c =>
        c.postMessage({ type: 'IMOBRI_ATUALIZADO', cache: CACHE })))
  );
});
self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.endsWith('/config.js') || url.pathname.endsWith('.mp4') || url.pathname.endsWith('.webm')) return;
  // Rede primeiro, revalidando: página, CSS e JS nunca vêm de cópia velha
  // do cache HTTP. Imagem e fonte seguem o caminho normal, mais rápido.
  const fresh = event.request.mode === 'navigate' ||
    /\.(html|css|js|webmanifest)$/.test(url.pathname) || url.pathname === '/';
  const network = fresh
    ? fetch(url.href, { cache: 'no-cache', credentials: 'same-origin' })
    : fetch(event.request);
  event.respondWith(
    network.then(response => {
      if (response && response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then(cache => cache.put(event.request, copy));
      }
      return response;
    }).catch(() =>
      caches.match(event.request, { ignoreSearch: true }).then(hit =>
        hit || (event.request.mode === 'navigate'
          ? caches.match('/').then(p => p || caches.match('painel.html'))
          : Response.error()))
    )
  );
});
