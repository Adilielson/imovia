// Imobri PWA v45: rede primeiro, cache só como reserva offline.
// Toda publicação sobe a versão do CACHE; o service worker novo assume na
// hora (skipWaiting + clients.claim) e o atalho instalado pega a versão
// nova ao abrir com internet, sem apagar e baixar de novo.
const CACHE = 'imobri-shell-v45';
const SHELL = ['.', '/', 'painel.html', 'style.css', 'forms.css', 'seed.js', 'repo.js', 'app.js', 'portal.js', 'manifest.webmanifest', 'cadastro.html', 'meus-imoveis.html', 'perfil.html', 'usuarios.html', 'login.html', 'imovel.html', 'alugueis.html', 'auth.js', 'cliente.html', 'cliente.js', 'anuncie-gratis.html', 'avaliar.html', 'avaliacoes.html', 'mensagens.html', 'mensagens.js', 'menu-mobile.js', 'painel-glass.js', 'pwa.js', 'voltar.js','infografico.js','marketplace.js', 'busca-voz.js', 'imobri-ui.css', 'imobri-olx.css', 'imobri-olx.js', 'imobri-motion.js', 'portal.css', 'favicon.svg', 'assets/imobri_horizontal_principal.svg', 'assets/imobri_app_verde.svg', 'assets/icon-192.png', 'assets/icon-512.png', 'assets/icon-maskable-512.png', 'assets/apple-touch-icon.png', 'assets/skyline.svg'];
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => Promise.allSettled(SHELL.map(u => cache.add(u))))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.endsWith('/config.js')) return;
  // Rede primeiro: página e arquivo do painel sempre frescos com internet.
  event.respondWith(
    fetch(event.request).then(response => {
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
