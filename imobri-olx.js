/* Imobri · padrão de aplicativo, fundo claro desde 26/12/2026 21:50.
   Menu inferior público no celular, bloco de categorias e faixas na home
   ligado aos filtros reais, e coração de favorito nos cartões.
   O dock do painel continua só logado, em painel-glass.js. */
(function () {
  'use strict';
  var pagina = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  if (!pagina) pagina = 'index.html';
  var PAGINAS_PUBLICAS = ['index.html', 'portal.html', 'imovel.html',
    'anuncie-gratis.html', 'cliente.html', 'login.html'];
  var ehPublica = PAGINAS_PUBLICAS.indexOf(pagina) >= 0 ||
    location.pathname.indexOf('/imoveis/') === 0 ||
    /^\/[a-z0-9-]+-em-[a-z0-9-]+$/.test(location.pathname);

  function logado() {
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf('imobri.session') === 0 && localStorage.getItem(k)) return true;
      }
    } catch (e) { /* sem armazenamento, trata como visitante */ }
    return false;
  }

  var ICONES = {
    inicio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/></svg>',
    explorar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>',
    anunciar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></svg>',
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5Z"/><path d="M8.5 10.5h7M8.5 13.5h4"/></svg>',
    conta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-3.6 4.5-5.4 8-5.4s6.5 1.8 8 5.4"/></svg>',
    local: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z"/><circle cx="12" cy="10" r="2.6"/></svg>',
    chave: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="15" r="4.5"/><path d="m11.2 11.8 8.3-8.3M17 6l3 3M14.5 8.5l2.5 2.5"/></svg>',
    casa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-6h5v6"/></svg>',
    predio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M9 21v-4h6v4M9 7h2M13 7h2M9 11h2M13 11h2"/></svg>',
    terreno: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 20 9 8l4 6 3-4 5 10Z"/><circle cx="18" cy="5" r="2"/></svg>',
    loja: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10v10h16V10"/><path d="M3 6.5 5 3h14l2 3.5a3.2 3.2 0 0 1-6.4 0 3.2 3.2 0 0 1-5.2 0A3.2 3.2 0 0 1 3 6.5Z"/><path d="M9.5 20v-5h5v5"/></svg>',
    kitnet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M9 21v-5h6v5M8 7h3M13 7h3M8 11h3M13 11h3"/></svg>',
    coracao: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.5S4 15.4 4 9.6A4.6 4.6 0 0 1 12 6a4.6 4.6 0 0 1 8 3.6c0 5.8-8 10.9-8 10.9Z"/></svg>'
  };


  /* Ícones 3D das categorias: isométricos, sólidos preenchidos,
     quatro tons por face, mesmo ângulo e tamanho, cores Imobri.
     SVG leve inline, sem imagem pesada na home. */
  function cat3d(id, corpo) {
    return '<svg class="cat3d" viewBox="0 0 48 48" aria-hidden="true">' +
      '<defs><linearGradient id="g' + id + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#0d8a66"/><stop offset="1" stop-color="#005540"/></linearGradient>' +
      '<linearGradient id="l' + id + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#c4ec4d"/><stop offset="1" stop-color="#a3d600"/></linearGradient></defs>' +
      '<ellipse cx="24" cy="42" rx="15" ry="3.4" fill="#005540" opacity=".14"/>' + corpo + '</svg>';
  }
  var CAT3D = {
    todos: cat3d('t',
      '<path d="M10 36V22l9-5v19Z" fill="#f4faf5"/><path d="M19 36V17l7 4v15Z" fill="#cfe7d6"/>' +
      '<path d="M8 23 19 12l9 5.4-2 2.6-7-4-9 5Z" fill="url(#gt)"/>' +
      '<path d="M29 36V14l9 4.6V36Z" fill="url(#gt)"/><path d="M29 14l4-2.4 9 4.6-4 2.4Z" fill="#0d8a66"/>' +
      '<path d="M32.4 21h3.4v4h-3.4ZM32.4 28h3.4v4h-3.4Z" fill="url(#lt)"/>'),
    casa: cat3d('c',
      '<path d="M12 38V21l12-7v24Z" fill="#f7fbf7"/><path d="M24 38V14l12 7v17Z" fill="#cfe7d6"/>' +
      '<path d="M8 22.5 24 8l16 14.5-4 2L24 14.5 12 24.5Z" fill="url(#gc)"/>' +
      '<path d="M24 8l16 14.5-4 2L24 14.5Z" fill="#00402f"/>' +
      '<path d="M16.5 38v-9h5.4v9Z" fill="url(#lc)"/><path d="M28.5 23h5v5.4h-5Z" fill="#0d8a66"/>'),
    predio: cat3d('p',
      '<path d="M15 40V9l9-5v36Z" fill="url(#gp)"/><path d="M24 40V4l11 6v30Z" fill="#00402f"/>' +
      '<path d="M13.5 10 24 2.5 36.5 9 35 11.6 24 5.8 15 12Z" fill="url(#lp)"/>' +
      '<path d="M17.8 13h3.4v4h-3.4ZM17.8 21h3.4v4h-3.4ZM17.8 29h3.4v4h-3.4Z" fill="#eafaf0"/>' +
      '<path d="M27.5 14h3.6v4h-3.6ZM27.5 22h3.6v4h-3.6Z" fill="url(#lp)"/>'),
    kitnet: cat3d('k',
      '<path d="M9 38V23l15-7v22Z" fill="#f7fbf7"/><path d="M24 38V16l15 7v15Z" fill="#cfe7d6"/>' +
      '<path d="M7 24 24 14l17 8-2.4 3.4L24 18.6 9.4 27Z" fill="url(#gk)"/>' +
      '<path d="M13 38V28h6v10Z" fill="url(#gk)"/><path d="M28.5 26h6.4v6.4h-6.4Z" fill="#0d8a66"/>' +
      '<circle cx="17.6" cy="33.4" r="1" fill="url(#lk)"/>'),
    terreno: cat3d('e',
      '<path d="M24 41 5 31l19-10 19 10Z" fill="url(#le)"/>' +
      '<path d="M5 31l19 10v3.6L5 34.6Z" fill="#7fb08c"/><path d="M43 31 24 41v3.6l19-10Z" fill="#4c8560"/>' +
      '<path d="M24 8c4.6 0 7.6 3 7.6 7 0 5.2-7.6 12-7.6 12S16.4 20.2 16.4 15c0-4 3-7 7.6-7Z" fill="url(#ge)"/>' +
      '<circle cx="24" cy="15.2" r="3" fill="#fff"/>')
  };

  /* Menu inferior público: Início, Explorar, Anunciar, Chat, Conta. */
  if (ehPublica && !document.querySelector('.olxNav')) {
    var ativo = 'inicio';
    if (pagina === 'cadastro.html') ativo = 'anunciar';
    else if (pagina === 'mensagens.html' || pagina === 'visitas.html') ativo = 'chat';
    else if (pagina === 'login.html' || pagina === 'cliente.html') ativo = 'conta';
    else if (pagina === 'imovel.html' || location.pathname.indexOf('/imoveis/') === 0) ativo = 'explorar';
    else if (location.hash === '#explorar' || location.hash === '#imoveis') ativo = 'explorar';
    var itens = [
      ['inicio', '/', 'Início'],
      ['explorar', '/#imoveis', 'Explorar'],
      ['anunciar', 'cadastro.html', 'Anunciar'],
      ['chat', 'mensagens.html', 'Chat'],
      ['conta', logado() ? '/painel' : 'login.html', 'Conta']
    ];
    var nav = document.createElement('nav');
    nav.className = 'olxNav';
    nav.setAttribute('aria-label', 'Navegação principal');
    nav.innerHTML = itens.map(function (it) {
      return '<a href="' + it[1] + '"' + (it[0] === ativo ? ' class="ativo" aria-current="page"' : '') +
        '>' + ICONES[it[0]] + '<span>' + it[2] + '</span></a>';
    }).join('');
    document.body.appendChild(nav);
    document.body.classList.add('temOlxNav');
  }

  /* Home: localização, chips, categorias e faixas ligados ao filtro real. */
  var form = document.getElementById('searchForm');
  var hero = document.querySelector('.hero');
  if (form && hero && !document.querySelector('.olxHome')) {
    var bloco = document.createElement('section');
    bloco.className = 'wrap olxHome';
    bloco.setAttribute('aria-label', 'Atalhos de busca');
    bloco.innerHTML =
      '<div class="olxCats" role="group" aria-label="Categorias de imóveis">' +
      '<button type="button" class="olxCat" data-olx-cat-type="" aria-pressed="true">' + CAT3D.todos + '<span>Todos</span></button>' +
      '<button type="button" class="olxCat" data-olx-cat-type="Casa" aria-pressed="false">' + CAT3D.casa + '<span>Casas</span></button>' +
      '<button type="button" class="olxCat" data-olx-cat-type="Apartamento" aria-pressed="false">' + CAT3D.predio + '<span>Apartamentos</span></button>' +
      '<button type="button" class="olxCat" data-olx-cat-type="Kitnet" aria-pressed="false">' + CAT3D.kitnet + '<span>Kitnets</span></button>' +
      '<button type="button" class="olxCat" data-olx-cat-type="Terreno" aria-pressed="false">' + CAT3D.terreno + '<span>Terrenos</span></button>' +
      '</div>';
    var heroInner = hero.querySelector('.heroInner');
    var vozHost = heroInner ? heroInner.querySelector('.vozHost') : null;
    if (heroInner && vozHost) heroInner.insertBefore(bloco, vozHost);
    else if (heroInner) heroInner.insertBefore(bloco, form);
    else hero.insertAdjacentElement('afterend', bloco);
    function aplicar() {
      form.dispatchEvent(new Event('change', { bubbles: true }));
      var alvo = document.getElementById('imoveis');
      if (alvo) alvo.scrollIntoView({ behavior: 'smooth' });
    }
    function marcarCats() {
      var tipo = form.elements.type ? form.elements.type.value : '';
      bloco.querySelectorAll('[data-olx-cat-type]').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.dataset.olxCatType === tipo));
      });
    }
    function marcarChips() {
      var atual = form.elements.purpose ? form.elements.purpose.value : '';
      bloco.querySelectorAll('[data-olx-purpose]').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.dataset.olxPurpose === atual));
      });
    }
    bloco.querySelectorAll('[data-olx-purpose]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (form.elements.purpose) form.elements.purpose.value = b.dataset.olxPurpose;
        marcarChips(); aplicar();
      });
    });
    bloco.querySelectorAll('[data-olx-cat-purpose]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (form.elements.purpose) form.elements.purpose.value = b.dataset.olxCatPurpose;
        if (form.elements.maxPrice) form.elements.maxPrice.value = '';
        marcarChips(); aplicar();
      });
    });
    bloco.querySelectorAll('[data-olx-cat-type]').forEach(function (b) {
      b.addEventListener('click', function () {
        var s = form.elements.type;
        if (s && ![].some.call(s.options, function (o) { return o.value === b.dataset.olxCatType; }))
          s.add(new Option(b.dataset.olxCatType, b.dataset.olxCatType));
        if (s) s.value = (s.value === b.dataset.olxCatType) ? '' : b.dataset.olxCatType;
        marcarCats(); aplicar();
      });
    });
    form.addEventListener('change', function () { marcarChips(); marcarCats(); });
    document.addEventListener('click', function () { setTimeout(marcarCats, 0); });
    /* Um Buscar só na home: o da barra de voz, ao lado do microfone.
       Ele aplica os filtros do cartão também; os filtros já aplicam
       na mudança. O cartão de filtros não tem botão Buscar. */
    document.addEventListener('submit', function (e) {
      if (e.target && e.target.classList && e.target.classList.contains('vozPill'))
        form.dispatchEvent(new Event('change', { bubbles: true }));
    });
    marcarCats();
  }

  /* Coração de favorito nos cartões da vitrine, guardado no aparelho. */
  var CHAVE_FAV = 'imobri.favoritos';
  function favoritos() {
    try { return JSON.parse(localStorage.getItem(CHAVE_FAV) || '[]'); } catch (e) { return []; }
  }
  function pintarCoracoes(raiz) {
    var favs = favoritos();
    (raiz || document).querySelectorAll('.publicCard .photo').forEach(function (foto) {
      if (foto.querySelector('.olxCoracao')) return;
      var cartao = foto.closest('.publicCard');
      var link = cartao ? cartao.querySelector('.cardOpen') : null;
      var id = link ? link.getAttribute('href') : '';
      if (!id) return;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'olxCoracao';
      btn.setAttribute('aria-label', 'Favoritar imóvel');
      btn.setAttribute('aria-pressed', String(favs.indexOf(id) >= 0));
      btn.innerHTML = ICONES.coracao;
      btn.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation();
        var lista = favoritos();
        var pos = lista.indexOf(id);
        if (pos >= 0) lista.splice(pos, 1); else lista.push(id);
        try { localStorage.setItem(CHAVE_FAV, JSON.stringify(lista)); } catch (e) { /* segue sem guardar */ }
        btn.setAttribute('aria-pressed', String(pos < 0));
      });
      foto.appendChild(btn);
    });
  }
  pintarCoracoes(document);
  var resultados = document.getElementById('results');
  if (resultados && window.MutationObserver) {
    new MutationObserver(function () { pintarCoracoes(resultados); })
      .observe(resultados, { childList: true });
  }

  /* Fluidez: foto fora da primeira dobra carrega preguiçosa, sem salto. */
  function fotosPreguicosas(raiz) {
    (raiz || document).querySelectorAll('.publicCard img, .imovelCard img, .similar img, .popularPhoto img')
      .forEach(function (img) {
        if (!img.hasAttribute('loading')) img.setAttribute('loading', 'lazy');
        img.setAttribute('decoding', 'async');
      });
  }
  fotosPreguicosas(document);
  if (resultados && window.MutationObserver) {
    new MutationObserver(function () { fotosPreguicosas(resultados); })
      .observe(resultados, { childList: true });
  }
})();
