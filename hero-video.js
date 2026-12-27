/* Imobri hero v65: vídeo em loop sem som automático, botão para ouvir,
   pausa fora da tela e busca sempre abaixo do vídeo. */
(function () {
  var video = document.querySelector('.heroVideo');
  var botao = document.getElementById('heroSound');
  if (!video) return;
  var reduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduzido) { video.removeAttribute('autoplay'); video.pause(); if (botao) botao.hidden = true; }
  else { video.muted = true; var p = video.play(); if (p && p.catch) p.catch(function () {}); }
  if (botao) botao.addEventListener('click', function () {
    video.muted = !video.muted;
    if (!video.muted) { var q = video.play(); if (q && q.catch) q.catch(function () {}); }
    botao.textContent = video.muted ? 'Ouvir o vídeo' : 'Silenciar';
    botao.setAttribute('aria-pressed', String(!video.muted));
  });
  if ('IntersectionObserver' in window && !reduzido) {
    new IntersectionObserver(function (entradas) {
      entradas.forEach(function (e) {
        if (e.isIntersecting) { var r = video.play(); if (r && r.catch) r.catch(function () {}); }
        else video.pause();
      });
    }, { threshold: 0.15 }).observe(video);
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
