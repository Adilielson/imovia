/* Barra rapida glass do painel mobile do Imobri.
   So aparece ate 900px e so para equipe liberada pelo administrador.
   Cliente nunca ve. No computador nada muda. */
(function () {
  'use strict';
  if (document.querySelector('.painelGlass')) return;
  var auth = window.ImoviaAuth;
  if (!auth || !auth.liberado || !auth.liberado()) return;
  var user = auth.user ? auth.user() : null;
  var role = (user && user.role) || '';
  var ehAdmin = role === 'administrador';

  var pagina = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  if (!pagina) pagina = 'index.html';
  var hash = (location.hash || '').replace('#', '');

  function ativo(chave) {
    if (chave === 'inicio') return pagina === 'index.html' && hash !== 'cadastros';
    if (chave === 'imoveis') return pagina === 'meus-imoveis.html';
    if (chave === 'novo') return pagina === 'cadastro.html';
    if (chave === 'avaliacoes') return pagina === 'avaliacoes.html';
    if (chave === 'mais') return ['alugueis.html', 'usuarios.html', 'perfil.html'].indexOf(pagina) >= 0 || (pagina === 'index.html' && hash === 'cadastros');
    return false;
  }

  var icones = {
    inicio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/></svg>',
    imoveis: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 21v-6h6v6"/><path d="M8 7h2M14 7h2M8 11h2M14 11h2"/></svg>',
    novo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    avaliacoes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/><path d="M8.5 11h5M11 8.5v5"/></svg>',
    mais: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>'
  };

  var css = [
    '.painelGlass{display:none}',
    '@media (max-width:900px){',
    'body{padding-bottom:calc(104px + env(safe-area-inset-bottom))!important}',
    '.vozMascot{bottom:calc(108px + env(safe-area-inset-bottom))!important}',
    '.painelGlass{display:flex;position:fixed;left:12px;right:12px;bottom:calc(10px + env(safe-area-inset-bottom));z-index:95;align-items:stretch;gap:2px;padding:8px;border-radius:26px;background:rgba(255,255,255,.72);-webkit-backdrop-filter:blur(18px) saturate(1.4);backdrop-filter:blur(18px) saturate(1.4);border:1px solid rgba(255,255,255,.85);box-shadow:0 18px 44px rgba(0,44,34,.28),inset 0 1px 0 rgba(255,255,255,.9);font-family:Manrope,system-ui,sans-serif}',
    '.painelGlass a,.painelGlass button{flex:1 1 0;min-height:56px;min-width:48px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;border:0;background:transparent;border-radius:19px;color:#005540;text-decoration:none;font:700 11px/1.1 Manrope,system-ui,sans-serif;cursor:pointer;padding:6px 2px;-webkit-tap-highlight-color:transparent}',
    '.painelGlass svg{width:23px;height:23px;flex:0 0 auto}',
    '.painelGlass a.ativo,.painelGlass button.ativo{background:rgba(0,85,64,.1);color:#003a2c;box-shadow:inset 0 0 0 1px rgba(163,214,0,.65)}',
    '.painelGlass a.ativo svg,.painelGlass button.ativo svg{color:#005540}',
    '.painelGlass a.ativo span::after,.painelGlass button.ativo span::after{content:"";display:block;width:16px;height:3px;border-radius:99px;background:#A3D600;margin:3px auto 0}',
    '.painelGlass a.destaque{flex:0 0 64px}',
    '.painelGlass a.destaque .circulo{width:46px;height:46px;border-radius:50%;display:grid;place-items:center;background:linear-gradient(145deg,#00664d,#005540);color:#fff;box-shadow:0 10px 22px rgba(0,85,64,.42),inset 0 1px 0 rgba(255,255,255,.35);margin-top:-18px;border:3px solid rgba(255,255,255,.9)}',
    '.painelGlass a.destaque.ativo{background:transparent;box-shadow:none}',
    '.painelGlass a.destaque.ativo .circulo{background:linear-gradient(145deg,#A3D600,#7fb300);color:#003a2c}',
    '.painelGlassMenu{position:fixed;left:12px;right:12px;bottom:calc(92px + env(safe-area-inset-bottom));z-index:96;border-radius:24px;background:rgba(255,255,255,.86);-webkit-backdrop-filter:blur(20px) saturate(1.4);backdrop-filter:blur(20px) saturate(1.4);border:1px solid rgba(255,255,255,.9);box-shadow:0 22px 50px rgba(0,44,34,.3);padding:10px;font-family:Manrope,system-ui,sans-serif}',
    '.painelGlassMenu[hidden]{display:none}',
    '.painelGlassMenu a{display:flex;align-items:center;min-height:52px;padding:10px 14px;border-radius:16px;color:#005540;text-decoration:none;font:700 15px Manrope,system-ui,sans-serif}',
    '.painelGlassMenu a:active,.painelGlassMenu a.ativo{background:rgba(0,85,64,.09)}',
    '}',
    '@media (prefers-reduced-motion:no-preference){.painelGlass a,.painelGlass button{transition:background .18s ease,transform .18s ease}.painelGlass a:active,.painelGlass button:active{transform:scale(.96)}}'
  ].join('\n');
  var style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  function item(chave, href, rotulo) {
    return '<a href="' + href + '"' + (ativo(chave) ? ' class="ativo" aria-current="page"' : '') + '>' + icones[chave] + '<span>' + rotulo + '</span></a>';
  }

  var nav = document.createElement('nav');
  nav.className = 'painelGlass';
  nav.setAttribute('aria-label', 'Ações rápidas do painel');
  nav.innerHTML =
    item('inicio', 'index.html', 'Início') +
    item('imoveis', 'meus-imoveis.html', 'Imóveis') +
    '<a href="cadastro.html" class="destaque' + (ativo('novo') ? ' ativo' : '') + '"' + (ativo('novo') ? ' aria-current="page"' : '') + ' aria-label="Novo imóvel"><span class="circulo">' + icones.novo + '</span><span>Novo</span></a>' +
    item('avaliacoes', 'avaliacoes.html', 'Avaliações') +
    '<button type="button" id="painelGlassMais"' + (ativo('mais') ? ' class="ativo"' : '') + ' aria-haspopup="true" aria-expanded="false">' + icones.mais + '<span>Mais</span></button>';
  document.body.appendChild(nav);

  var menu = document.createElement('div');
  menu.className = 'painelGlassMenu';
  menu.hidden = true;
  menu.setAttribute('role', 'menu');
  var links = [
    ['Cadastros', 'index.html#cadastros', pagina === 'index.html' && hash === 'cadastros'],
    ['Aluguéis', 'alugueis.html', pagina === 'alugueis.html']
  ];
  if (ehAdmin) links.push(['Usuários', 'usuarios.html', pagina === 'usuarios.html']);
  links.push(['Perfil', 'perfil.html', pagina === 'perfil.html']);
  links.push(['Ver vitrine', 'portal.html', false]);
  menu.innerHTML = links.map(function (l) {
    return '<a role="menuitem" href="' + l[1] + '"' + (l[2] ? ' class="ativo" aria-current="page"' : '') + '>' + l[0] + '</a>';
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

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { ativo: ativo };
  }
})();
