(() => {
  "use strict";
  const {url, key} = window.IMOVIA_CONFIG || {};
  const endpoint = (url || "").replace(/\/$/, "");
  const sessionKey = "imovia.auth." + endpoint;
  const sections = ["cities", "districts", "owners", "tenants", "properties"];
  const empty = () => Object.fromEntries(sections.map(name => [name, []]));
  const conflict = () => new Error("Outro acesso alterou estes dados. Recarregue a página antes de salvar novamente.");
  let session, revision = null, database, refreshRequest;
  let writing = false;
  function validate(state) {
    if (!state || !sections.every(name => Array.isArray(state[name]))) {
      throw new Error("Formato de carteira inválido. O conteúdo foi preservado.");
    }
    return state;
  }
  function setSession(next) {
    session = next;
    if (next) sessionStorage.setItem(sessionKey, JSON.stringify(next));
    else sessionStorage.removeItem(sessionKey);
  }
  async function auth(grant, body) {
    const response = await fetch(endpoint + "/auth/v1/token?grant_type=" + grant, {
      method: "POST", headers: {apikey: key, "Content-Type": "application/json"}, body: JSON.stringify(body)
    });
    if (!response.ok) {
      if (grant === "refresh_token" && [400,401,403].includes(response.status)) setSession(null);
      throw new Error(grant === "password" ? "Não foi possível entrar. Confira o e-mail e a senha." : "Não foi possível renovar a sessão. Reabra o aplicativo para entrar.");
    }
    const next = await response.json();
    setSession({...next, expires_at: next.expires_at || Math.floor(Date.now()/1000) + next.expires_in});
  }
  async function accessToken() {
    if (!session) throw new Error("Entre novamente para acessar sua carteira.");
    if (session.expires_at * 1000 < Date.now() + 60000) {
      refreshRequest ||= auth("refresh_token", {refresh_token:session.refresh_token}).finally(() => {refreshRequest = null;});
      await refreshRequest;
    }
    return session.access_token;
  }
  async function cloudRequest(path, options = {}) {
    return fetch(endpoint + "/rest/v1/" + path, {...options, cache:"no-store", headers:{
      apikey:key, Authorization:"Bearer " + await accessToken(), "Content-Type":"application/json", Prefer:"return=representation"
    }});
  }
  function openLocal() {
    return new Promise((resolve,reject) => {
      const request = indexedDB.open("imovia-demo", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("portfolio");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error("O armazenamento deste navegador está indisponível."));
    });
  }
  function localTransaction(state) {
    return new Promise((resolve,reject) => {
      const tx = database.transaction("portfolio", state ? "readwrite" : "readonly");
      const store = tx.objectStore("portfolio");
      const get = store.get("current");
      let row, failure;
      get.onsuccess = () => {
        row = get.result || {revision:0, data:structuredClone(window.demoSeed || empty())};
        if (!state) return;
        if (row.revision !== revision) {
          failure = conflict();
          tx.abort();
          return;
        }
        row = {revision:revision + 1, data:state};
        store.put(row, "current");
      };
      tx.oncomplete = () => resolve(row);
      tx.onabort = () => reject(failure || new Error("O navegador não conseguiu salvar a alteração."));
    });
  }
  window.repo = {
    async init() {
      if (Boolean(endpoint) !== Boolean(key)) throw new Error("A configuração do Supabase está incompleta.");
      if (!endpoint) {
        database ||= await openLocal();
        return "demo";
      }
      session = JSON.parse(sessionStorage.getItem(sessionKey) || "null");
      if (!session) return "login";
      try { await accessToken(); } catch (error) { if (!session) return "login"; throw error; }
      return "cloud";
    },
    async login(email,password) {
      await auth("password", {email:email.trim(),password});
      revision = null;
      return "cloud";
    },
    async logout() {
      const token = session?.access_token;
      setSession(null);
      revision = null;
      if (token) await fetch(endpoint + "/auth/v1/logout?scope=local", {
        method:"POST", headers:{apikey:key, Authorization:"Bearer " + token}
      }).catch(() => {});
    },
    async load() {
      let row;
      if (!endpoint) row = await localTransaction();
      else {
        const res = await cloudRequest("imovia_portfolios?select=revision,data&user_id=eq." + session.user.id);
        if (!res.ok) throw new Error("Falha ao carregar a carteira. Confira a conexão e a instalação do banco.");
        row = (await res.json())[0] || {revision:0,data:empty()};
      }
      const data = validate(row.data);
      revision = row.revision;
      return data;
    },
    async save(state) {
      validate(state);
      if (revision === null) throw new Error("Carregue a carteira antes de salvar.");
      if (writing) throw new Error("Aguarde a conclusão do salvamento.");
      writing = true;
      try {
        if (!endpoint) {
          revision = (await localTransaction(state)).revision;
          return;
        }
        const first = revision === 0;
        const filter = "?user_id=eq." + session.user.id + "&revision=eq." + revision;
        const response = await cloudRequest("imovia_portfolios" + (first ? "" : filter), {
          method:first ? "POST" : "PATCH",
          body: JSON.stringify({...(first ? {user_id:session.user.id} : {}), revision:revision + 1, data:state})
        });
        if (response.status === 409) throw conflict();
        if (!response.ok) throw new Error("Falha ao salvar no Supabase. Confira sua conexão e tente novamente.");
        const rows = await response.json();
        if (!rows.length) throw conflict();
        revision = rows[0].revision;
      } finally { writing = false; }
    }
  };
})();
