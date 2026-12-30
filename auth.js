// Sessao e trava de acesso do Imobri.
// Regra: visitante e usuario final so veem a vitrine e chamam no WhatsApp.
// Painel e telas internas so para quem o administrador liberou com papel
// de administrador, corretor, secretaria ou financeiro. Usuario novo do
// Google nasce cliente, com area propria, e nao entra em nenhuma tela interna.
const IMOVIA_API = 'https://imovia-api.adilielson.workers.dev';
const PAPEIS_LIBERADOS = ['administrador', 'corretor', 'secretaria', 'financeiro'];
const PADRAO_MODULOS = {
  administrador: { vitrine_imoveis:'editar', cadastro_imovel:'editar', alugueis_contratos:'editar', financeiro:'editar', regua_cobranca:'editar', relatorios_inteligencia:'editar', usuarios:'editar', avaliacoes:'editar', mensagens:'editar', excluir_registros:'editar', administracao_geral:'editar' },
  corretor: { vitrine_imoveis:'editar', cadastro_imovel:'editar', alugueis_contratos:'editar', financeiro:'ver', regua_cobranca:'ver', relatorios_inteligencia:'ver', usuarios:'sem_acesso', avaliacoes:'editar', mensagens:'editar', excluir_registros:'editar', administracao_geral:'sem_acesso' },
  // Secretario responde mensagens de todos os imoveis. Excluir e
  // administracao geral so se o administrador marcar. Usuarios e
  // senhas continuam so do administrador geral.
  secretaria: { vitrine_imoveis:'editar', cadastro_imovel:'editar', alugueis_contratos:'editar', financeiro:'sem_acesso', regua_cobranca:'sem_acesso', relatorios_inteligencia:'ver', usuarios:'sem_acesso', avaliacoes:'editar', mensagens:'editar', excluir_registros:'sem_acesso', administracao_geral:'sem_acesso' },
  financeiro: { vitrine_imoveis:'ver', cadastro_imovel:'sem_acesso', alugueis_contratos:'ver', financeiro:'editar', regua_cobranca:'editar', relatorios_inteligencia:'ver', usuarios:'sem_acesso', avaliacoes:'sem_acesso', mensagens:'sem_acesso', excluir_registros:'sem_acesso', administracao_geral:'sem_acesso' }
};
function permissoesDoUsuario(u) {
  if (!u || !PAPEIS_LIBERADOS.includes(u.role)) {
    return { vitrine_imoveis:'sem_acesso', cadastro_imovel:'sem_acesso', alugueis_contratos:'sem_acesso', financeiro:'sem_acesso', regua_cobranca:'sem_acesso', relatorios_inteligencia:'sem_acesso', usuarios:'sem_acesso', avaliacoes:'sem_acesso', mensagens:'sem_acesso', excluir_registros:'sem_acesso', administracao_geral:'sem_acesso' };
  }
  if (u.permissions) return u.permissions;
  return PADRAO_MODULOS[u.role] || {};
}
function podeAcessar(u, modulo, escrever) {
  if (!u || !PAPEIS_LIBERADOS.includes(u.role)) return false;
  if (!modulo) return true;
  if (modulo === 'usuarios') return u.role === 'administrador';
  if (modulo === 'perfil_corretor') return u.role === 'administrador' || u.role === 'corretor';
  const nivel = permissoesDoUsuario(u)[modulo] || 'sem_acesso';
  return escrever ? nivel === 'editar' : nivel !== 'sem_acesso';
}
// Para onde cada endereco interno leva e o que ele exige.
const ENDERECOS_INTERNOS = [
  { arquivo: 'painel.html', modulo: null },
  { arquivo: 'painel', modulo: null },
  { arquivo: 'alugueis.html', modulo: 'alugueis_contratos' },
  { arquivo: 'usuarios.html', modulo: 'usuarios' },
  { arquivo: 'perfil.html', modulo: 'perfil_corretor' },
  { arquivo: 'meus-imoveis.html', modulo: 'cadastro_imovel' },
  { arquivo: 'mensagens.html', modulo: 'mensagens' },
  { arquivo: 'visitas.html', modulo: 'mensagens' },
  { arquivo: 'avaliacoes.html', modulo: 'avaliacoes' },
  { arquivo: 'cadastro.html', modulo: 'cadastro_imovel', escrever: true },
  { arquivo: 'aprovacoes-facebook.html', modulo: null }
];
// Sessao persistente no aparelho: localStorage sobrevive ao fechar o
// navegador e o app instalado. sessionStorage morria junto com a aba,
// que era a causa de nao ficar logado. A sessao antiga da aba e migrada
// uma vez, para ninguem precisar entrar de novo na atualizacao.
const CHAVE_SESSAO = 'imobri.session.v2';
const CHAVE_USUARIO = 'imobri.user.v3';
const CHAVE_VENCIMENTO = 'imobri.session.expires.v2';
// Espelho em cookie de primeira parte (30 dias): se o iOS limpar o
// localStorage do atalho, o token volta do cookie e a sessao se refaz
// sem pedir Google de novo. Mesmo nivel de exposicao do localStorage.
const COOKIE_SESSAO = 'imobri_session';
function gravarCookieSessao(token, expiresAt) {
  try {
    const maxAge = expiresAt ? Math.max(0, Math.floor((new Date(expiresAt) - Date.now()) / 1000)) : 30 * 86400;
    document.cookie = COOKIE_SESSAO + '=' + encodeURIComponent(token) + '; Path=/; Max-Age=' + maxAge + '; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
  } catch (e) {}
}
function lerCookieSessao() {
  try {
    const m = document.cookie.match(new RegExp('(?:^|; )' + COOKIE_SESSAO + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : '';
  } catch (e) { return ''; }
}
function apagarCookieSessao() {
  try { document.cookie = COOKIE_SESSAO + '=; Path=/; Max-Age=0; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : ''); } catch (e) {}
}
function guardarSessao(token, user, expiresAt) {
  try {
    if (token) { localStorage.setItem(CHAVE_SESSAO, token); gravarCookieSessao(token, expiresAt); }
    if (user) localStorage.setItem(CHAVE_USUARIO, JSON.stringify(user));
    if (expiresAt) localStorage.setItem(CHAVE_VENCIMENTO, expiresAt);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } catch (e) {}
}
// So derruba a sessao quando o servidor confirma que ela acabou
// (vencida, revogada ou inexistente). Erro de rede, 5xx ou resposta
// estranha mantem a sessao guardada.
function sessaoAcabou(status, data) {
  return status === 401 && data && /^session_(expired|revoked|invalid)$/.test(data.code || '');
}
function migrarSessaoAntiga() {
  try {
    if (!localStorage.getItem(CHAVE_SESSAO)) {
      const antiga = sessionStorage.getItem('imovia.session.v1');
      const usuarioAntigo = sessionStorage.getItem('imovia.user.v2');
      if (antiga) {
        localStorage.setItem(CHAVE_SESSAO, antiga);
        if (usuarioAntigo) localStorage.setItem(CHAVE_USUARIO, usuarioAntigo);
      }
    }
    sessionStorage.removeItem('imovia.session.v1');
    sessionStorage.removeItem('imovia.user.v2');
  } catch (e) {}
}
migrarSessaoAntiga();
const ImoviaAuth = {
  token() {
    try {
      const t = localStorage.getItem(CHAVE_SESSAO);
      if (t) return t;
      const doCookie = lerCookieSessao();
      if (doCookie) localStorage.setItem(CHAVE_SESSAO, doCookie);
      return doCookie || '';
    } catch (e) { return lerCookieSessao(); }
  },
  user() { try { return JSON.parse(localStorage.getItem(CHAVE_USUARIO) || 'null'); } catch (e) { return null; } },
  expiresAt() { try { return localStorage.getItem(CHAVE_VENCIMENTO) || ''; } catch (e) { return ''; } },
  destino() { return this.liberado() ? '/painel' : (this.cliente() ? 'cliente.html' : '/'); },
  save(data) {
    guardarSessao(data.session_token || '', data.user || null, data.expires_at || '');
    try { localStorage.removeItem('imovia.user.v1'); } catch (e) {}
  },
  saveUser(user, expiresAt) { guardarSessao('', user, expiresAt || ''); },
  clear() {
    try {
      localStorage.removeItem(CHAVE_SESSAO);
      localStorage.removeItem(CHAVE_USUARIO);
      localStorage.removeItem(CHAVE_VENCIMENTO);
      apagarCookieSessao();
      sessionStorage.removeItem('imovia.session.v1');
      sessionStorage.removeItem('imovia.user.v2');
    } catch (e) {}
    try { window.dispatchEvent(new Event('imobri:sessao-encerrada')); } catch (e) {}
  },
  // Restaura e renova a sessao ao abrir qualquer tela: confirma na API,
  // atualiza papel e vencimento e, se a sessao venceu ou foi revogada,
  // limpa o aparelho. Nao bloqueia a vitrine para visitante.
  async restaurar(tentativa) {
    if (!this.token()) return null;
    try {
      const r = await fetch(IMOVIA_API + '/auth/me', { headers: this.headers() });
      const data = await r.json().catch(() => ({}));
      if (sessaoAcabou(r.status, data)) { this.clear(); this.applyMenu(); return null; }
      if (r.ok && data.user) {
        // Renova o espelho: vencimento empurrado pelo servidor vale aqui.
        guardarSessao(this.token(), data.user, data.expires_at || '');
        this.applyMenu();
        return data.user;
      }
      throw new Error('conferencia temporaria');
    } catch (e) {
      // Sem rede ou servidor instavel: mantem a sessao e tenta de novo.
      if (!tentativa) { await new Promise(res => setTimeout(res, 900)); return this.restaurar(1); }
    }
    return this.user();
  },
  liberado() { const u = this.user(); return !!(u && PAPEIS_LIBERADOS.includes(u.role)); },
  cliente() { const u = this.user(); return !!(u && this.token() && (u.role === 'cliente' || u.role === 'pendente')); },
  headers(extra) { const h = { ...(extra || {}) }; if (this.token()) h.Authorization = 'Bearer ' + this.token(); return h; },
  async fetch(path, options) {
    const o = options || {};
    const r = await fetch(IMOVIA_API + path, { ...o, headers: this.headers(o.headers) });
    if (r.status === 401) {
      const data = await r.clone().json().catch(() => ({}));
      if (sessaoAcabou(r.status, data)) { this.clear(); location.href = 'login.html?sessao=expirada'; throw new Error('Sua sessão venceu. Entre novamente.'); }
    }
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
  permissions() { return permissoesDoUsuario(this.user()); },
  can(module, write) { return podeAcessar(this.user(), module, write); },
  // Tela cheia que cobre a area interna ate a conferencia terminar.
  // Fecha a porta: nada do painel aparece antes de confirmar a liberacao.
  telaDeEspera(titulo, texto, mostrarBotoes) {
    let box = document.getElementById('travaAcesso');
    if (!box) {
      box = document.createElement('div');
      box.id = 'travaAcesso';
      box.setAttribute('role', 'alertdialog');
      box.setAttribute('aria-label', titulo);
      box.style.cssText = 'position:fixed;inset:0;z-index:999;background:linear-gradient(160deg,#005540 0%,#003d2e 100%);display:flex;align-items:center;justify-content:center;padding:20px;font-family:Manrope,system-ui,sans-serif';
      document.body.appendChild(box);
      document.documentElement.style.overflow = 'hidden';
    }
    box.innerHTML =
      '<section style="background:rgba(255,255,255,.96);border-radius:24px;max-width:440px;width:100%;padding:32px 26px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.35)">' +
      '<img src="assets/imobri_vertical_principal.svg" alt="Imobri" style="height:64px;width:auto;margin:0 auto 18px;display:block" onerror="this.style.display=\'none\'">' +
      '<h1 style="margin:0 0 10px;font-size:24px;line-height:1.2;color:#111"></h1>' +
      '<p style="margin:0;color:#444;line-height:1.55;font-size:16px"></p>' +
      (mostrarBotoes
        ? '<a href="/" style="display:block;margin-top:24px;background:#005540;color:#fff;text-decoration:none;font-weight:800;border-radius:999px;padding:15px 22px;font-size:16px">Ver imóveis</a>' +
          '<button type="button" id="travaSair" style="display:block;width:100%;margin-top:12px;background:transparent;border:2px solid #005540;color:#005540;font-weight:800;border-radius:999px;padding:13px 22px;font-size:15px;cursor:pointer">Sair desta conta</button>'
        : '') +
      '</section>';
    box.querySelector('h1').textContent = titulo;
    box.querySelector('p').textContent = texto;
    const sair = box.querySelector('#travaSair');
    if (sair) sair.addEventListener('click', () => this.logout());
    return box;
  },
  liberarTela() {
    const box = document.getElementById('travaAcesso');
    if (box) box.remove();
    document.documentElement.style.overflow = '';
  },
  avisoPendente() {
    this.telaDeEspera(
      'Sua área é a área do cliente',
      'O painel é só para a equipe liberada pelo administrador. Na sua área você salva favoritos, cria alertas, agenda visitas e acompanha propostas.',
      true
    );
    const box = document.getElementById('travaAcesso');
    const ver = box && box.querySelector('a[href="/"]');
    if (ver) { ver.setAttribute('href', 'cliente.html'); ver.textContent = 'Abrir minha área'; }
  },
  avisoNegado() {
    this.telaDeEspera(
      'Esta área não está liberada para você',
      'Seu acesso não inclui esta parte do sistema. Se precisar dela, fale com o administrador.',
      true
    );
  },
  // Trava das telas internas. Confere a sessao na API antes de mostrar
  // qualquer coisa: pendente ve o aviso, liberado sem o modulo ve o
  // acesso negado, liberado com o modulo entra normalmente.
  guard(modulo, escrever) {
    if (!this.token()) { location.href = 'login.html?sessao=expirada'; return false; }
    if (!this.liberado()) this.avisoPendente();
    else this.telaDeEspera('Conferindo seu acesso', 'Um instante, estamos confirmando sua liberação.', false);
    this.conferir(modulo, escrever);
    return false;
  },
  async conferir(modulo, escrever) {
    try {
      const r = await fetch(IMOVIA_API + '/auth/me', { headers: this.headers() });
      if (r.status === 401) {
        const d401 = await r.clone().json().catch(() => ({}));
        if (sessaoAcabou(r.status, d401)) { this.clear(); location.href = 'login.html?sessao=expirada'; return; }
        throw new Error('conferencia temporaria');
      }
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.user) throw new Error('conferencia falhou');
      const atual = this.user() || {};
      this.saveUser(data.user, data.expires_at || '');
      if (!PAPEIS_LIBERADOS.includes(data.user.role)) { this.avisoPendente(); return; }
      if (!podeAcessar(data.user, modulo, escrever)) { this.avisoNegado(); return; }
      this.liberarTela();
      this.applyMenu();
      if (atual.role !== data.user.role) location.reload();
    } catch (e) {
      // Erro temporario nunca desloga: quem ja estava liberado neste
      // aparelho entra com a sessao guardada e a API segue conferindo
      // cada chamada. Sem liberacao local, mostra a espera com saida.
      if (this.liberado()) {
        this.liberarTela();
        this.applyMenu();
        const aviso = document.createElement('div');
        aviso.setAttribute('role', 'status');
        aviso.style.cssText = 'position:fixed;left:16px;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:98;background:rgba(0,60,45,.92);color:#fff;border-radius:16px;padding:13px 16px;font:600 14px Manrope,system-ui,sans-serif;text-align:center';
        aviso.textContent = 'Sem conexão para conferir agora. Sua sessão continua salva neste aparelho.';
        document.body.appendChild(aviso);
        setTimeout(() => aviso.remove(), 6000);
        return;
      }
      this.telaDeEspera(
        'Não consegui conferir seu acesso',
        'A conferência de liberação não respondeu agora. Sua sessão continua salva. Tente de novo em instantes ou volte para os imóveis.',
        true
      );
    }
  },
  applyMenu() {
    const u = this.user();
    const role = (u || {}).role || '';
    document.querySelectorAll('[data-roles]').forEach((el) => {
      const allowed = el.getAttribute('data-roles').split(',').map((x) => x.trim());
      el.style.display = allowed.includes(role) ? '' : 'none';
    });
    document.querySelectorAll('[data-module]').forEach((el) => {
      el.style.display = this.can(el.getAttribute('data-module'), el.hasAttribute('data-module-write')) ? '' : 'none';
    });
    // Nenhum botao ou menu leva visitante ou pendente para dentro.
    document.querySelectorAll('a[href]').forEach((a) => {
      const href = (a.getAttribute('href') || '').split('#')[0].split('?')[0];
      const alvo = href.split('/').pop();
      const interno = ENDERECOS_INTERNOS.find((e) => e.arquivo === alvo);
      if (interno) {
        a.style.display = podeAcessar(u, interno.modulo, interno.escrever) ? '' : 'none';
        return;
      }
      if (alvo === 'login.html') {
        if (this.liberado()) { a.setAttribute('href', '/painel'); if (/entrar/i.test(a.textContent)) a.textContent = 'Painel'; }
        else if (this.cliente()) { a.setAttribute('href', 'cliente.html'); if (/entrar/i.test(a.textContent)) a.textContent = 'Minha área'; }
      }
    });
    document.querySelectorAll('img[data-auth-src]').forEach(async (img) => {
      try { const r = await this.fetch(img.getAttribute('data-auth-src')); if (r.ok) img.src = URL.createObjectURL(await r.blob()); } catch (e) {}
    });
  },
  async logout() {
    try { await fetch(IMOVIA_API + '/auth/logout', { method: 'POST', headers: this.headers() }); } catch (e) {}
    this.clear(); location.href = '/';
  }
};
if (typeof window !== 'undefined') {
  window.ImoviaAuth = ImoviaAuth;
  // Aplica ja no que estiver na tela e de novo quando a pagina terminar,
  // para o menu do celular nascer sem item interno para visitante.
  ImoviaAuth.applyMenu();
  document.addEventListener('DOMContentLoaded', () => { ImoviaAuth.applyMenu(); ImoviaAuth.restaurar(); });
  if (document.readyState !== 'loading') ImoviaAuth.restaurar();
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { PAPEIS_LIBERADOS, permissoesDoUsuario, podeAcessar, ENDERECOS_INTERNOS, CHAVE_SESSAO, CHAVE_USUARIO, CHAVE_VENCIMENTO, COOKIE_SESSAO, sessaoAcabou };
}
