/* Menu mobile do Imobri.
   No celular e no tablet estreito o menu do topo vira hamburguer com gaveta.
   Os itens sao clonados do menu atual na hora de abrir, entao item escondido
   por permissao ou papel continua fora tambem aqui. No computador nada muda. */
(function () {
  'use strict';

  var bar = document.querySelector('header.top .bar');
  if (!bar) return;
  var nav = bar.querySelector('nav');

  function visivel(el) {
    if (!el) return false;
    if (el.hidden) return false;
    var estilo = window.getComputedStyle(el);
    return estilo.display !== 'none' && estilo.visibility !== 'hidden';
  }

  function itensDoMenu() {
    var itens = [];
    if (nav) {
      nav.querySelectorAll('a').forEach(function (a) {
        if (visivel(a)) itens.push(a);
      });
    }
    /* Links de conta fora do nav, como Usuarios no painel. */
    bar.querySelectorAll('.account a').forEach(function (a) {
      if (visivel(a) && itens.indexOf(a) === -1) itens.push(a);
    });
    return itens;
  }

  /* Botao de destaque no cabecalho mobile: Anunciar, senao Entrar. */
  var ctaOrigem = null;
  if (nav) {
    ctaOrigem = nav.querySelector('a.navCta');
    if (ctaOrigem && !visivel(ctaOrigem)) ctaOrigem = null;
    if (!ctaOrigem) {
      nav.querySelectorAll('a').forEach(function (a) {
        if (!ctaOrigem && /entrar/i.test(a.textContent)) ctaOrigem = a;
      });
    }
  }
  var cta = null;
  if (ctaOrigem) {
    cta = document.createElement('a');
    cta.className = 'menuMobileCta';
    cta.href = ctaOrigem.getAttribute('href');
    cta.textContent = ctaOrigem.textContent.trim();
    bar.appendChild(cta);
  }

  var botao = document.createElement('button');
  botao.type = 'button';
  botao.className = 'menuMobileBtn';
  botao.setAttribute('aria-label', 'Abrir menu');
  botao.setAttribute('aria-expanded', 'false');
  botao.setAttribute('aria-controls', 'menuMobileGaveta');
  botao.innerHTML = '<span></span><span></span><span></span>';
  bar.appendChild(botao);

  var fundo = document.createElement('div');
  fundo.className = 'menuMobileFundo';
  fundo.hidden = true;

  var gaveta = document.createElement('aside');
  gaveta.className = 'menuMobileGaveta';
  gaveta.id = 'menuMobileGaveta';
  gaveta.setAttribute('role', 'dialog');
  gaveta.setAttribute('aria-modal', 'true');
  gaveta.setAttribute('aria-label', 'Menu');
  gaveta.hidden = true;
  gaveta.innerHTML =
    '<div class="menuMobileTopo">' +
    '<img class="brandLogo" src="assets/imobri_horizontal_principal.svg" alt="Imobri">' +
    '<button type="button" class="menuMobileFechar" aria-label="Fechar menu">&times;</button>' +
    '</div>' +
    '<nav class="menuMobileLista" aria-label="Menu"></nav>';
  document.body.appendChild(fundo);
  document.body.appendChild(gaveta);

  var fecharBtn = gaveta.querySelector('.menuMobileFechar');
  var lista = gaveta.querySelector('.menuMobileLista');
  var aberto = false;
  var rolagemAnterior = '';

  function paginaAtual(href) {
    if (!href || href.charAt(0) === '#') return false;
    var alvo = href.split('#')[0].split('?')[0];
    if (!alvo) return false;
    var atual = window.location.pathname.split('/').pop() || 'portal.html';
    return alvo.split('/').pop() === atual;
  }

  function montarLista() {
    lista.innerHTML = '';
    itensDoMenu().forEach(function (origem) {
      var a = document.createElement('a');
      a.href = origem.getAttribute('href');
      a.textContent = origem.textContent.trim();
      if (origem.classList.contains('navCta')) a.className = 'menuMobileItemCta';
      if (origem.getAttribute('aria-current') || paginaAtual(a.getAttribute('href'))) {
        a.setAttribute('aria-current', 'page');
        a.classList.add('menuMobileItemAtual');
      }
      var onclick = origem.getAttribute('onclick');
      if (onclick) a.setAttribute('onclick', onclick);
      a.addEventListener('click', function () { fechar(); });
      lista.appendChild(a);
    });
  }

  function abrir() {
    if (aberto) return;
    montarLista();
    aberto = true;
    fundo.hidden = false;
    gaveta.hidden = false;
    /* Forca o quadro inicial para a transicao acontecer. */
    void gaveta.offsetWidth;
    fundo.classList.add('menuMobileAberto');
    gaveta.classList.add('menuMobileAberto');
    botao.setAttribute('aria-expanded', 'true');
    botao.setAttribute('aria-label', 'Fechar menu');
    rolagemAnterior = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    fecharBtn.focus();
  }

  function fechar() {
    if (!aberto) return;
    aberto = false;
    fundo.classList.remove('menuMobileAberto');
    gaveta.classList.remove('menuMobileAberto');
    botao.setAttribute('aria-expanded', 'false');
    botao.setAttribute('aria-label', 'Abrir menu');
    document.documentElement.style.overflow = rolagemAnterior;
    document.body.style.overflow = '';
    window.setTimeout(function () {
      if (!aberto) { fundo.hidden = true; gaveta.hidden = true; }
    }, 280);
    botao.focus();
  }

  botao.addEventListener('click', function () { aberto ? fechar() : abrir(); });
  fecharBtn.addEventListener('click', fechar);
  fundo.addEventListener('click', fechar);
  document.addEventListener('keydown', function (e) {
    if (!aberto) return;
    if (e.key === 'Escape') { fechar(); return; }
    if (e.key === 'Tab') {
      var focaveis = gaveta.querySelectorAll('a[href],button');
      if (!focaveis.length) return;
      var primeiro = focaveis[0];
      var ultimo = focaveis[focaveis.length - 1];
      if (e.shiftKey && document.activeElement === primeiro) {
        e.preventDefault(); ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault(); primeiro.focus();
      }
    }
  });
  /* Se a tela crescer para o tamanho de computador com a gaveta aberta, fecha. */
  window.addEventListener('resize', function () {
    if (aberto && window.innerWidth > 900) fechar();
  });
})();
