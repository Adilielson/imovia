const CACHE='imobri-shell-v26';
const SHELL=['.','index.html','style.css','forms.css','mercado.css','insights.css','seed.js','repo.js','mercado.js','portais.js','insights.js','app.js','forms.js','manifest.webmanifest','cadastro.html','meus-imoveis.html','perfil.html','usuarios.html','login.html','portal.html','imovel.html','alugueis.html','auth.js','cliente.html','cliente.js','anuncie-gratis.html','avaliar.html','avaliacoes.html','menu-mobile.js','painel-glass.js','busca-voz.js','imobri-ui.css','favicon.svg','assets/imobri_horizontal_principal.svg','assets/imobri_app_verde.svg','assets/skyline.svg'];
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||url.origin!==location.origin||url.pathname.startsWith('/api/')||url.pathname.endsWith('/config.js'))return;
 event.respondWith(fetch(event.request).then(response=>{
  const copy=response.clone();
  caches.open(CACHE).then(cache=>cache.put(event.request,copy));
  return response;
 }).catch(()=>caches.match(event.request).then(hit=>hit||caches.match('index.html'))));
});
