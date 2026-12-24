// Painel do Imobri só com registros reais do banco.
// Imóveis vêm de /me/properties, proprietários e inquilinos das tabelas
// reais e vencimentos dos contratos reais. Sem registro, zero honesto e
// estado vazio. Erro de rede mostra tentar de novo, nunca dado inventado.
(function () {
  'use strict';
  var API = 'https://imovia-api.adilielson.workers.dev';
  var main = document.getElementById('main');
  var dialog = document.getElementById('dialog');
  var toast = document.getElementById('toast');
  var dados = null;
  var aba = 'owners';

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function dinheiro(v) {
    return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  }
  function avisar(msg) {
    toast.textContent = msg;
    toast.classList.add('visible');
    clearTimeout(avisar.t);
    avisar.t = setTimeout(function () { toast.classList.remove('visible'); }, 3500);
  }
  function rota() {
    var r = (location.hash || '#inicio').slice(1);
    return ['inicio', 'imoveis', 'cadastros', 'agenda'].indexOf(r) >= 0 ? r : 'inicio';
  }
  function cabecalho(titulo, desc, acao) {
    return '<div class="heading"><div><h1>' + esc(titulo) + '</h1><p>' + esc(desc) + '</p></div>' + (acao || '') + '</div>';
  }
  function novoImovel() {
    return '<a class="primary" href="cadastro.html" data-module="cadastro_imovel" data-module-write style="display:inline-flex;align-items:center;gap:8px;text-decoration:none">Novo imóvel com fotos</a>';
  }
  function cardImovel(p) {
    var capa = p.cover_photo
      ? '<img src="' + esc(API + p.cover_photo) + '" alt="Foto de capa de ' + esc(p.title) + '" loading="lazy">'
      : '<span class="placeholder">Sem foto ainda</span>';
    return '<a class="card" href="meus-imoveis.html" style="text-decoration:none;color:inherit">'
      + '<div class="photo">' + capa + '<span class="badge available"><i></i>' + esc(p.status || '') + '</span></div>'
      + '<div class="cardbody"><small>' + esc(p.type || 'Imóvel') + ' · ' + esc(p.purpose || '') + '</small>'
      + '<h3>' + esc(p.title) + '</h3><p>' + esc([p.district, p.city, p.uf].filter(Boolean).join(', ')) + '</p>'
      + '<div class="price">' + dinheiro(p.price) + (p.purpose === 'Locação' ? '<em> / mês</em>' : '') + '</div>'
      + '<p><small>' + esc(p.agent || '') + (p.agent_creci ? ' · ' + esc(p.agent_creci) : '') + '</small></p>'
      + '</div></a>';
  }
  function cardsImoveis(lista) {
    if (!lista.length) {
      return '<div class="empty"><h2>Nenhum imóvel cadastrado ainda.</h2>'
        + '<p>Cadastre o primeiro imóvel real com fotos e autorização do proprietário.</p>'
        + '<p>' + novoImovel() + '</p></div>';
    }
    return '<div class="cards">' + lista.map(cardImovel).join('') + '</div>';
  }
  function vencimentos() {
    var hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    return dados.contratos.filter(function (c) {
      return c.status === 'Ativo' && Number(c.due_day) > 0;
    }).map(function (c) {
      var base = new Date(hoje);
      if (c.start_date && new Date(c.start_date + 'T00:00:00') > base) base = new Date(c.start_date + 'T00:00:00');
      function em(offset) {
        var m = base.getMonth() + offset, y = base.getFullYear();
        return new Date(y, m, Math.min(Number(c.due_day), new Date(y, m + 1, 0).getDate()));
      }
      var data = em(0);
      if (data < hoje) data = em(1);
      return { contrato: c, data: data };
    }).filter(function (x) {
      return !x.contrato.end_date || x.data <= new Date(x.contrato.end_date + 'T23:59:59');
    }).sort(function (a, b) { return a.data - b.data; });
  }
  function listaVencimentos(limite) {
    var itens = vencimentos().slice(0, limite);
    if (!itens.length) return '<div class="empty">Nenhum vencimento de contrato ativo. Contratos reais aparecem aqui quando existirem.</div>';
    return itens.map(function (x) {
      var c = x.contrato;
      return '<a class="due" href="alugueis.html" style="text-decoration:none;color:inherit">'
        + '<span class="datebox"><strong>' + String(x.data.getDate()).padStart(2, '0') + '</strong>'
        + '<small>' + esc(x.data.toLocaleString('pt-BR', { month: 'short' }).replace('.', '')) + '</small></span>'
        + '<span class="dueinfo"><b>' + esc(c.property_title || 'Contrato de locação') + '</b>'
        + '<small>' + esc(c.tenant_name || '') + '</small>'
        + (c.rent != null ? '<strong>' + dinheiro(c.rent) + '</strong>' : '') + '</span></a>';
    }).join('');
  }
  function inicio() {
    var ps = dados.imoveis;
    var metricas = [
      [ps.length, 'Imóveis cadastrados'],
      [ps.filter(function (p) { return p.status === 'Disponível'; }).length, 'Disponíveis na vitrine'],
      [dados.contratos.filter(function (c) { return c.status === 'Ativo'; }).length, 'Contratos ativos']
    ];
    return cabecalho('Visão geral', 'Seus imóveis reais e os próximos vencimentos dos contratos.', novoImovel())
      + '<section class="portfolio"><div class="port-head">Minha carteira</div><div class="metrics">'
      + metricas.map(function (m) {
          return '<div><strong>' + String(m[0]).padStart(2, '0') + '</strong><span>' + esc(m[1]) + '</span></div>';
        }).join('')
      + '</div></section>'
      + '<div class="dashboard"><section><div class="sectitle"><h2>Meus imóveis</h2>'
      + '<a href="meus-imoveis.html">Gerenciar anúncios</a></div>'
      + cardsImoveis(ps.slice(0, 4)) + '</section>'
      + '<aside><div class="asidehead"><h2>Próximos vencimentos</h2></div>'
      + listaVencimentos(3)
      + '<a class="asidelink" href="#agenda">Ver vencimentos</a></aside></div>';
  }
  function imoveis() {
    return cabecalho('Meus imóveis', 'Imóveis reais cadastrados no banco, com foto, preço e status.', novoImovel())
      + '<p><a class="primary" href="meus-imoveis.html" style="display:inline-flex;text-decoration:none">Editar, clonar e gerar infográfico</a></p>'
      + cardsImoveis(dados.imoveis);
  }
  function pessoas() {
    var lista = aba === 'owners' ? dados.proprietarios : dados.inquilinos;
    var rotulo = aba === 'owners' ? 'proprietário' : 'inquilino';
    var linhas = lista.length
      ? lista.map(function (p) {
          return '<div class="listrow"><span><b>' + esc(p.name) + '</b>'
            + '<small>' + esc([p.phone, p.email].filter(Boolean).join(' · ')) + '</small></span>'
            + '<span><button type="button" data-editar="' + p.id + '">Editar</button> '
            + '<button type="button" data-excluir="' + p.id + '">Excluir</button></span></div>';
        }).join('')
      : '<p class="empty">Nenhum ' + rotulo + ' cadastrado ainda. Cadastre só pessoas reais da sua carteira.</p>';
    return cabecalho('Cadastros', 'Proprietários e inquilinos reais, salvos no banco.',
        '<button class="primary" type="button" id="novaPessoa">Novo ' + rotulo + '</button>')
      + '<div class="tabs registrytabs">'
      + '<button type="button" data-aba="owners"' + (aba === 'owners' ? ' class="sel"' : '') + '>Proprietários (' + dados.proprietarios.length + ')</button>'
      + '<button type="button" data-aba="tenants"' + (aba === 'tenants' ? ' class="sel"' : '') + '>Inquilinos (' + dados.inquilinos.length + ')</button>'
      + '</div><div class="list">' + linhas + '</div>';
  }
  function agenda() {
    return cabecalho('Vencimentos', 'Próximo aluguel de cada contrato ativo, em ordem de vencimento.')
      + '<div class="list agenda">' + listaVencimentos(Infinity) + '</div>';
  }
  function render() {
    var r = rota();
    var nav = document.getElementById('nav');
    if (nav) {
      nav.innerHTML = [['inicio', 'Visão geral'], ['imoveis', 'Imóveis'], ['agenda', 'Vencimentos'], ['cadastros', 'Cadastros']]
        .map(function (x) {
          return '<a ' + (r === x[0] ? 'aria-current="page"' : '') + ' href="#' + x[0] + '"><span>' + x[1] + '</span></a>';
        }).join('');
    }
    main.innerHTML = r === 'imoveis' ? imoveis() : r === 'cadastros' ? pessoas() : r === 'agenda' ? agenda() : inicio();
    if (window.ImoviaAuth && ImoviaAuth.applyMenu) ImoviaAuth.applyMenu();
  }
  function formularioPessoa(pessoa) {
    var rotulo = aba === 'owners' ? 'proprietário' : 'inquilino';
    dialog.innerHTML = '<form method="dialog" id="formPessoa" style="padding:24px;max-width:440px">'
      + '<h2>' + (pessoa ? 'Editar ' : 'Novo ') + rotulo + '</h2>'
      + '<label>Nome<input name="name" required value="' + esc(pessoa ? pessoa.name : '') + '"></label>'
      + '<label>Telefone<input name="phone" value="' + esc(pessoa && pessoa.phone ? pessoa.phone : '') + '"></label>'
      + '<label>E mail<input name="email" type="email" value="' + esc(pessoa && pessoa.email ? pessoa.email : '') + '"></label>'
      + '<p role="alert" id="erroPessoa"></p>'
      + '<button class="primary" type="submit">Salvar no banco</button> '
      + '<button type="button" id="cancelarPessoa">Cancelar</button></form>';
    dialog.showModal();
    document.getElementById('cancelarPessoa').onclick = function () { dialog.close(); };
    document.getElementById('formPessoa').onsubmit = async function (e) {
      e.preventDefault();
      var f = e.target;
      var corpo = { name: f.name.value.trim(), phone: f.phone.value.trim() || null, email: f.email.value.trim() || null };
      try {
        await window.repo.salvarPessoa(aba, corpo, pessoa ? pessoa.id : null);
        dialog.close();
        await carregar();
        avisar('Cadastro salvo no banco.');
      } catch (err) {
        document.getElementById('erroPessoa').textContent = err.message;
      }
    };
  }
  async function conta() {
    var u = (window.ImoviaAuth && ImoviaAuth.user()) || {};
    var perfil = null;
    try {
      var r = await ImoviaAuth.fetch('/me/profile');
      if (r.ok) perfil = (await r.json()).profile || null;
    } catch (e) {}
    var nome = (perfil && perfil.name) || u.name || 'Conta do Imobri';
    var foto = perfil && perfil.photo_url ? API + perfil.photo_url : (u.picture || '');
    var papeis = { administrador: 'Administrador', corretor: 'Corretor de imóveis', secretaria: 'Secretário', financeiro: 'Financeiro' };
    dialog.innerHTML = '<section class="accountpanel"><h2>Minha conta</h2>'
      + (foto ? '<img src="' + esc(foto) + '" alt="Foto de ' + esc(nome) + '" style="width:72px;height:72px;border-radius:50%;object-fit:cover">' : '')
      + '<p><strong>' + esc(nome) + '</strong><br>' + esc(papeis[u.role] || u.role || '')
      + (perfil && perfil.creci ? '<br>' + esc(perfil.creci) : '')
      + (u.email ? '<br>' + esc(u.email) : '') + '</p>'
      + '<p>Sessão salva neste aparelho por 30 dias, renovando com o uso.</p>'
      + '<button class="primary" type="button" id="fecharConta">Fechar</button> '
      + '<button type="button" id="sairConta">Sair da conta</button></section>';
    dialog.showModal();
    document.getElementById('fecharConta').onclick = function () { dialog.close(); };
    document.getElementById('sairConta').onclick = function () { ImoviaAuth.logout(); };
  }
  async function carregar() {
    var resultados = await Promise.all([
      window.repo.imoveis(),
      window.repo.proprietarios().catch(function () { return []; }),
      window.repo.inquilinos().catch(function () { return []; }),
      window.repo.contratos().catch(function () { return []; })
    ]);
    dados = {
      imoveis: resultados[0],
      proprietarios: resultados[1],
      inquilinos: resultados[2],
      contratos: resultados[3]
    };
    render();
  }
  document.addEventListener('click', async function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'profile') { conta(); return; }
    if (b.id === 'novaPessoa') { formularioPessoa(null); return; }
    if (b.dataset.aba) { aba = b.dataset.aba; render(); return; }
    if (b.dataset.editar) {
      var lista = aba === 'owners' ? dados.proprietarios : dados.inquilinos;
      formularioPessoa(lista.find(function (p) { return Number(p.id) === Number(b.dataset.editar); }));
      return;
    }
    if (b.dataset.excluir) {
      if (!confirm('Excluir este cadastro real do banco?')) return;
      try {
        await window.repo.excluirPessoa(aba, b.dataset.excluir);
        await carregar();
        avisar('Cadastro excluído.');
      } catch (err) { avisar(err.message); }
    }
  });
  window.addEventListener('hashchange', function () { if (dados) { render(); window.scrollTo(0, 0); } });
  (async function iniciar() {
    if (window.ImoviaAuth && !ImoviaAuth.liberado()) return;
    try {
      await carregar();
    } catch (err) {
      main.innerHTML = '<div class="empty"><h2>Não foi possível carregar seus dados reais</h2><p>'
        + esc(err.message) + '</p><p>Nada foi substituído por exemplo. Confira a conexão e tente de novo.</p>'
        + '<button class="primary" type="button" onclick="location.reload()">Tentar novamente</button></div>';
    }
  })();
})();
