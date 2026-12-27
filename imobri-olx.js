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
      '<button type="button" class="olxCat" data-olx-cat-type="Casa" aria-pressed="false">' + ICONES.casa + '<span>Casas</span></button>' +
      '<button type="button" class="olxCat" data-olx-cat-type="Apartamento" aria-pressed="false">' + ICONES.predio + '<span>Apartamentos</span></button>' +
      '<button type="button" class="olxCat" data-olx-cat-type="Kitnet" aria-pressed="false">' + ICONES.kitnet + '<span>Kitnets</span></button>' +
      '<button type="button" class="olxCat" data-olx-cat-type="Terreno" aria-pressed="false">' + ICONES.terreno + '<span>Terrenos</span></button>' +
      '</div>';
    var heroInner = hero.querySelector('.heroInner');
    var vozHost = heroInner ? heroInner.querySelector('.vozHost') : null;
    if (heroInner && vozHost) heroInner.insertBefore(bloco, vozHost);
    else if (heroInner) heroInner.insertBefore(bloco, form);
    else hero.insertAdjacentElement('afterend', bloco);
    var faixas = document.createElement('section');
    faixas.className = 'wrap olxFaixasSecao';
    faixas.setAttribute('aria-label', 'Aluguel por faixa de preço');
    faixas.innerHTML =
      '<div class="secaoCabeca"><h2 class="olxSecao">Aluguel que cabe no bolso</h2>' +
      '<button type="button" class="verTodos" data-olx-ver-todos>Ver todos</button></div>' +
      '<div class="olxFaixas">' +
      [1000, 2000, 3000, 4000].map(function (v) {
        return '<button type="button" class="olxFaixa" data-olx-max="' + v + '"><small>Até</small><strong>R$ ' +
          v.toLocaleString('pt-BR') + '</strong></button>';
      }).join('') + '</div>';
    hero.insertAdjacentElement('afterend', faixas);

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
    faixas.querySelectorAll('[data-olx-max]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (form.elements.purpose) form.elements.purpose.value = 'Locação';
        if (form.elements.maxPrice) form.elements.maxPrice.value = b.dataset.olxMax;
        marcarChips(); aplicar();
      });
    });
    form.addEventListener('change', function () { marcarChips(); marcarCats(); });
    document.addEventListener('click', function () { setTimeout(marcarCats, 0); });
    var vt = faixas.querySelector('[data-olx-ver-todos]');
    if (vt) vt.addEventListener('click', function () {
      var alvo = document.getElementById('verTodos');
      if (alvo) alvo.click();
      var sec = document.getElementById('imoveis');
      if (sec) sec.scrollIntoView({ behavior: 'smooth' });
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
