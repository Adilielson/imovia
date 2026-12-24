// Acesso a dados reais do Imobri. Sem reserva local e sem dado inventado:
// erro de rede aparece para tentar de novo, nunca vira carteira falsa.
(function () {
  'use strict';
  async function chamar(path, options) {
    var r = await window.ImoviaAuth.fetch(path, options || {});
    var data = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(data.error || 'Não foi possível carregar os dados reais. Confira a conexão e tente de novo.');
    return data;
  }
  window.repo = {
    chamar: chamar,
    async imoveis() {
      var d = await chamar('/me/properties');
      return d.properties || [];
    },
    async proprietarios() {
      var d = await chamar('/owners');
      return Array.isArray(d) ? d : (d.owners || []);
    },
    async inquilinos() {
      var d = await chamar('/tenants');
      return Array.isArray(d) ? d : (d.tenants || []);
    },
    async contratos() {
      var d = await chamar('/contracts');
      return d.contracts || [];
    },
    async salvarPessoa(tipo, dados, id) {
      return chamar('/' + tipo + (id ? '/' + id : ''), {
        method: id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dados)
      });
    },
    async excluirPessoa(tipo, id) {
      return chamar('/' + tipo + '/' + id, { method: 'DELETE' });
    }
  };
})();
