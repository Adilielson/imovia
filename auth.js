// Sessao do Imobri. Token opaco guardado so na sessao do navegador.
const IMOVIA_API = 'https://imovia-api.adilielson.workers.dev';
const ImoviaAuth = {
  token() { return sessionStorage.getItem('imovia.session.v1') || ''; },
  user() { try { return JSON.parse(sessionStorage.getItem('imovia.user.v2') || 'null'); } catch (e) { return null; } },
  save(data) {
    sessionStorage.setItem('imovia.session.v1', data.session_token || '');
    sessionStorage.setItem('imovia.user.v2', JSON.stringify(data.user || null));
    localStorage.removeItem('imovia.user.v1');
  },
  clear() { sessionStorage.removeItem('imovia.session.v1'); sessionStorage.removeItem('imovia.user.v2'); },
  headers(extra) { const h = { ...(extra || {}) }; if (this.token()) h.Authorization = 'Bearer ' + this.token(); return h; },
  async fetch(path, options) {
    const o = options || {};
    const r = await fetch(IMOVIA_API + path, { ...o, headers: this.headers(o.headers) });
    if (r.status === 401) { this.clear(); location.href = 'login.html'; throw new Error('Sessão expirada. Entre novamente.'); }
    if (r.status === 403) { this.denied(); }
    return r;
  },
  denied() {
    let box = document.getElementById('acessoNegado');
    if (!box) {
      box = document.createElement('div'); box.id = 'acessoNegado'; box.setAttribute('role', 'alert');
      box.style.cssText = 'position:fixed;inset:auto 16px 16px 16px;z-index:99;background:#fff3f3;color:#7a1f1f;border:1px solid #e5b4b4;border-radius:12px;padding:14px 16px;font:15px system-ui';
      document.body.appendChild(box);
    }
    box.textContent = 'Acesso negado para o seu papel. Se precisar desta área, fale com o administrador.';
  },
  guard() { if (!this.token()) { location.href = 'login.html'; return false; } return true; },
  permissions() {
    const u = this.user() || {};
    if (u.permissions) return u.permissions;
    const defaults = {
      administrador: { vitrine_imoveis:'editar', cadastro_imovel:'editar', alugueis_contratos:'editar', financeiro:'editar', regua_cobranca:'editar', relatorios_inteligencia:'editar', usuarios:'editar' },
      corretor: { vitrine_imoveis:'editar', cadastro_imovel:'editar', alugueis_contratos:'editar', financeiro:'ver', regua_cobranca:'ver', relatorios_inteligencia:'ver', usuarios:'sem_acesso' },
      secretaria: { vitrine_imoveis:'ver', cadastro_imovel:'editar', alugueis_contratos:'editar', financeiro:'sem_acesso', regua_cobranca:'sem_acesso', relatorios_inteligencia:'ver', usuarios:'sem_acesso' },
      financeiro: { vitrine_imoveis:'ver', cadastro_imovel:'sem_acesso', alugueis_contratos:'ver', financeiro:'editar', regua_cobranca:'editar', relatorios_inteligencia:'ver', usuarios:'sem_acesso' }
    };
    return defaults[u.role] || {};
  },
  can(module, write) {
    const level = this.permissions()[module] || 'sem_acesso';
    return write ? level === 'editar' : level !== 'sem_acesso';
  },
  applyMenu() {
    const role = (this.user() || {}).role || '';
    document.querySelectorAll('[data-roles]').forEach((el) => {
      const allowed = el.getAttribute('data-roles').split(',').map((x) => x.trim());
      el.style.display = allowed.includes(role) ? '' : 'none';
    });
    document.querySelectorAll('[data-module]').forEach((el) => {
      el.style.display = this.can(el.getAttribute('data-module'), el.hasAttribute('data-module-write')) ? '' : 'none';
    });
    document.querySelectorAll('img[data-auth-src]').forEach(async (img) => {
      try { const r = await this.fetch(img.getAttribute('data-auth-src')); if (r.ok) img.src = URL.createObjectURL(await r.blob()); } catch (e) {}
    });
  },
  async logout() {
    try { await this.fetch('/auth/logout', { method: 'POST' }); } catch (e) {}
    this.clear(); location.href = 'login.html';
  }
};
window.ImoviaAuth = ImoviaAuth;
document.addEventListener('DOMContentLoaded', () => ImoviaAuth.applyMenu());
