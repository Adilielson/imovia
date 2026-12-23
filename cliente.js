// Area do cliente na vitrine e na pagina do imovel.
// Favoritar salva na conta. Sem login, pede login so nesse momento.
(function () {
  const API = 'https://imovia-api.adilielson.workers.dev';
  const user = () => (window.ImoviaAuth ? ImoviaAuth.user() : null);
  const ehCliente = () => { const u = user(); return !!(u && ImoviaAuth.token() && (u.role === 'cliente' || u.role === 'pendente')); };
  const pedirLogin = () => { location.href = 'login.html?voltar=' + encodeURIComponent(location.pathname + location.search); };
  async function chamar(path, options) {
    const r = await fetch(API + path, { ...(options || {}), headers: ImoviaAuth.headers((options || {}).headers) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Não foi possível concluir agora.');
    return data;
  }
  async function alternarFavorito(id, btn) {
    if (!ehCliente()) { pedirLogin(); return; }
    const on = btn.getAttribute('aria-pressed') === 'true';
    btn.disabled = true;
    try {
      await chamar('/client/favorites/' + id, { method: on ? 'DELETE' : 'POST' });
      btn.setAttribute('aria-pressed', String(!on));
      btn.textContent = !on ? '♥ Favoritado' : '♡ Favoritar';
    } catch (e) { alert(e.message); }
    btn.disabled = false;
  }
  window.ImobriCliente = { ehCliente, alternarFavorito, chamar };

  document.addEventListener('DOMContentLoaded', async () => {
    // Pagina do imovel: favorito na conta, historico, WhatsApp e visita preenchida.
    const favBtn = document.getElementById('favBtn');
    const match = location.pathname.match(/-(\d+)\/?$/) || location.search.match(/[?&]id=(\d+)/);
    const propertyId = match ? Number(match[1]) : null;
    if (favBtn && propertyId) {
      const novo = favBtn.cloneNode(true);
      favBtn.replaceWith(novo);
      novo.setAttribute('aria-pressed', 'false');
      novo.textContent = '♡ Favoritar';
      novo.addEventListener('click', () => alternarFavorito(propertyId, novo));
      if (ehCliente()) {
        chamar('/client/views', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ property_id: propertyId }) }).catch(() => {});
        chamar('/client/favorites').then((d) => {
          const on = (d.favorites || []).some((f) => Number(f.id) === propertyId);
          novo.setAttribute('aria-pressed', String(on));
          novo.textContent = on ? '♥ Favoritado' : '♡ Favoritar';
        }).catch(() => {});
        const u = user();
        const preencher = () => {
          const nome = document.getElementById('vName'), fone = document.getElementById('vPhone');
          if (nome && !nome.value) nome.value = u.name || '';
          if (fone && !fone.value) fone.value = u.phone || '';
        };
        new MutationObserver(preencher).observe(document.getElementById('content') || document.body, { childList: true, subtree: true });
        preencher();
      }
      document.addEventListener('click', (e) => {
        const a = e.target.closest && e.target.closest('a[href*="wa.me"]');
        if (a && ehCliente()) chamar('/client/conversations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ property_id: propertyId }) }).catch(() => {});
      });
    }
    // Vitrine: botao de favoritar em cada card de imovel real.
    const results = document.getElementById('results');
    if (results) {
      let favoritos = new Set();
      if (ehCliente()) {
        try { favoritos = new Set(((await chamar('/client/favorites')).favorites || []).map((f) => Number(f.id))); } catch (e) {}
      }
      const aplicar = () => {
        results.querySelectorAll('a[href]').forEach((a) => {
          const href = a.getAttribute('href') || '';
          const m = href.match(/\/imoveis\/[^?#]*-(\d+)(?:[?#]|$)/) || href.match(/[?&]id=(\d+)/);
          if (!m || a.parentElement.querySelector('.favCliente')) return;
          const id = Number(m[1]);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'favCliente';
          btn.setAttribute('aria-label', 'Favoritar imóvel');
          btn.setAttribute('aria-pressed', String(favoritos.has(id)));
          btn.textContent = favoritos.has(id) ? '♥ Favoritado' : '♡ Favoritar';
          btn.style.cssText = 'position:relative;z-index:3;margin:10px;background:rgba(255,255,255,.94);border:2px solid #005540;color:#005540;font-weight:800;border-radius:999px;padding:9px 16px;cursor:pointer;font:inherit;font-size:14px';
          btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); alternarFavorito(id, btn); });
          a.parentElement.appendChild(btn);
        });
      };
      new MutationObserver(aplicar).observe(results, { childList: true, subtree: true });
      aplicar();
    }
  });
})();
