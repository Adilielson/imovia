// Imobri PWA v56: registra o service worker, aplica atualização sem loop e,
// na primeira visita, convida a adicionar o Imobri à tela inicial do celular
// ou à área de trabalho do computador. Quem fecha não é incomodado por
// 14 dias e pode instalar depois pelo link no rodapé.
(function () {
  'use strict';
  // Guarda de loop por tempo, nunca por versão fixa: a versão fixa antiga
  // (v44) fazia o atalho do iPhone ignorar toda atualização seguinte na
  // mesma sessão, que no iPhone dura dias só minimizando o aplicativo.
  var RELOAD_KEY = 'imobriPwaReloadedAt';
  var DISMISS_KEY = 'imobriPwaInstallDismissedAt';
  var INSTALLED_KEY = 'imobriPwaInstalled';
  var DISMISS_DAYS = 14;
  var formDirty = false;
  var deferredInstall = null;

  document.addEventListener('input', function (e) {
    if (e.target && e.target.closest && e.target.closest('form')) formDirty = true;
  }, true);
  document.addEventListener('submit', function () { formDirty = false; }, true);

  function store(key, value) { try { localStorage.setItem(key, value); } catch (err) {} }
  function read(key) { try { return localStorage.getItem(key); } catch (err) { return null; } }
  function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches ||
      window.navigator.standalone === true;
  }
  function isIOS() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }
  function dismissedRecently() {
    var at = Number(read(DISMISS_KEY) || 0);
    return at && (Date.now() - at) < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  }

  function toast(text, actionLabel, onAction) {
    if (document.getElementById('imobriPwaToast')) return;
    var box = document.createElement('div');
    box.id = 'imobriPwaToast';
    box.setAttribute('role', 'status');
    box.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:9999;display:flex;gap:10px;align-items:center;justify-content:space-between;padding:12px 14px;border-radius:18px;background:rgba(0,60,45,.88);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border:1px solid rgba(255,255,255,.35);color:#fff;font:600 14px Manrope,system-ui,sans-serif;box-shadow:0 18px 44px rgba(0,44,34,.35)';
    var msg = document.createElement('span'); msg.textContent = text; box.appendChild(msg);
    var btn = document.createElement('button');
    btn.type = 'button'; btn.textContent = actionLabel;
    btn.style.cssText = 'flex:0 0 auto;border:0;border-radius:999px;padding:9px 16px;background:#A3D600;color:#003c2d;font:800 14px Manrope,system-ui,sans-serif;cursor:pointer';
    btn.addEventListener('click', function () { box.remove(); onAction(); });
    box.appendChild(btn);
    var close = document.createElement('button');
    close.type = 'button'; close.textContent = '×'; close.setAttribute('aria-label', 'Fechar aviso');
    close.style.cssText = 'flex:0 0 auto;border:0;background:transparent;color:#fff;font-size:20px;cursor:pointer;padding:4px 6px';
    close.addEventListener('click', function () { box.remove(); });
    box.appendChild(close);
    document.body.appendChild(box);
  }

  function installCard(manual) {
    if (isStandalone() || read(INSTALLED_KEY) === '1') return;
    if (!manual && dismissedRecently()) return;
    if (document.getElementById('imobriInstallCard')) return;
    var ios = isIOS();
    var card = document.createElement('section');
    card.id = 'imobriInstallCard';
    card.setAttribute('aria-label', 'Adicionar o Imobri à tela inicial');
    card.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:9998;max-width:430px;margin:0 auto;padding:16px;border-radius:24px;background:rgba(0,60,45,.92);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);border:1px solid rgba(255,255,255,.35);color:#fff;font-family:Manrope,system-ui,sans-serif;box-shadow:0 22px 50px rgba(0,44,34,.4)';
    if (window.innerWidth > 720) { card.style.left = '20px'; card.style.right = 'auto'; card.style.margin = '0'; }
    var row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:12px;align-items:flex-start';
    var icon = document.createElement('img');
    icon.src = '/assets/apple-touch-icon.png'; icon.alt = 'Ícone do Imobri';
    icon.width = 52; icon.height = 52;
    icon.style.cssText = 'border-radius:14px;flex:0 0 auto;background:#005540';
    row.appendChild(icon);
    var texts = document.createElement('div');
    texts.style.cssText = 'flex:1;min-width:0';
    var title = document.createElement('strong');
    title.textContent = ios ? 'Tenha o Imobri na tela inicial' : 'Baixe o Imobri para a área de trabalho';
    title.style.cssText = 'display:block;font-size:16px;line-height:1.25';
    texts.appendChild(title);
    var sub = document.createElement('span');
    sub.textContent = 'Abre como aplicativo, direto nos imóveis, sem procurar o site de novo.';
    sub.style.cssText = 'display:block;margin-top:4px;font-size:13px;line-height:1.4;color:rgba(255,255,255,.85)';
    texts.appendChild(sub);
    row.appendChild(texts);
    function dismiss() { store(DISMISS_KEY, String(Date.now())); card.remove(); }
    var close = document.createElement('button');
    close.type = 'button'; close.textContent = '×'; close.setAttribute('aria-label', 'Agora não');
    close.style.cssText = 'flex:0 0 auto;border:0;background:rgba(255,255,255,.14);color:#fff;font-size:18px;line-height:1;width:44px;height:44px;border-radius:999px;cursor:pointer';
    close.addEventListener('click', dismiss);
    row.appendChild(close);
    card.appendChild(row);
    var actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:10px;align-items:center;margin-top:14px';
    if (ios) {
      var steps = document.createElement('div');
      steps.style.cssText = 'flex:1;font-size:13px;line-height:1.5;background:rgba(255,255,255,.12);border-radius:16px;padding:10px 12px';
      steps.innerHTML = 'Toque em <strong>Compartilhar</strong> <span aria-hidden="true" style="display:inline-block;border:1.5px solid #fff;border-radius:5px;padding:0 5px;font-weight:800">↑</span> na barra do Safari e depois em <strong>Adicionar à Tela de Início</strong>.';
      actions.appendChild(steps);
      var ok = document.createElement('button');
      ok.type = 'button'; ok.textContent = 'Entendi';
      ok.style.cssText = 'flex:0 0 auto;border:0;border-radius:999px;padding:11px 18px;background:#A3D600;color:#003c2d;font:800 14px Manrope,system-ui,sans-serif;cursor:pointer';
      ok.addEventListener('click', dismiss);
      actions.appendChild(ok);
    } else {
      var install = document.createElement('button');
      install.type = 'button'; install.textContent = 'Instalar o Imobri';
      install.style.cssText = 'flex:1;border:0;border-radius:999px;padding:12px 18px;background:#A3D600;color:#003c2d;font:800 15px Manrope,system-ui,sans-serif;cursor:pointer';
      install.addEventListener('click', function () {
        if (deferredInstall) {
          deferredInstall.prompt();
          deferredInstall.userChoice.then(function (choice) {
            if (choice && choice.outcome === 'accepted') store(INSTALLED_KEY, '1');
            else store(DISMISS_KEY, String(Date.now()));
            deferredInstall = null; card.remove();
          });
        } else {
          sub.textContent = 'Neste navegador, abra o menu ⋮ ou Compartilhar e escolha Instalar aplicativo ou Adicionar à tela inicial.';
          install.textContent = 'Entendi';
          install.onclick = dismiss;
        }
      });
      actions.appendChild(install);
      var later = document.createElement('button');
      later.type = 'button'; later.textContent = 'Agora não';
      later.style.cssText = 'flex:0 0 auto;border:1px solid rgba(255,255,255,.4);border-radius:999px;padding:11px 16px;background:transparent;color:#fff;font:700 14px Manrope,system-ui,sans-serif;cursor:pointer';
      later.addEventListener('click', dismiss);
      actions.appendChild(later);
    }
    card.appendChild(actions);
    document.body.appendChild(card);
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); deferredInstall = e;
  });
  window.addEventListener('appinstalled', function () {
    store(INSTALLED_KEY, '1');
    var card = document.getElementById('imobriInstallCard');
    if (card) card.remove();
  });

  function manualLink() {
    if (isStandalone()) return;
    var host = document.querySelector('.footerBase') || document.querySelector('footer');
    if (!host || document.getElementById('imobriInstallLink')) return;
    var link = document.createElement('button');
    link.id = 'imobriInstallLink'; link.type = 'button';
    link.textContent = 'Adicionar o Imobri à tela inicial';
    link.style.cssText = 'border:0;background:none;padding:0;color:inherit;font:inherit;font-weight:800;text-decoration:underline;cursor:pointer';
    link.addEventListener('click', function () { installCard(true); });
    var p = document.createElement('p'); p.appendChild(link); host.appendChild(p);
  }
  window.ImobriInstalar = function () { installCard(true); };

  function firstVisit() {
    manualLink();
    if (isStandalone()) { store(INSTALLED_KEY, '1'); return; }
    var shown=false;
    function maybe(){ if(shown) return; if(window.scrollY>700){ shown=true; installCard(false); window.removeEventListener('scroll',maybe);} }
    window.addEventListener('scroll',maybe,{passive:true});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', firstVisit);
  else firstVisit();

  if (!('serviceWorker' in navigator)) return;
  var hadController = !!navigator.serviceWorker.controller;
  function applyUpdate() {
    try {
      var last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
      if (Date.now() - last < 15000) return;
      sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    } catch (err) {}
    if (formDirty) {
      toast('Nova versão do Imobri pronta. Atualize quando terminar de preencher.', 'Atualizar agora', function () {
        formDirty = false; location.reload();
      });
      return;
    }
    location.reload();
  }
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (!hadController) { hadController = true; return; }
    applyUpdate();
  });
  navigator.serviceWorker.addEventListener('message', function (event) {
    if (event.data && event.data.type === 'IMOBRI_ATUALIZADO' && hadController) applyUpdate();
  });
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(function (reg) {
      function check() {
        reg.update().then(function () {
          if (reg.waiting) reg.waiting.postMessage('SKIP_WAITING');
        }).catch(function () {});
      }
      check();
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') check();
      });
      window.addEventListener('pageshow', check);
      window.addEventListener('focus', check);
      setInterval(check, 15 * 60 * 1000);
    }).catch(function () {});
  });
})();
