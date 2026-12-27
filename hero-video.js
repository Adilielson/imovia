/* Imobri hero v67: vídeo leve em loop, autoplay mudo reforçado,
   capa imediata, botão para ouvir, pausa fora da tela e busca
   sempre abaixo do vídeo. Sem esconder o vídeo por animações
   reduzidas do sistema, a pedido do Adilielson. */
(function () {
  var video = document.querySelector('.heroVideo');
  var botao = document.getElementById('heroSound');
  if (!video) return;
  video.muted = true;
  video.defaultMuted = true;
  video.setAttribute('muted', '');
  video.playsInline = true;
  var querSom = false;
  function tocar() {
    if (!querSom) video.muted = true;
    var p = video.play();
    if (p && p.catch) p.catch(function () {});
  }
  tocar();
  video.addEventListener('canplay', tocar);
  video.addEventListener('loadeddata', tocar);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) tocar();
  });
  /* Se o navegador segurar o autoplay, o primeiro toque ou clique
     em qualquer lugar da página destrava sem o visitante perceber. */
  ['pointerdown', 'touchstart', 'keydown'].forEach(function (ev) {
    window.addEventListener(ev, function destravar() {
      if (video.paused) tocar();
      window.removeEventListener(ev, destravar);
    }, { passive: true });
  });
  if (botao) botao.addEventListener('click', function () {
    querSom = video.muted;
    video.muted = !video.muted;
    tocar();
    botao.textContent = video.muted ? 'Ouvir o vídeo' : 'Silenciar';
    botao.setAttribute('aria-pressed', String(!video.muted));
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entradas) {
      entradas.forEach(function (e) {
        if (e.isIntersecting) tocar();
        else video.pause();
      });
    }, { threshold: 0.1 }).observe(video);
  }
  /* Categorias e busca por voz moram abaixo do vídeo, dentro da
     heroInner, mesmo se outro script ancorar no título. */
  function arrumar() {
    var inner = document.querySelector('.heroInner');
    var form = document.getElementById('searchForm');
    if (!inner || !form) return;
    ['.olxHome', '.vozHost'].forEach(function (sel) {
      var el = document.querySelector(sel);
      if (el && el.parentElement !== inner) inner.insertBefore(el, form);
    });
    var cats = inner.querySelector('.olxHome');
    var voz = inner.querySelector('.vozHost');
    if (cats && voz && cats.compareDocumentPosition(voz) & Node.DOCUMENT_POSITION_PRECEDING) {
      inner.insertBefore(cats, voz);
    }
  }
  arrumar();
  window.addEventListener('load', arrumar);
  setTimeout(arrumar, 600);
})();
