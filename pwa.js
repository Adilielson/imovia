// Imobri PWA: registra o service worker, aplica atualização sem loop e
// oferece instalar sem insistir. Atalho já instalado pega a versão nova
// ao abrir com internet, sem apagar e baixar de novo.
(function () {
  'use strict';
  var RELOAD_KEY = 'imobriPwaReloadedFor';
  var INSTALL_KEY = 'imobriPwaInstallDismissed';
  var formDirty = false;

  document.addEventListener('input', function (e) {
    if (e.target && e.target.closest && e.target.closest('form')) formDirty = true;
  }, true);
  document.addEventListener('submit', function () { formDirty = false; }, true);

  function toast(text, actionLabel, onAction) {
    if (document.getElementById('imobriPwaToast')) return;
    var box = document.createElement('div');
    box.id = 'imobriPwaToast';
    box.setAttribute('role', 'status');
    box.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:9999;display:flex;gap:10px;align-items:center;justify-content:space-between;padding:12px 14px;border-radius:18px;background:rgba(0,60,45,.82);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border:1px solid rgba(255,255,255,.35);color:#fff;font:600 14px Manrope,system-ui,sans-serif;box-shadow:0 18px 44px rgba(0,44,34,.35)';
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

  // Instalar: só quando o navegador permite, dispensa lembrada na sessão.
  var deferredInstall = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredInstall = e;
    try { if (sessionStorage.getItem(INSTALL_KEY) === '1') return; } catch (err) {}
    if (window.matchMedia('(display-mode: standalone)').matches) return;
    setTimeout(function () {
      toast('Instale o Imobri no celular para abrir como aplicativo.', 'Instalar', function () {
        if (!deferredInstall) return;
        deferredInstall.prompt();
        deferredInstall.userChoice.then(function () { deferredInstall = null; });
      });
      var box = document.getElementById('imobriPwaToast');
      if (box) box.lastChild.addEventListener('click', function () {
        try { sessionStorage.setItem(INSTALL_KEY, '1'); } catch (err) {}
      });
    }, 2500);
  });

  if (!('serviceWorker' in navigator)) return;

  var hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (!hadController) { hadController = true; return; } // primeira instalação, sem recarregar
    var version = 'v35';
    try {
      if (sessionStorage.getItem(RELOAD_KEY) === version) return; // uma vez só, sem loop
      sessionStorage.setItem(RELOAD_KEY, version);
    } catch (err) {}
    if (formDirty) {
      toast('Nova versão do Imobri pronta. Atualize quando terminar de preencher.', 'Atualizar agora', function () {
        formDirty = false; location.reload();
      });
      return;
    }
    location.reload();
  });

  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/sw.js').then(function (reg) {
      reg.update().catch(function () {});
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') reg.update().catch(function () {});
      });
    }).catch(function () {});
  });
})();
