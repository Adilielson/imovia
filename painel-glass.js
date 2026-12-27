/* Dock glass do painel mobile do Imobri, no formato do dock do iPhone:
   capsula flutuante de vidro com icones grandes em quadrado arredondado
   estilo app e selo vermelho so quando ha pendencia real conhecida.
   So aparece ate 900px, so dentro do painel logado da equipe liberada
   (administrador, corretor, secretaria e financeiro, conforme permissoes).
   Portal publico, raiz, imovel, avaliar, anuncie gratis, login e area do
   cliente nunca tem dock, nem para administrador navegando na vitrine.
   Publico externo ve a vitrine normal, sem botoes abaixo. */
(function () {
  'use strict';
  if (document.querySelector('.painelGlass')) return;
  var auth = window.ImoviaAuth;
  if (!auth || !auth.liberado || !auth.liberado()) return;
  var user = auth.user ? auth.user() : null;
  var role = (user && user.role) || '';
  var ehAdmin = role === 'administrador';
  function pode(modulo, escrever) {
    return !auth.can || auth.can(modulo, escrever);
  }

  var pagina = (location.pathname.split('/').pop() || '').toLowerCase();
  if (pagina === 'painel') pagina = 'painel.html';
  /* Trava de lugar: dock e menu do painel, nao do portal. Mesmo que este
     arquivo seja incluido por engano numa pagina publica, ele nao monta. */
  var PAGINAS_DO_PAINEL = ['painel.html', 'meus-imoveis.html', 'cadastro.html',
    'alugueis.html', 'avaliacoes.html', 'usuarios.html', 'perfil.html', 'mensagens.html', 'visitas.html'];
  if (PAGINAS_DO_PAINEL.indexOf(pagina) < 0) return;
  var hash = (location.hash || '').replace('#', '');

  function ativo(chave) {
    if (chave === 'inicio') return pagina === 'painel.html' && hash !== 'cadastros';
    if (chave === 'imoveis') return pagina === 'meus-imoveis.html';
    if (chave === 'novo') return pagina === 'cadastro.html';
    if (chave === 'avaliacoes') return pagina === 'avaliacoes.html';
    if (chave === 'mensagens') return pagina === 'mensagens.html' || pagina === 'visitas.html';
    if (chave === 'mais') return ['alugueis.html', 'usuarios.html', 'perfil.html'].indexOf(pagina) >= 0 || (pagina === 'painel.html' && hash === 'cadastros');
    return false;
  }

  var icones = {
    inicio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-5h5v5"/></svg>',
    imoveis: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 21v-6h6v6"/><path d="M8 7h2M14 7h2M8 11h2M14 11h2"/></svg>',
    novo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    avaliacoes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/><path d="M8.5 11h5M11 8.5v5"/></svg>',
    mensagens: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5Z"/><path d="M8.5 10.5h7M8.5 13.5h4"/></svg>',
    mais: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>'
  };

  var css = [
    '.painelGlass{display:none}',
    '@media (max-width:900px){',
    'body{padding-bottom:calc(150px + env(safe-area-inset-bottom))!important}',
    '.vozMascot{bottom:calc(154px + env(safe-area-inset-bottom))!important}',
    /* Capsula flutuante: margem lateral e inferior, sem encostar nas bordas */
    '.painelGlass{display:flex;position:fixed!important;left:12px!important;right:12px!important;bottom:calc(12px + env(safe-area-inset-bottom))!important;top:auto!important;z-index:999!important;transform:translateZ(0);will-change:transform;align-items:flex-start;justify-content:space-between;gap:8px;padding:12px 12px 8px;border-radius:34px;background:rgba(233,248,241,.58);-webkit-backdrop-filter:blur(28px) saturate(1.8);backdrop-filter:blur(28px) saturate(1.8);border:1px solid rgba(255,255,255,.78);box-shadow:0 22px 50px rgba(0,44,34,.32),inset 0 1px 0 rgba(255,255,255,.95),inset 0 -1px 0 rgba(255,255,255,.35);font-family:Manrope,system-ui,sans-serif}',
    '.painelGlass a,.painelGlass button{flex:0 1 auto;min-width:44px;min-height:48px;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:4px;border:0;background:transparent;color:#003d2e;text-decoration:none;font:800 10px/1.1 Manrope,system-ui,sans-serif;letter-spacing:-.02em;cursor:pointer;padding:0;-webkit-tap-highlight-color:transparent}',
    /* Icone de app: quadrado arredondado grande, cerca de 56px */
    '.painelGlass .appIcone{position:relative;width:min(56px,calc((100vw - 76px)/6));aspect-ratio:1;border-radius:16px;display:grid;place-items:center;color:#fff;box-shadow:0 8px 18px rgba(0,44,34,.28),inset 0 1px 0 rgba(255,255,255,.45),inset 0 -8px 14px rgba(0,0,0,.14)}',
    '.painelGlass .appIcone svg{width:28px;height:28px;flex:0 0 auto;filter:drop-shadow(0 1px 1px rgba(0,0,0,.18))}',
    '.painelGlass .iconeInicio{background:linear-gradient(150deg,#00916e,#005540)}',
    '.painelGlass .iconeImoveis{background:linear-gradient(150deg,#0d8a73,#04604e)}',
    '.painelGlass .iconeNovo{background:linear-gradient(150deg,#c2ec2e,#A3D600);color:#003d2e}',
    '.painelGlass .iconeAvaliacoes{background:linear-gradient(150deg,#17a398,#08706d)}',
    '.painelGlass .iconeMensagens{background:linear-gradient(150deg,#12805c,#003d2e)}',
    '.painelGlass .iconeMais{background:linear-gradient(150deg,#4a7a6b,#24473c)}',
    '.painelGlass .rotulo{max-width:64px;white-space:nowrap;text-shadow:0 1px 0 rgba(255,255,255,.65)}',
    /* Ativo como no dock: brilho no icone e ponto indicador embaixo */
    '.painelGlass .ponto{width:5px;height:5px;border-radius:50%;background:transparent}',
    '.painelGlass a.ativo .appIcone,.painelGlass button.ativo .appIcone{transform:scale(1.07);filter:brightness(1.12) saturate(1.15);box-shadow:0 12px 24px rgba(0,44,34,.36),0 0 0 2px rgba(255,255,255,.9),0 0 0 4px rgba(163,214,0,.75),inset 0 1px 0 rgba(255,255,255,.55)}',
    '.painelGlass a.ativo .ponto,.painelGlass button.ativo .ponto{background:#005540}',
    /* Selo vermelho de contagem, so com pendencia real */
    '.painelGlass .seloContagem{position:absolute;top:-7px;right:-7px;min-width:24px;height:24px;padding:0 6px;border-radius:999px;display:grid;place-items:center;background:#ff3b30;color:#fff;border:2px solid rgba(255,255,255,.95);box-shadow:0 4px 10px rgba(180,20,10,.4);font:800 13px/1 Manrope,system-ui,sans-serif}',
    '.painelGlass .seloContagem[hidden]{display:none}',
    '.painelGlassMenu{position:fixed!important;left:12px!important;right:12px!important;bottom:calc(132px + env(safe-area-inset-bottom))!important;top:auto!important;z-index:1000!important;transform:translateZ(0);border-radius:28px;background:rgba(240,250,245,.78);-webkit-backdrop-filter:blur(28px) saturate(1.8);backdrop-filter:blur(28px) saturate(1.8);border:1px solid rgba(255,255,255,.85);box-shadow:0 22px 50px rgba(0,44,34,.3),inset 0 1px 0 rgba(255,255,255,.95);padding:10px;font-family:Manrope,system-ui,sans-serif}',
    '.painelGlassMenu[hidden]{display:none}',
    '.painelGlassMenu a{display:flex;align-items:center;justify-content:space-between;min-height:52px;padding:10px 14px;border-radius:18px;color:#005540;text-decoration:none;font:700 15px Manrope,system-ui,sans-serif}',
    '.painelGlassMenu a:active,.painelGlassMenu a.ativo{background:rgba(0,85,64,.09)}',
    '.painelGlassMenu .seloContagem{min-width:24px;height:24px;padding:0 6px;border-radius:999px;display:grid;place-items:center;background:#ff3b30;color:#fff;font:800 13px/1 Manrope,system-ui,sans-serif}',
    '.painelGlassMenu .seloContagem[hidden]{display:none}',
    '}',
    '@media (prefers-reduced-motion:no-preference){.painelGlass .appIcone{transition:transform .18s ease,filter .18s ease}.painelGlass a:active .appIcone,.painelGlass button:active .appIcone{transform:scale(.92)}}'
  ].join('\n');
  var style = document.createElement('style');
  style.id = 'painelGlassEstilo';
  style.textContent = css;
  document.head.appendChild(style);

  function iconeApp(chave) {
    var classe = { inicio: 'iconeInicio', imoveis: 'iconeImoveis', novo: 'iconeNovo', avaliacoes: 'iconeAvaliacoes', mensagens: 'iconeMensagens', mais: 'iconeMais' }[chave];
    return '<span class="appIcone ' + classe + '">' + icones[chave] +
      '<span class="seloContagem" data-selo="' + chave + '" hidden></span></span>';
  }

  function item(chave, href, rotulo) {
    return '<a href="' + href + '"' + (ativo(chave) ? ' class="ativo" aria-current="page"' : '') + '>' +
      iconeApp(chave) + '<span class="rotulo">' + rotulo + '</span><span class="ponto" aria-hidden="true"></span></a>';
  }

  var nav = document.createElement('nav');
  nav.className = 'painelGlass';
  nav.setAttribute('aria-label', 'Ações rápidas do painel');
  var itens = [item('inicio', '/painel', 'Início')];
  if (pode('cadastro_imovel')) itens.push(item('imoveis', 'meus-imoveis.html', 'Imóveis'));
  if (pode('cadastro_imovel', true)) itens.push(
    '<a href="cadastro.html" class="destaque' + (ativo('novo') ? ' ativo' : '') + '"' + (ativo('novo') ? ' aria-current="page"' : '') + ' aria-label="Novo imóvel">' +
      iconeApp('novo') + '<span class="rotulo">Novo</span><span class="ponto" aria-hidden="true"></span></a>');
  if (pode('mensagens')) itens.push(item('mensagens', 'mensagens.html', 'Mensagens'));
  if (pode('avaliacoes')) itens.push(item('avaliacoes', 'avaliacoes.html', 'Avaliações'));
  itens.push('<button type="button" id="painelGlassMais"' + (ativo('mais') ? ' class="ativo"' : '') + ' aria-haspopup="true" aria-expanded="false">' +
      iconeApp('mais') + '<span class="rotulo">Mais</span><span class="ponto" aria-hidden="true"></span></button>');
  nav.innerHTML = itens.join('');
  document.body.appendChild(nav);
  window.addEventListener('pageshow', function () { if (nav.parentNode !== document.body) document.body.appendChild(nav); });

  var menu = document.createElement('div');
  menu.className = 'painelGlassMenu';
  menu.hidden = true;
  menu.setAttribute('role', 'menu');
  var links = [
    ['Cadastros', 'painel.html#cadastros', pagina === 'painel.html' && hash === 'cadastros', '']
  ];
  if (pode('mensagens')) links.push(['Mensagens e leads', 'mensagens.html', pagina === 'mensagens.html', 'mensagens']);
  if (pode('mensagens')) links.push(['Visitas', 'visitas.html', pagina === 'visitas.html', '']);
  if (pode('alugueis_contratos')) links.push(['Aluguéis', 'alugueis.html', pagina === 'alugueis.html', '']);
  if (ehAdmin) links.push(['Usuários', 'usuarios.html', pagina === 'usuarios.html', 'usuarios']);
  if (pode('perfil_corretor')) links.push(['Perfil', 'perfil.html', pagina === 'perfil.html', '']);
  links.push(['Ver vitrine', '/', false, '']);
  links.push(['Sair', '#sair', false, '']);
  menu.innerHTML = links.map(function (l) {
    return '<a role="menuitem" href="' + l[1] + '"' + (l[2] ? ' class="ativo" aria-current="page"' : '') + '><span>' + l[0] + '</span>' +
      (l[3] ? '<span class="seloContagem" data-selo="' + l[3] + '" hidden></span>' : '') + '</a>';
  }).join('');
  document.body.appendChild(menu);

  var btn = nav.querySelector('#painelGlassMais');
  btn.addEventListener('click', function () {
    var abrir = menu.hidden;
    menu.hidden = !abrir;
    btn.setAttribute('aria-expanded', abrir ? 'true' : 'false');
  });
  document.addEventListener('click', function (ev) {
    if (!menu.hidden && !menu.contains(ev.target) && !btn.contains(ev.target)) {
      menu.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    }
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && !menu.hidden) {
      menu.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
      btn.focus();
    }
  });

  /* Selos: numero so de pendencia real vinda da API. Sem dado, sem selo.
     Avaliacoes novas sao as com status novo. No Mais do administrador,
     clientes aguardando liberacao e proprietarios captados ainda novos.
     So busca no celular, onde o dock aparece, e so com permissao do modulo,
     para nunca disparar acesso negado nem inventar contagem. */
  function mostrarSelo(chave, total, descricao) {
    document.querySelectorAll('[data-selo="' + chave + '"]').forEach(function (selo) {
      if (!total || total < 1) { selo.hidden = true; selo.textContent = ''; return; }
      selo.textContent = total > 99 ? '99+' : String(total);
      selo.hidden = false;
      selo.setAttribute('aria-label', total + ' ' + descricao);
      var dono = selo.closest('a,button');
      if (dono && !dono.getAttribute('aria-label')) {
        var rotulo = dono.querySelector('.rotulo');
        dono.setAttribute('aria-label', (rotulo ? rotulo.textContent : chave) + ', ' + total + ' ' + descricao);
      }
    });
  }

  function contar(lista, pendente) {
    return Array.isArray(lista) ? lista.filter(pendente).length : 0;
  }

  function carregarSelos() {
    if (!window.matchMedia || !window.matchMedia('(max-width:900px)').matches) return;
    if (auth.can && auth.can('mensagens')) {
      auth.fetch('/mensagens/badge').then(function (r) {
        return r.ok ? r.json() : null;
      }).then(function (d) {
        if (!d) return;
        mostrarSelo('mensagens', Number(d.total || 0), 'mensagens não lidas ou pendentes de envio');
      }).catch(function () { /* sem dado, sem selo */ });
    }
    if (auth.can && auth.can('avaliacoes')) {
      auth.fetch('/admin/valuations').then(function (r) {
        return r.ok ? r.json() : null;
      }).then(function (d) {
        if (!d) return;
        mostrarSelo('avaliacoes', contar(d.valuations, function (v) { return v && v.status === 'novo'; }), 'avaliações novas aguardando contato');
      }).catch(function () { /* sem dado, sem selo */ });
    }
    if (ehAdmin) {
      Promise.all([
        auth.fetch('/admin/users').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
        auth.fetch('/admin/client-activity').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
      ]).then(function (res) {
        var aguardando = res[0] ? contar(res[0].users, function (u) { return u && (u.role === 'cliente' || u.role === 'pendente'); }) : 0;
        var proprietarios = res[1] ? contar(res[1].owner_leads, function (l) { return l && (!l.status || l.status === 'novo'); }) : 0;
        if (res[0]) mostrarSelo('usuarios', aguardando, 'aguardando liberação');
        if (res[0] || res[1]) mostrarSelo('mais', aguardando + proprietarios, 'pendências aguardando você');
      });
    }
  }
  /* Sair da conta remove o dock na hora, sem esperar recarregar: o auth
     avisa no clear/logout e outra aba avisa pelo storage. */
  function removerDock() {
    nav.remove();
    menu.remove();
    var st = document.getElementById('painelGlassEstilo');
    if (st) st.remove();
  }
  window.addEventListener('imobri:sessao-encerrada', removerDock);
  window.addEventListener('storage', function (ev) {
    if (ev.key && ev.key.indexOf('imobri.session') === 0 && !ev.newValue) removerDock();
    if (ev.key && ev.key.indexOf('imobri.user') === 0 && !ev.newValue) removerDock();
  });
  var linkSair = menu.querySelector('a[href="#sair"]');
  if (linkSair) linkSair.addEventListener('click', function (ev) {
    ev.preventDefault();
    removerDock();
    if (auth.logout) auth.logout();
  });

  carregarSelos();

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { ativo: ativo, contar: contar };
  }
})();
